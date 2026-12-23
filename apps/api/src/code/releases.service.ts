import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  type CodeIssueEnvironments,
  type CodeReachedHow,
  type CodeRelease,
  type CodeReleaseAdded,
  type CodeReleaseCustomer,
  type CodeReleaseDraft,
  type CodeReleaseIssue,
  type CodeReleaseIssues,
  type CodeReleaseIssuesAnswer,
  type CodeReleasePatch,
  type CodeReleasePlan,
  type CodeReleases,
  type CodeReleaseShip,
  type CodeReleaseSuggestion,
  type CodeReleaseSummary,
  type CodeReleaseWarning,
  type CodeSuggestionAnswer,
  type CodeSuggestionAnswered,
  codeReleaseEvidenceSchema,
  isReservedReleaseName,
  type StatusCategory,
  type TypeIcon,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import * as z from 'zod/mini';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { stillActive } from '../access/still-active.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { readerIssue } from '../for-you/seen.service.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { releaseHistoryRow as historyRow } from '../issues/history-rows.js';
import { issueNotFound } from '../issues/issue.service.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { lockProject, stillMay } from '../issues/sprint-settle.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';
import { actorNames } from './actor-names.js';
import { deliveryProject } from './code.service.js';
import { usedRepositories } from './epic-branches.js';
import {
  countsOf,
  cutSet,
  doneSet,
  type Env,
  ensureNextRelease,
  environmentsOf,
  factSetOf,
  fixOf,
  freshReleaseName,
  groupOf,
  type Mode,
  modeOf,
  modeOfProject,
  nextReleaseOf,
  openReleaseOf,
  plannedOf,
  requestsFixedBy,
  stateOf,
} from './release-scope.js';
import { suggest } from './suggestions.js';
import { emailedAbout, requestTold, tellRequests } from '../service/request-hooks.js';
import { readableAmong } from '../service/request-reads.js';

export { nextReleaseName } from './release-scope.js';

const releaseNotFound = () => apiError(404, 'release_not_found', 'Release not found');
const suggestionNotFound = () => apiError(404, 'suggestion_not_found', 'Suggestion not found');
const refuse = {
  open: () => apiError(409, 'release_open', 'A release is open.'),
  nothing: () => apiError(409, 'nothing_to_cut', 'Nothing waits to be cut.'),
  taken: () => apiError(409, 'release_name_taken', 'The project has a release of that name.'),
  notNext: () => apiError(409, 'release_not_next', 'Only the next release ships.'),
  notPlanned: () =>
    apiError(409, 'release_not_planned', 'Only a planned release changes its name or target.'),
  answered: () =>
    apiError(409, 'suggestion_answered', 'This suggestion has another answer already.'),
  reserved: () => validationFailed({ name: 'reserved' }),
};

type IssueRow = {
  id: string;
  number: number;
  title: string;
  type_name: string;
  type_icon: string;
  status_name: string;
  status_color: string;
  status_category: string;
  resolved_at: Date | null;
  deleted_at: Date | null;
};
type Stored = {
  issue_id: string;
  added: string;
  added_by: string | null;
  added_at: Date;
  from_release_id: string | null;
  epic_id: string | null;
};
/** The earlier row of a membership change, kept in its history row's `meta.before` for Undo (design, "Undo"). */
export type Before = {
  release: string | null;
  added: string | null;
  addedBy: string | null;
  addedAt: string | null;
  from: string | null;
  epic: string | null;
  excluded: boolean;
};

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());
const ref = (e: Env) => ({ id: e.id, name: e.name, branch: e.branch });
const keyOf = (projectKey: string, number: number) => `${projectKey}-${number}`;
/** A request a ship told, as its caller may read it. */
type Told = { key: string; number: number; company: string; people: string[]; closed: boolean };

/** The description's first line of words ("Every release"): its first non-empty line without Markdown's marks; null when none is written. */
export function firstLineOf(description: string): string | null {
  for (const line of description.split('\n')) {
    const words = line
      .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|>\s*|\d+[.)]\s+)*/, '')
      .replace(/[*_`~]/g, '')
      .trim();
    if (words !== '') return words.slice(0, 300);
  }
  return null;
}

/** "Draft from the issues": `### New` and `### Fixes` with `- Title (KEY)`, a heading only when it has issues, no empty first line. */
export function draftOf(
  issues: readonly { key: string; title: string; section: 'new' | 'fixes' }[],
): string {
  const part = (heading: string, section: 'new' | 'fixes') => {
    const items = issues.filter((i) => i.section === section);
    return items.length === 0
      ? []
      : [`### ${heading}\n${items.map((i) => `- ${i.title} (${i.key})`).join('\n')}`];
  };
  return [...part('New', 'new'), ...part('Fixes', 'fixes')].join('\n\n');
}

// Release planning (design docs/superpowers/specs/2026-12-03-wilco-release-planning-design.md) on top of the releases of 2026-12-02. Every read goes through the access rules: Releases and a release for a reader of the project, an issue's environments for a reader of the issue; what cannot be read answers as what does not exist. Writes need `plan` on the project (Member or Admin), lock the project's row first and, by environments, `cutFrom`'s row after it, so Ship or Cut, planning, membership and answers are serialised per project and an arrival never crosses them.
@Injectable()
export class ReleasesService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  /** `GET /issues/:key/environments`. */
  async issueEnvironments(access: Access, key: string): Promise<CodeIssueEnvironments> {
    const { id } = await readerIssue(this.db, access, key);
    return issueEnvironmentsOf(this.db, id);
  }

  /** `GET /projects/:key/releases`. */
  async list(access: Access, key: string): Promise<CodeReleases> {
    const project = await deliveryProject(this.db, access, key);
    const envs = await environmentsOf(this.db, project.id);
    const mode = modeOf(envs);
    const all = await this.db
      .selectFrom('code_release')
      .select([
        'id',
        'name',
        'description',
        'cut_at',
        'shipped_at',
        sql<string | null>`target_date::text`.as('target'),
        'target_set_at',
        'created_at',
      ])
      .where('project_id', '=', project.id)
      .execute();
    const planned = all
      .filter((r) => r.cut_at === null)
      .sort((a, b) => a.created_at.getTime() - b.created_at.getTime() || (a.id < b.id ? -1 : 1));
    const fact = await factSetOf(this.db, project.id, mode);
    const stored = await this.db
      .selectFrom('code_release_issue')
      .select(['release_id', 'issue_id'])
      .where(
        'release_id',
        'in',
        all.map((r) => r.id),
      )
      .execute();
    const idsOf = (releaseId: string) =>
      stored.filter((s) => s.release_id === releaseId).map((s) => s.issue_id);
    const summary = async (
      r: (typeof all)[number],
      withFact: boolean,
    ): Promise<CodeReleaseSummary> => ({
      name: r.name,
      firstLine: firstLineOf(r.description),
      target: r.target,
      targetSetAt: iso(r.target_set_at),
      counts: await countsOf(this.db, [...idsOf(r.id), ...(withFact ? fact.map((f) => f.id) : [])]),
    });
    const next = planned[0];
    if (next === undefined) throw releaseNotFound(); // every delivery project has one (migration 0029)
    const openRow = all.find((r) => r.cut_at !== null && r.shipped_at === null);
    const releases = all
      .filter((r) => r.cut_at !== null)
      .sort((a, b) => b.cut_at!.getTime() - a.cut_at!.getTime() || (a.id < b.id ? 1 : -1))
      .slice(0, 100)
      .map((r) => ({
        name: r.name,
        firstLine: firstLineOf(r.description),
        state: stateOf(r),
        cutAt: r.cut_at!.toISOString(),
        shippedAt: iso(r.shipped_at),
      }));
    const takes = (await takingOf(this.db, project.id, mode, next.id)).taking.length > 0;
    const earlier = [];
    if (mode.kind === 'environments') {
      const releaseOfIssue = new Map(
        stored.map((s) => [s.issue_id, all.find((r) => r.id === s.release_id)?.name ?? null]),
      );
      for (let at = envs.length - 3; at >= 0; at--) {
        const env = envs[at]!;
        const rows = await this.db
          .selectFrom('issue as i')
          .innerJoin('issue_type as t', 't.id', 'i.type_id')
          .innerJoin('issue_environment as e', (join) =>
            join.onRef('e.issue_id', '=', 'i.id').on('e.environment_id', '=', env.id),
          )
          .select(['i.id', 'e.reached_at'])
          .where('i.project_id', '=', project.id)
          .where('i.deleted_at', 'is', null)
          .where('t.level', '!=', 'epic')
          .where((eb) =>
            eb.not(
              eb.exists(
                eb
                  .selectFrom('issue_environment as n')
                  .select('n.issue_id')
                  .whereRef('n.issue_id', '=', 'i.id')
                  .where('n.environment_id', '=', envs[at + 1]!.id),
              ),
            ),
          )
          .execute();
        const issues = await releaseIssues(this.db, project.key, rows);
        const idByKey = new Map(
          (
            await issueRows(
              this.db,
              rows.map((r) => r.id),
            )
          ).map((r) => [keyOf(project.key, r.number), r.id]),
        );
        earlier.push({
          environment: ref(env),
          issues: issues.map((i) => ({
            ...i,
            release: releaseOfIssue.get(idByKey.get(i.key) ?? '') ?? null,
          })),
        });
      }
    }
    return {
      mode: mode.kind,
      cutFrom: mode.kind === 'environments' ? ref(mode.cutFrom) : null,
      shipsTo: mode.kind === 'environments' ? ref(mode.shipsTo) : null,
      next: await summary(next, true),
      takes,
      open: openRow === undefined ? null : await summary(openRow, false),
      later: await Promise.all(planned.slice(1).map((r) => summary(r, false))),
      earlier,
      releases,
    };
  }

  /** `GET /projects/:key/releases/:name`; `next` names the next release. */
  async release(access: Access, key: string, name: string): Promise<CodeRelease> {
    const project = await deliveryProject(this.db, access, key);
    return releaseOf(this.db, access, project, await releaseId(this.db, project.id, name, true));
  }

  /** `GET /projects/:key/releases/:name/draft`: nothing saved. */
  async draft(access: Access, key: string, name: string): Promise<CodeReleaseDraft> {
    const project = await deliveryProject(this.db, access, key);
    const id = await releaseId(this.db, project.id, name, true);
    const ids = (await scopeOf(this.db, project.id, id)).all;
    return {
      description: draftOf(
        await releaseIssues(
          this.db,
          project.key,
          ids.map((i) => ({ id: i, reached_at: null })),
          'number',
        ),
      ),
    };
  }

  /** `POST /projects/:key/releases`: plans a later release (design, "Later releases"). */
  async plan(access: Access, key: string, body: CodeReleasePlan): Promise<CodeRelease> {
    if (body.name !== undefined && isReservedReleaseName(body.name)) throw refuse.reserved();
    const project = await this.mayWrite(access, key, 'code_release_planned');
    return this.db.transaction().execute(async (trx) => {
      await lockWrite(trx, access, project.id);
      const name = body.name ?? (await freshReleaseName(trx, project.id));
      if (await taken(trx, project.id, name)) throw refuse.taken();
      const target = body.target ?? null;
      const { id } = await trx
        .insertInto('code_release')
        .values({
          project_id: project.id,
          name,
          created_by: access.caller.userId,
          target_date: target,
          target_set_at: target === null ? null : sql<Date>`now()`,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.record(trx, access, project.id, {
        action: 'code_release_planned',
        details: { releaseId: id },
      });
      return releaseOf(trx, access, project, id);
    });
  }

  /** `PATCH /projects/:key/releases/:name`: the whole description, and a planned release's name and target, with the release's version. */
  async patch(
    access: Access,
    key: string,
    name: string,
    body: CodeReleasePatch,
  ): Promise<CodeRelease> {
    if (body.name !== undefined && isReservedReleaseName(body.name)) throw refuse.reserved();
    const project = await this.mayWrite(access, key, 'code_release_changed');
    return this.db.transaction().execute(async (trx) => {
      await lockWrite(trx, access, project.id);
      const id = await releaseId(trx, project.id, name, false);
      const row = await trx
        .selectFrom('code_release')
        .select([
          'version',
          'description',
          'name',
          'cut_at',
          sql<string | null>`target_date::text`.as('target'),
        ])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (row.version !== body.version)
        throw apiError(409, 'version_conflict', 'This release has changed since you loaded it.', {
          version: row.version,
        });
      const renames = body.name !== undefined && body.name !== row.name;
      const retargets = body.target !== undefined && body.target !== row.target;
      if ((renames || retargets) && row.cut_at !== null) throw refuse.notPlanned();
      if (renames && (await taken(trx, project.id, body.name!))) throw refuse.taken();
      const describes = body.description !== undefined && body.description !== row.description;
      if (describes || renames || retargets)
        await trx
          .updateTable('code_release')
          .set((eb) => ({
            version: eb('version', '+', 1),
            ...(describes ? { description: body.description } : {}),
            ...(renames ? { name: body.name } : {}),
            ...(retargets
              ? {
                  target_date: body.target ?? null,
                  target_set_at: body.target == null ? null : sql<Date>`now()`,
                }
              : {}),
          }))
          .where('id', '=', id)
          .execute();
      if (renames || retargets)
        await this.record(trx, access, project.id, {
          action: 'code_release_changed',
          details: {
            releaseId: id,
            fields: [
              ...(renames ? ['name' as const] : []),
              ...(retargets ? ['target' as const] : []),
            ],
          },
        });
      return releaseOf(trx, access, project, id);
    });
  }

  /** `POST /projects/:key/releases/:name/ship` (design, "Ship and Cut with unfinished work"): the next release by its real name, by Done or by environments. */
  async ship(
    access: Access,
    key: string,
    name: string,
    body: CodeReleaseShip,
  ): Promise<{
    release: CodeRelease;
    unfinished: string[];
    movedTo: string | null;
    next: string;
    told: Told[];
    toldHidden: boolean;
  }> {
    const project = await this.mayWrite(access, key, 'code_release_cut');
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        await lockWrite(trx, access, project.id);
        const envs = await environmentsOf(trx, project.id);
        const mode = modeOf(envs);
        const id = await releaseId(trx, project.id, name, false);
        const next = await nextReleaseOf(trx, project.id);
        if (next?.id !== id) throw refuse.notNext();
        let head: { head_sha: string | null; head_branch: string | null } | undefined;
        if (mode.kind === 'environments') {
          // Its row, as arrivals take it: an issue arriving meanwhile is either in this cut or joins the open release after it.
          head = await trx
            .selectFrom('code_environment')
            .select(['head_sha', 'head_branch'])
            .where('id', '=', mode.cutFrom.id)
            .forUpdate()
            .executeTakeFirstOrThrow();
          if (await openReleaseOf(trx, project.id)) throw refuse.open();
        }
        const { taking, fact, unfinished } = await takingOf(trx, project.id, mode, id);
        if (
          taking.length === 0 ||
          (mode.kind === 'environments' && (head?.head_sha == null || head.head_branch == null))
        )
          throw refuse.nothing();
        const self = { id, name: next.name };
        const shipped = { shipped: next.name };
        // 1. The unfinished rows leave while the release is planned: to the release after it (made when there is none), or out of any release with no exclusion, so they join again by fact.
        let movedTo: { id: string; name: string } | null = null;
        const rows = await storedOf(trx, unfinished);
        const live = new Set(
          (await issueRows(trx, unfinished)).filter((r) => r.deleted_at === null).map((r) => r.id),
        );
        if (unfinished.length > 0 && body.unfinished === 'move') {
          movedTo = (await plannedOf(trx, project.id)).find((p) => p.id !== id) ?? null;
          if (movedTo === null) {
            const made = await trx
              .insertInto('code_release')
              .values({
                project_id: project.id,
                name: await freshReleaseName(trx, project.id),
                created_by: access.caller.userId,
              })
              .returning(['id', 'name'])
              .executeTakeFirstOrThrow();
            movedTo = made;
          }
          await trx
            .updateTable('code_release_issue')
            .set({
              release_id: movedTo.id,
              added: 'carried',
              added_by: access.caller.userId,
              added_at: sql<Date>`now()`,
              from_release_id: id,
              epic_id: null,
            })
            .where('issue_id', 'in', unfinished)
            .execute();
        } else if (unfinished.length > 0)
          await trx.deleteFrom('code_release_issue').where('issue_id', 'in', unfinished).execute();
        for (const row of rows)
          if (live.has(row.issue_id))
            await historyRow(trx, access.caller, project.id, row.issue_id, self, movedTo, {
              ...shipped,
              before: beforeOf(id, row, false),
            });
        // 2. The fact set, as `cut`.
        if (fact.length > 0)
          await trx
            .insertInto('code_release_issue')
            .values(fact.map((issue_id) => ({ release_id: id, issue_id, added: 'cut' })))
            .execute();
        // 3. The cut, and by Done the ship, at one moment.
        if (mode.kind === 'done')
          await trx
            .updateTable('code_release')
            .set({
              cut_at: sql<Date>`now()`,
              cut_by: access.caller.userId,
              shipped_at: sql<Date>`now()`,
            })
            .where('id', '=', id)
            .execute();
        else {
          const previous = await trx
            .selectFrom('code_release')
            .select(['to_sha'])
            .where('project_id', '=', project.id)
            .where('cut_at', 'is not', null)
            .orderBy('cut_at', 'desc')
            .orderBy('id', 'desc')
            .executeTakeFirst();
          await trx
            .updateTable('code_release')
            .set({
              cut_at: sql<Date>`now()`,
              cut_by: access.caller.userId,
              cut_from_id: mode.cutFrom.id,
              ships_to_id: mode.shipsTo.id,
              // A release by Done records no commit, so the first one by environments after it has no range.
              from_sha: previous?.to_sha ?? null,
              to_sha: head!.head_sha,
              to_branch: head!.head_branch,
            })
            .where('id', '=', id)
            .execute();
        }
        // By Done the release shipped: the customers whose fix it ended hear their request is solved, in its transaction (solved-when-shipped design, "Telling").
        const told =
          mode.kind === 'done'
            ? await tellRequests(trx, await requestsFixedBy(trx, taking), self, access.caller)
            : [];
        // 4. The next release, always one.
        await ensureNextRelease(trx, project.id);
        // Issues moved on may now go out with this open release.
        if (movedTo !== null) await suggest(trx, project.id, unfinished);
        await this.audit.record(
          {
            action: 'code_release_cut',
            details: { releaseId: id, unfinished: body.unfinished },
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: project.id },
          },
          trx,
        );
        const after = await nextReleaseOf(trx, project.id);
        const keys = (await issueRows(trx, [...live])).map((r) => keyOf(project.key, r.number));
        return {
          release: await releaseOf(trx, access, project, id),
          unfinished: keys.sort(),
          movedTo: movedTo?.name ?? null,
          next: after!.name,
          ...(await toldOf(trx, access, told)),
        };
      }),
    );
  }

  /** `PUT /projects/:key/release-issues` (design, "How an issue is in a release", "The take-out rule"): puts issues into a planned release, or takes them out with an exclusion. Idempotent: an issue already where it is asked to be writes nothing. */
  async setIssues(
    access: Access,
    key: string,
    body: CodeReleaseIssues,
  ): Promise<CodeReleaseIssuesAnswer> {
    const project = await this.mayWrite(access, key, 'code_release_issues_changed');
    const numbers =
      body.keys?.map((k) => {
        const parsed = parseIssueKey(k);
        if (!parsed || parsed.projectKey !== project.key)
          throw validationFailed({ keys: 'unknown' });
        return parsed.number;
      }) ?? [];
    return this.db.transaction().execute(async (trx) => {
      await lockWrite(trx, access, project.id);
      const mode = await lockCutFrom(trx, project.id);
      const target =
        body.release === null
          ? null
          : await trx
              .selectFrom('code_release')
              .select(['id', 'name', 'cut_at'])
              .where('id', '=', await releaseId(trx, project.id, body.release, true))
              .executeTakeFirstOrThrow();
      if (target !== null && target.cut_at !== null) throw refuse.notPlanned();
      let ids: string[];
      let epic: { id: string; key: string } | null = null;
      const stayed: { key: string; release: string }[] = [];
      if (body.epic !== undefined) {
        const parsed = parseIssueKey(body.epic);
        const row =
          parsed && parsed.projectKey === project.key
            ? await trx
                .selectFrom('issue as i')
                .innerJoin('issue_type as t', 't.id', 'i.type_id')
                .select(['i.id', 'i.number'])
                .where('i.project_id', '=', project.id)
                .where('i.number', '=', parsed.number)
                .where('i.deleted_at', 'is', null)
                .where('t.level', '=', 'epic')
                .executeTakeFirst()
            : undefined;
        if (!row) throw validationFailed({ epic: 'unknown' });
        epic = { id: row.id, key: keyOf(project.key, row.number) };
        // Its open issues; those planned in another release stay there and are named.
        const children = await trx
          .selectFrom('issue as i')
          .innerJoin('status as s', 's.id', 'i.status_id')
          .leftJoin('code_release_issue as ri', 'ri.issue_id', 'i.id')
          .leftJoin('code_release as r', 'r.id', 'ri.release_id')
          .select(['i.id', 'i.number', 'r.name as release_name', 'r.id as release_id'])
          .where('i.parent_id', '=', row.id)
          .where('i.deleted_at', 'is', null)
          .where('s.category', '!=', 'done')
          .orderBy('i.number')
          .execute();
        ids = [];
        for (const c of children)
          if (c.release_id === null) ids.push(c.id);
          else if (c.release_id !== target?.id)
            stayed.push({ key: keyOf(project.key, c.number), release: c.release_name! });
      } else {
        const found = await trx
          .selectFrom('issue as i')
          .innerJoin('issue_type as t', 't.id', 'i.type_id')
          .select(['i.id', 'i.number', 't.level'])
          .where('i.project_id', '=', project.id)
          .where('i.deleted_at', 'is', null)
          .where('i.number', 'in', numbers)
          .execute();
        ids = numbers.map((n) => {
          const row = found.find((f) => f.number === n);
          if (!row) throw validationFailed({ keys: 'unknown' });
          if (row.level === 'epic') throw validationFailed({ keys: 'epic' });
          return row.id;
        });
      }
      const rows = await storedOf(trx, ids);
      const releases = new Map(
        (
          await trx
            .selectFrom('code_release')
            .select(['id', 'name', 'cut_at'])
            .where('project_id', '=', project.id)
            .execute()
        ).map((r) => [r.id, r]),
      );
      const excluded = new Set(
        ids.length === 0
          ? []
          : (
              await trx
                .selectFrom('code_release_exclusion')
                .select('issue_id')
                .where('issue_id', 'in', ids)
                .execute()
            ).map((r) => r.issue_id),
      );
      const next = await nextReleaseOf(trx, project.id);
      const fact = new Set((await factSetOf(trx, project.id, mode)).map((f) => f.id));
      const moved: string[] = [];
      for (const issueId of ids) {
        const row = rows.find((r) => r.issue_id === issueId);
        const now = row === undefined ? undefined : releases.get(row.release_id);
        if (now !== undefined && now.cut_at !== null) {
          // An open or shipped release is a fact.
          if (body.keys !== undefined) throw refuse.notPlanned();
          continue;
        }
        const before = beforeOf(row?.release_id ?? null, row, excluded.has(issueId));
        if (target === null) {
          const wasInFact = row === undefined && fact.has(issueId);
          if (row === undefined && !wasInFact) continue;
          if (row !== undefined)
            await trx.deleteFrom('code_release_issue').where('issue_id', '=', issueId).execute();
          await trx
            .insertInto('code_release_exclusion')
            .values({ issue_id: issueId, excluded_by: access.caller.userId })
            .onConflict((oc) => oc.column('issue_id').doNothing())
            .execute();
          await trx
            .deleteFrom('code_release_suggestion')
            .where('issue_id', '=', issueId)
            .where('answer', 'is', null)
            .execute();
          const from = row === undefined ? next! : { id: now!.id, name: now!.name };
          await historyRow(trx, access.caller, project.id, issueId, from, null, { before });
          moved.push(issueId);
          continue;
        }
        if (row?.release_id === target.id) continue;
        if (row === undefined)
          await trx
            .insertInto('code_release_issue')
            .values({
              release_id: target.id,
              issue_id: issueId,
              added: 'planned',
              added_by: access.caller.userId,
              epic_id: epic?.id ?? null,
            })
            .execute();
        else
          await trx
            .updateTable('code_release_issue')
            .set({
              release_id: target.id,
              added: 'planned',
              added_by: access.caller.userId,
              added_at: sql<Date>`now()`,
              from_release_id: row.release_id,
              epic_id: epic?.id ?? null,
            })
            .where('issue_id', '=', issueId)
            .execute();
        await trx.deleteFrom('code_release_exclusion').where('issue_id', '=', issueId).execute();
        // A move by hand into the release a suggestion points to ends it.
        await trx
          .deleteFrom('code_release_suggestion')
          .where('issue_id', '=', issueId)
          .where('to_release_id', '=', target.id)
          .where('answer', 'is', null)
          .execute();
        // From a planned release, from the next release's fact set (into another), or from no release: joining by fact the release it is now planned in, the plan is still a change, and its Undo puts the issue back in the fact set.
        const from =
          now !== undefined
            ? { id: now.id, name: now.name }
            : fact.has(issueId) && next !== undefined && next.id !== target.id
              ? next
              : null;
        await historyRow(trx, access.caller, project.id, issueId, from, target, {
          before,
          ...(epic === null ? {} : { epic: epic.key }),
        });
        moved.push(issueId);
      }
      if (target !== null) await suggest(trx, project.id, moved);
      if (moved.length > 0)
        await this.record(trx, access, project.id, {
          action: 'code_release_issues_changed',
          details: { releaseId: target?.id ?? null, issueIds: moved },
        });
      const keys = new Map(
        (await issueRows(trx, moved)).map((r) => [r.id, keyOf(project.key, r.number)]),
      );
      return {
        moved: moved.map((m) => keys.get(m)!),
        stayed,
        move: access.caller.requestId,
      };
    });
  }

  /** `POST /projects/:key/release-suggestions/:id`: Move or Keep (design, "Suggestions and the keep rule"). */
  async answer(
    access: Access,
    key: string,
    suggestionId: string,
    body: CodeSuggestionAnswer,
  ): Promise<CodeSuggestionAnswered> {
    const project = await this.mayWrite(access, key, 'code_release_suggestion_answered');
    return this.db.transaction().execute(async (trx) => {
      await lockWrite(trx, access, project.id);
      await lockCutFrom(trx, project.id);
      const s = await shownSuggestion(trx, project.id, suggestionId);
      if (s.answer !== null) {
        if (s.answer !== body.answer) throw refuse.answered();
        return {
          suggestion: await suggestionOf(trx, project.key, suggestionId),
          move: access.caller.requestId,
        };
      }
      if (body.answer === 'move') {
        // Its own release was cut meanwhile: the plan is a fact now, and the suggestion shows no more.
        if (s.from_cut_at !== null) throw refuse.notPlanned();
        const row = (await storedOf(trx, [s.issue_id]))[0]!;
        await trx
          .updateTable('code_release_issue')
          .set({
            release_id: s.to_release_id,
            added: 'moved',
            added_by: access.caller.userId,
            added_at: sql<Date>`now()`,
            from_release_id: row.release_id,
            epic_id: null,
          })
          .where('issue_id', '=', s.issue_id)
          .execute();
        await historyRow(
          trx,
          access.caller,
          project.id,
          s.issue_id,
          { id: row.release_id, name: s.from_name },
          { id: s.to_release_id, name: s.to_name },
          { suggestion: suggestionId, before: beforeOf(row.release_id, row, false) },
        );
      }
      await trx
        .updateTable('code_release_suggestion')
        .set({
          answer: body.answer,
          answered_by: access.caller.userId,
          answered_at: sql<Date>`now()`,
          answered_via: access.caller.credential.kind === 'token' ? 'token' : 'session',
          answered_client: access.caller.clientName,
        })
        .where('id', '=', suggestionId)
        .execute();
      await this.record(trx, access, project.id, {
        action: 'code_release_suggestion_answered',
        details: { suggestionId, answer: body.answer },
      });
      return {
        suggestion: await suggestionOf(trx, project.key, suggestionId),
        move: access.caller.requestId,
      };
    });
  }

  /** `DELETE /projects/:key/release-suggestions/:id/answer`: Keep's Undo, the suggestion pending again. A Move is undone through `POST /undo`. */
  async unanswer(
    access: Access,
    key: string,
    suggestionId: string,
  ): Promise<CodeSuggestionAnswered> {
    const project = await this.mayWrite(access, key, 'code_release_suggestion_answered');
    return this.db.transaction().execute(async (trx) => {
      await lockWrite(trx, access, project.id);
      const s = await shownSuggestion(trx, project.id, suggestionId);
      if (s.answer === 'move') throw refuse.answered();
      if (s.answer === 'keep')
        await trx
          .updateTable('code_release_suggestion')
          .set({
            answer: null,
            answered_by: null,
            answered_at: null,
            answered_via: null,
            answered_client: null,
          })
          .where('id', '=', suggestionId)
          .execute();
      return {
        suggestion: await suggestionOf(trx, project.key, suggestionId),
        move: access.caller.requestId,
      };
    });
  }

  /** search_issues' `release` filter, by the release page's scope: a release's issues (`next` with its fact set), or `none`, the project's issues in no stored row and not joining the next release by fact. */
  async scopeIds(access: Access, key: string, release: string): Promise<string[]> {
    const project = await deliveryProject(this.db, access, key);
    if (release.toLowerCase() !== 'none')
      return (
        await scopeOf(this.db, project.id, await releaseId(this.db, project.id, release, true))
      ).all;
    const next = await nextReleaseOf(this.db, project.id);
    const joining = new Set(
      next === undefined ? [] : (await scopeOf(this.db, project.id, next.id)).fact.map((f) => f.id),
    );
    // ponytail: every issue id of the project in one list; a NOT EXISTS filter in the search if projects grow past tens of thousands.
    const rows = await this.db
      .selectFrom('issue as i')
      .select('i.id')
      .where('i.project_id', '=', project.id)
      .where('i.deleted_at', 'is', null)
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('code_release_issue as r')
              .select('r.issue_id')
              .whereRef('r.issue_id', '=', 'i.id'),
          ),
        ),
      )
      .execute();
    return rows.map((r) => r.id).filter((id) => !joining.has(id));
  }

  /** The issue's own suggestion, for MCP's `answer_release_suggestion`: the one its Details shows, when that one is pending. */
  async suggestionOfIssue(access: Access, key: string): Promise<{ project: string; id: string }> {
    const { id } = await readerIssue(this.db, access, key);
    const found = await shownOfIssue(this.db, id);
    if (found?.answer !== null) throw suggestionNotFound();
    return { project: parseIssueKey(key)!.projectKey, id: found.id };
  }

  private async record(
    trx: Kysely<DB>,
    access: Access,
    projectId: string,
    change:
      | { action: 'code_release_planned'; details: { releaseId: string } }
      | {
          action: 'code_release_changed';
          details: { releaseId: string; fields: ('name' | 'target')[] };
        }
      | {
          action: 'code_release_issues_changed';
          details: { releaseId: string | null; issueIds: string[] };
        }
      | {
          action: 'code_release_suggestion_answered';
          details: { suggestionId: string; answer: 'move' | 'keep' };
        },
  ): Promise<void> {
    await this.audit.record(
      {
        ...change,
        outcome: 'success',
        ...byCaller(access.caller),
        target: { type: 'project', id: projectId },
      },
      trx,
    );
  }

  // A delivery project the caller reads and may plan in (project Member or Admin); a reader without the right is 403, recorded.
  private async mayWrite(
    access: Access,
    key: string,
    action:
      | 'code_release_cut'
      | 'code_release_planned'
      | 'code_release_issues_changed'
      | 'code_release_suggestion_answered'
      | 'code_release_changed',
  ): Promise<{ id: string; key: string }> {
    const project = await deliveryProject(this.db, access, key);
    const { visibility } = await this.db
      .selectFrom('project')
      .select('visibility')
      .where('id', '=', project.id)
      .executeTakeFirstOrThrow();
    if (mayPlan(access, project.id, visibility as Visibility)) return project;
    await this.audit.record({
      action,
      details: {},
      outcome: 'denied',
      ...byCaller(access.caller),
      target: { type: 'project', id: project.id },
    });
    throw forbidden();
  }
}

/* ===== Locks and lookups ===== */

/** Planning goes with issue work (decision 20): `plan` on the project for a session; a token keeps no `plan`, so issues:write's `update` on the project's issues stands for it, the same people. */
export function mayPlan(access: Access, projectId: string, visibility: Visibility): boolean {
  return (
    allowed(access.ability, 'plan', subject('Project', { id: projectId, visibility })) ||
    allowed(
      access.ability,
      'update',
      subject('Issue', { id: '', projectId, projectVisibility: visibility }),
    )
  );
}

// The project's row first (every release write), then the caller as they are now (security review A2-1): still active, still reading it (else the missing project's 404) and still planning in it on the locked visibility (else 403), as views.service's command does. Refused when archived.
async function lockWrite(trx: Kysely<DB>, access: Access, projectId: string): Promise<void> {
  const row = await lockProject(trx, projectId);
  await stillActive(trx, access, projectId);
  stillMay(access, row, 'read');
  if (!mayPlan(access, projectId, row.visibility as Visibility)) throw forbidden();
  if (row.archived_at !== null) throw settingsError.archived();
}

// By environments, `cutFrom`'s row after the project's, as Cut takes it: an arrival meanwhile writes its suggestion either way.
async function lockCutFrom(trx: Kysely<DB>, projectId: string): Promise<Mode> {
  const mode = modeOf(await environmentsOf(trx, projectId));
  if (mode.kind === 'environments')
    await trx
      .selectFrom('code_environment')
      .select('id')
      .where('id', '=', mode.cutFrom.id)
      .forUpdate()
      .execute();
  return mode;
}

async function taken(db: Kysely<DB>, projectId: string, name: string): Promise<boolean> {
  return (
    (await db
      .selectFrom('code_release')
      .select('id')
      .where('project_id', '=', projectId)
      .where('name', '=', name)
      .executeTakeFirst()) !== undefined
  );
}

// A release by its name; `next` the next release where `alias` allows it (reads and membership), never for a write that names it.
async function releaseId(
  db: Kysely<DB>,
  projectId: string,
  name: string,
  alias: boolean,
): Promise<string> {
  if (alias && name.toLowerCase() === 'next') {
    const next = await nextReleaseOf(db, projectId);
    if (!next) throw releaseNotFound();
    return next.id;
  }
  const row = await db
    .selectFrom('code_release')
    .select('id')
    .where('project_id', '=', projectId)
    .where('name', '=', name)
    .executeTakeFirst();
  if (!row) throw releaseNotFound();
  return row.id;
}

function storedOf(db: Kysely<DB>, ids: readonly string[]) {
  return ids.length === 0
    ? Promise.resolve([] as (Stored & { release_id: string })[])
    : db
        .selectFrom('code_release_issue')
        .select([
          'issue_id',
          'release_id',
          'added',
          'added_by',
          'added_at',
          'from_release_id',
          'epic_id',
        ])
        .where('issue_id', 'in', [...ids])
        .execute();
}

const beforeOf = (release: string | null, row: Stored | undefined, excluded: boolean): Before => ({
  release,
  added: row?.added ?? null,
  addedBy: row?.added_by ?? null,
  addedAt: row === undefined ? null : row.added_at.toISOString(),
  from: row?.from_release_id ?? null,
  epic: row?.epic_id ?? null,
  excluded,
});

/* ===== Scope ===== */

// The next release's Ship or Cut: what it takes (its finished rows and the fact set) and what it leaves (`unfinished`, deleted issues' rows included).
async function takingOf(
  db: Kysely<DB>,
  projectId: string,
  mode: Mode,
  releaseId: string,
): Promise<{ taking: string[]; fact: string[]; unfinished: string[] }> {
  if (mode.kind === 'environments' && (await openReleaseOf(db, projectId)))
    return { taking: [], fact: [], unfinished: [] };
  const rows = await db
    .selectFrom('code_release_issue as ri')
    .innerJoin('issue as i', 'i.id', 'ri.issue_id')
    .select([
      'ri.issue_id',
      'i.deleted_at',
      'i.resolved_at',
      mode.kind === 'environments'
        ? sql<boolean>`exists (select 1 from issue_environment e where e.issue_id = i.id and e.environment_id = ${mode.cutFrom.id})`.as(
            'there',
          )
        : sql<boolean>`i.resolved_at is not null`.as('there'),
    ])
    .where('ri.release_id', '=', releaseId)
    .execute();
  const finished = rows.filter((r) => r.deleted_at === null && r.there).map((r) => r.issue_id);
  const unfinished = rows.filter((r) => !(r.deleted_at === null && r.there)).map((r) => r.issue_id);
  const fact = (
    mode.kind === 'done'
      ? await doneSet(db, projectId).execute()
      : await cutSet(db, projectId, mode.cutFrom.id, mode.shipsTo.id).execute()
  ).map((f) => f.id);
  return { taking: [...finished, ...fact], fact, unfinished };
}

// A release's issue ids: its stored rows of live issues, and for the next release its fact set.
async function scopeOf(
  db: Kysely<DB>,
  projectId: string,
  id: string,
): Promise<{
  stored: (Stored & { reached_at: Date | null })[];
  fact: { id: string; reached_at: Date | null }[];
  all: string[];
}> {
  const stored = await db
    .selectFrom('code_release_issue as ri')
    .innerJoin('issue as i', 'i.id', 'ri.issue_id')
    .select([
      'ri.issue_id',
      'ri.added',
      'ri.added_by',
      'ri.added_at',
      'ri.from_release_id',
      'ri.epic_id',
      sql<Date | null>`null`.as('reached_at'),
    ])
    .where('ri.release_id', '=', id)
    .where('i.deleted_at', 'is', null)
    .execute();
  const next = await nextReleaseOf(db, projectId);
  const fact =
    next?.id === id ? await factSetOf(db, projectId, await modeOfProject(db, projectId)) : [];
  return { stored, fact, all: [...stored.map((s) => s.issue_id), ...fact.map((f) => f.id)] };
}

/* ===== Rows ===== */

// The rows of issues by id, newest arrival first (or by number), as Releases and a release list them.
async function releaseIssues(
  db: Kysely<DB>,
  projectKey: string,
  arrived: readonly { id: string; reached_at: Date | null }[],
  order: 'arrival' | 'number' = 'arrival',
): Promise<CodeReleaseIssue[]> {
  if (arrived.length === 0) return [];
  const at = new Map(arrived.map((a) => [a.id, a.reached_at]));
  const rows = await issueRows(db, [...at.keys()]);
  return rows
    .map((r) => ({ row: r, reached: at.get(r.id) ?? null }))
    .sort((a, b) =>
      order === 'number'
        ? a.row.number - b.row.number
        : (b.reached?.getTime() ?? 0) - (a.reached?.getTime() ?? 0) || b.row.number - a.row.number,
    )
    .map(({ row, reached }) => ({ ...issueOf(projectKey, row), reachedAt: iso(reached) }));
}

function issueRows(db: Kysely<DB>, ids: readonly string[]): Promise<IssueRow[]> {
  if (ids.length === 0) return Promise.resolve([]);
  return db
    .selectFrom('issue as i')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .innerJoin('status as s', 's.id', 'i.status_id')
    .select([
      'i.id',
      'i.number',
      'i.title',
      'i.resolved_at',
      'i.deleted_at',
      't.name as type_name',
      't.icon as type_icon',
      's.name as status_name',
      's.color as status_color',
      's.category as status_category',
    ])
    .where('i.id', 'in', [...ids])
    .execute();
}

const issueOf = (projectKey: string, r: IssueRow) => ({
  key: keyOf(projectKey, r.number),
  title: r.title,
  type: { name: r.type_name, icon: r.type_icon as TypeIcon },
  status: {
    name: r.status_name,
    color: r.status_color,
    category: r.status_category as StatusCategory,
  },
  section: r.type_icon === 'bug' ? ('fixes' as const) : ('new' as const),
});

const plain = (projectKey: string, row: IssueRow) => ({
  key: keyOf(projectKey, row.number),
  title: row.title,
  status: {
    name: row.status_name,
    color: row.status_color,
    category: row.status_category as StatusCategory,
  },
});

async function people(
  db: Kysely<DB>,
  ids: readonly (string | null)[],
): Promise<Map<string, { id: string; name: string; image: string | null }>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .selectFrom('user')
    .select(['id', 'name', 'image'])
    .where('id', 'in', wanted)
    .execute();
  return new Map(rows.map((u) => [u.id, { id: u.id, name: u.name, image: httpsImage(u.image) }]));
}

/* ===== Suggestions ===== */

// A suggestion as the pages show it: pending or kept, of a live issue in a release other than its target (design, "When a suggestion shows"); else it is not found.
async function shownSuggestion(trx: Kysely<DB>, projectId: string, suggestionId: string) {
  const s = await trx
    .selectFrom('code_release_suggestion as s')
    .innerJoin('code_release as t', 't.id', 's.to_release_id')
    .innerJoin('issue as i', 'i.id', 's.issue_id')
    .innerJoin('code_release_issue as ri', 'ri.issue_id', 's.issue_id')
    .innerJoin('code_release as p', 'p.id', 'ri.release_id')
    .select([
      's.issue_id',
      's.to_release_id',
      's.answer',
      't.name as to_name',
      'p.name as from_name',
      'p.cut_at as from_cut_at',
      'ri.release_id',
    ])
    .where('s.id', '=', suggestionId)
    .where('t.project_id', '=', projectId)
    .where('i.deleted_at', 'is', null)
    .forUpdate('s')
    .executeTakeFirst();
  // A Move answered stays readable for its idempotent repeat; anything else must still show.
  if (!s || (s.answer !== 'move' && s.release_id === s.to_release_id)) throw suggestionNotFound();
  return s;
}

type SuggestionRow = {
  id: string;
  issue_id: string;
  to_release_id: string;
  strength: string;
  evidence: unknown;
  answer: string | null;
  answered_by: string | null;
  answered_at: Date | null;
  to_name: string;
  to_cut_at: Date | null;
  to_shipped_at: Date | null;
  from_name: string | null;
};

function suggestionRows(db: Kysely<DB>) {
  return db
    .selectFrom('code_release_suggestion as s')
    .innerJoin('code_release as t', 't.id', 's.to_release_id')
    .innerJoin('issue as i', 'i.id', 's.issue_id')
    .leftJoin('code_release_issue as ri', 'ri.issue_id', 's.issue_id')
    .leftJoin('code_release as p', 'p.id', 'ri.release_id')
    .select([
      's.id',
      's.issue_id',
      's.to_release_id',
      's.strength',
      's.evidence',
      's.answer',
      's.answered_by',
      's.answered_at',
      't.name as to_name',
      't.cut_at as to_cut_at',
      't.shipped_at as to_shipped_at',
      'p.name as from_name',
    ])
    .where('i.deleted_at', 'is', null);
}

// The one suggestion an issue's Details shows (and MCP answers): on its own planned release, pending before kept, the newest first.
function shownOfIssue(db: Kysely<DB>, issueId: string): Promise<SuggestionRow | undefined> {
  return suggestionRows(db)
    .where('s.issue_id', '=', issueId)
    .whereRef('ri.release_id', '!=', 's.to_release_id')
    .where('p.cut_at', 'is', null)
    .where('s.answer', 'is distinct from', 'move')
    .orderBy(sql`s.answer is null`, 'desc')
    .orderBy('s.first_seen_at', 'desc')
    .executeTakeFirst();
}

async function suggestionsOf(
  db: Kysely<DB>,
  projectKey: string,
  rows: readonly SuggestionRow[],
): Promise<CodeReleaseSuggestion[]> {
  const issues = new Map(
    (
      await issueRows(
        db,
        rows.map((r) => r.issue_id),
      )
    ).map((r) => [r.id, r]),
  );
  const who = await people(
    db,
    rows.map((r) => r.answered_by),
  );
  return rows.map((r) => ({
    id: r.id,
    issue: plain(projectKey, issues.get(r.issue_id)!),
    from: r.from_name ?? '',
    to: r.to_name,
    toState: stateOf({ cut_at: r.to_cut_at, shipped_at: r.to_shipped_at }),
    strength: r.strength as 'strong' | 'weak',
    evidence: z.parse(codeReleaseEvidenceSchema, r.evidence),
    answer: r.answer as 'move' | 'keep' | null,
    answeredBy: r.answered_by === null ? null : (who.get(r.answered_by) ?? null),
    answeredAt: iso(r.answered_at),
  }));
}

async function suggestionOf(
  db: Kysely<DB>,
  projectKey: string,
  id: string,
): Promise<CodeReleaseSuggestion> {
  const rows = await suggestionRows(db).where('s.id', '=', id).execute();
  return (await suggestionsOf(db, projectKey, rows))[0]!;
}

/* ===== The release ===== */

async function releaseOf(
  db: Kysely<DB>,
  access: Access,
  project: { id: string; key: string },
  id: string,
): Promise<CodeRelease> {
  const r = await db
    .selectFrom('code_release as r')
    .selectAll('r')
    .select(sql<string | null>`r.target_date::text`.as('target'))
    .where('r.id', '=', id)
    .executeTakeFirstOrThrow();
  const envs = await environmentsOf(db, project.id);
  const mode = modeOf(envs);
  const state = stateOf(r);
  const next = (await nextReleaseOf(db, project.id))?.id === id;
  // A release by Done points at no environment; a planned one by environments at the project's now.
  const cutFrom =
    state === 'planned'
      ? mode.kind === 'environments'
        ? mode.cutFrom
        : undefined
      : envs.find((e) => e.id === r.cut_from_id);
  const shipsTo =
    state === 'planned'
      ? mode.kind === 'environments'
        ? mode.shipsTo
        : undefined
      : envs.find((e) => e.id === r.ships_to_id);
  const previous =
    r.cut_at === null
      ? undefined
      : await db
          .selectFrom('code_release')
          .select(['name', 'to_sha'])
          .where('project_id', '=', project.id)
          .where('cut_at', 'is not', null)
          .where((eb) =>
            eb.or([
              eb('cut_at', '<', r.cut_at!),
              eb.and([eb('cut_at', '=', r.cut_at!), eb('id', '<', r.id)]),
            ]),
          )
          .orderBy('cut_at', 'desc')
          .orderBy('id', 'desc')
          .executeTakeFirst();
  const from =
    previous !== undefined && r.from_sha !== null
      ? { release: previous.name, sha: r.from_sha }
      : null;
  const github =
    cutFrom === undefined || r.cut_at === null
      ? undefined
      : await db
          .selectFrom('code_environment as e')
          .innerJoin('code_repository as repo', 'repo.id', 'e.repository_id')
          .innerJoin('code_installation as i', 'i.id', 'repo.installation_id')
          .innerJoin('code_connection as c', 'c.id', 'i.connection_id')
          .select(['c.github_url', 'repo.full_name'])
          .where('e.id', '=', cutFrom.id)
          .executeTakeFirst();

  const scope = await scopeOf(db, project.id, id);
  const ids = scope.all;
  // Each issue with the furthest environment it reached.
  const arrivals =
    ids.length === 0
      ? []
      : await db
          .selectFrom('issue_environment')
          .select(['issue_id', 'environment_id', 'reached_at'])
          .where('issue_id', 'in', ids)
          .execute();
  const position = new Map(envs.map((e) => [e.id, e]));
  const furthest = new Map<string, { env: Env; at: Date }>();
  for (const a of arrivals) {
    const env = position.get(a.environment_id);
    if (env === undefined) continue;
    const was = furthest.get(a.issue_id);
    if (was === undefined || env.position > was.env.position)
      furthest.set(a.issue_id, { env, at: a.reached_at });
  }
  const onCutFrom = (issueId: string) =>
    cutFrom !== undefined &&
    arrivals.find((a) => a.issue_id === issueId && a.environment_id === cutFrom.id);
  const rows = await issueRows(db, ids);
  rows.sort((a, b) => a.number - b.number);
  const stored = new Map(scope.stored.map((s) => [s.issue_id, s]));
  const who = await people(db, [r.created_by, r.cut_by, ...scope.stored.map((s) => s.added_by)]);
  const fromNames = new Map(
    (
      await db
        .selectFrom('code_release')
        .select(['id', 'name'])
        .where('project_id', '=', project.id)
        .execute()
    ).map((x) => [x.id, x.name]),
  );
  const epics = new Map(
    (
      await issueRows(
        db,
        scope.stored.flatMap((s) => (s.epic_id === null ? [] : [s.epic_id])),
      )
    ).map((e) => [e.id, { key: keyOf(project.key, e.number), title: e.title }]),
  );
  const joinedAt = (row: IssueRow): string | null => {
    if (mode.kind === 'done' || cutFrom === undefined) return iso(row.resolved_at);
    const at = onCutFrom(row.id);
    return at ? at.reached_at.toISOString() : null;
  };
  // Done by Done; on `cutFrom` by environments: what Ship or Cut takes.
  const finishedOf = (row: IssueRow) =>
    mode.kind === 'done' || cutFrom === undefined ? row.resolved_at !== null : !!onCutFrom(row.id);
  const issues = rows.map((row) => {
    const far = furthest.get(row.id);
    const s = stored.get(row.id);
    const finished = finishedOf(row);
    return {
      ...issueOf(project.key, row),
      reachedAt: iso(far?.at ?? null),
      where: far?.env.name ?? null,
      how: {
        added: (s?.added ?? 'cut') as CodeReleaseAdded,
        by: s?.added_by == null ? null : (who.get(s.added_by) ?? null),
        at: s === undefined ? null : s.added_at.toISOString(),
        from: s?.from_release_id == null ? null : (fromNames.get(s.from_release_id) ?? null),
        epic: s?.epic_id == null ? null : (epics.get(s.epic_id) ?? null),
        joinedAt: joinedAt(row),
      },
      group: groupOf(row.status_category),
      unfinished: next && !finished,
    };
  });

  // The warnings: Done with a pull request still open; on the last environment but not Done.
  const used = (await usedRepositories(db, project.id)).map(([repo]) => repo);
  const done = rows.filter((row) => row.status_category === 'done').map((row) => row.id);
  const openPulls =
    done.length === 0 || used.length === 0
      ? []
      : await db
          .selectFrom('code_pull_request as p')
          .innerJoin('code_issue_link as l', 'l.pull_request_id', 'p.id')
          .select(['l.issue_id', 'p.number', 'p.requested_reviewers', 'p.opened_at'])
          .where('l.issue_id', 'in', done)
          .where('p.state', '=', 'open')
          .where('p.merged_at', 'is', null)
          .where('p.repository_id', 'in', used)
          .orderBy('p.opened_at', 'desc')
          .execute();
  const names = await actorNames(
    db,
    used,
    openPulls.flatMap((p) => p.requested_reviewers as string[]),
  );
  const warnings: CodeReleaseWarning[] = [];
  const pending = rows.flatMap((row) => {
    const pull = openPulls.find((p) => p.issue_id === row.id);
    return pull === undefined
      ? []
      : [
          {
            ...plain(project.key, row),
            pullRequest: {
              number: pull.number,
              waitingFor: (pull.requested_reviewers as string[]).map((login) => ({
                login,
                name: names.get(login) ?? login,
              })),
            },
          },
        ];
  });
  if (pending.length > 0) warnings.push({ kind: 'done_pull_request_open', issues: pending });
  const shippedNotDone = rows.filter(
    (row) =>
      row.status_category !== 'done' &&
      r.ships_to_id !== null &&
      arrivals.some((a) => a.issue_id === row.id && a.environment_id === r.ships_to_id),
  );
  if (shippedNotDone.length > 0)
    warnings.push({
      kind: 'shipped_not_done',
      issues: shippedNotDone.map((row) => ({ ...plain(project.key, row), pullRequest: null })),
    });

  // Both directions: to this release, and for its issues to another; pending, or kept on the issue's own release.
  const suggestions =
    mode.kind === 'done'
      ? []
      : await suggestionsOf(
          db,
          project.key,
          (
            await suggestionRows(db)
              .where((eb) => eb.or([eb('s.to_release_id', '=', id), eb('ri.release_id', '=', id)]))
              .whereRef('ri.release_id', '!=', 's.to_release_id')
              .where('p.cut_at', 'is', null)
              .where((eb) =>
                eb.or([
                  eb('s.answer', 'is', null),
                  eb.and([eb('s.answer', '=', 'keep'), eb('ri.release_id', '=', id)]),
                ]),
              )
              .orderBy('s.first_seen_at')
              .execute()
          ).filter((s) => s.from_name !== null),
        );

  const { customers, customersHidden, hiddenHear } = await customersOf(db, access, {
    id,
    projectId: project.id,
    shipped: state === 'shipped',
    byDone: mode.kind === 'done',
    ids,
    unfinished: new Set(rows.filter((row) => !finishedOf(row)).map((row) => row.id)),
  });

  return {
    name: r.name,
    version: r.version,
    state,
    next,
    target: r.target,
    targetSetAt: iso(r.target_set_at),
    plannedBy: r.created_by === null ? null : (who.get(r.created_by) ?? null),
    cutFrom: cutFrom === undefined ? null : ref(cutFrom),
    shipsTo: shipsTo === undefined ? null : ref(shipsTo),
    cutAt: iso(r.cut_at),
    cutBy: r.cut_by === null ? null : (who.get(r.cut_by) ?? null),
    shippedAt: iso(r.shipped_at),
    from,
    to: r.to_sha,
    toBranch: r.to_branch,
    compareUrl:
      from === null || github === undefined || r.to_sha === null
        ? null
        : `${github.github_url}/${github.full_name}/compare/${from.sha}...${r.to_sha}`,
    description: r.description,
    counts: await countsOf(db, ids),
    issues,
    suggestions,
    warnings,
    customers,
    customersHidden,
    hiddenHear,
  };
}

/** Who a ship told, as its caller reads them (solved-when-shipped design, "What MCP and the CLI show"): each request by its key, a request of a project the caller cannot read only said to exist. */
async function toldOf(
  db: Kysely<DB>,
  access: Access,
  told: readonly {
    issueId: string;
    number: number;
    company: string;
    people: string[];
    closed: boolean;
  }[],
): Promise<{ told: Told[]; toldHidden: boolean }> {
  if (told.length === 0) return { told: [], toldHidden: false };
  const { rows } = await sql<{ id: string; project_id: string; key: string }>`
    select i.id, i.project_id, p.key || '-' || i.number as key from issue i
    join project p on p.id = i.project_id
    where i.id = any(${told.map((one) => one.issueId)}::uuid[])`.execute(db);
  const readable = await readableAmong(
    db,
    access,
    rows.map((row) => row.project_id),
  );
  const shown = rows.filter((row) => readable.has(row.project_id));
  return {
    told: told.flatMap(({ issueId, number, company, people, closed }) => {
      const row = shown.find((one) => one.id === issueId);
      return row ? [{ key: row.key, number, company, people, closed }] : [];
    }),
    toldHidden: shown.length < told.length,
  };
}

/**
 * The customers a release names (solved-when-shipped design, "The release page and the Ship dialog"): on a planned or open release, the requests not told yet for their current Done whose fix (the request and the live issues that block it) has an issue in it; on a shipped one, the requests it told (`told_release_id`, so a request told again with another release leaves it). A request of a project the reader cannot read is left out and only said to exist; an archived project's tells nobody, so it is not listed. `hears` comes from the same `fixOf` the telling reads, so `ship` and `nobody` are exactly the requests this ship tells as the unfinished issues move on: none of its fix in this release left behind (`unfinished`), the request Done, and nothing of its fix on its way outside this release. `whenOut` is what it tells when they are taken out instead (by Done): taken out and not Done, they hold nothing, so a `fix_open` request Done with nothing on its way elsewhere is told too, by the ship while another issue of its fix goes out with it (the ship tells the requests its finished issues fix), else by the minute pass. `hiddenHear` says the same of the requests left out, where someone gets the mail. A blocker open again since the request's Done holds it whatever the ship or a take-out does: no `whenOut`, and `reopened` names it when it is elsewhere and readable. Names, never counts.
 */
async function customersOf(
  db: Kysely<DB>,
  access: Access,
  release: {
    id: string;
    projectId: string;
    shipped: boolean;
    byDone: boolean;
    ids: readonly string[];
    unfinished: ReadonlySet<string>;
  },
): Promise<{
  customers: CodeReleaseCustomer[];
  customersHidden: boolean;
  hiddenHear: { move: boolean; out: boolean };
}> {
  const hiddenHear = { move: false, out: false };
  const candidates = release.shipped
    ? (
        await db
          .selectFrom('service_request')
          .select('issue_id')
          .where('told_release_id', '=', release.id)
          .execute()
      ).map((row) => row.issue_id)
    : await requestsFixedBy(db, release.ids);
  if (candidates.length === 0) return { customers: [], customersHidden: false, hiddenHear };
  const { rows } = await sql<{
    issue_id: string;
    project_id: string;
    key: string;
    title: string;
    number: number;
    company_id: string;
    company_name: string;
    company_mark: string;
    requester_id: string | null;
    done: boolean;
    solved_when: string;
    live: boolean;
    told_at: Date | null;
    told_people: string[] | null;
    told_closed: boolean | null;
  }>`
    select r.issue_id, i.project_id, p.key || '-' || i.number as key, i.title, r.number, r.company_id,
      c.name as company_name, coalesce(c.short_name, c.name) as company_mark, i.requester_id,
      s.category = 'done' as done, coalesce(ps.solved_when, 'ships') as solved_when, r.told_at,
      (coalesce(ps.enabled, false) and c.archived_at is null and exists (
        select from customer_company_project a where a.company_id = r.company_id and a.project_id = i.project_id)) as live,
      (select array(select jsonb_array_elements_text(e.meta -> 'people')) from issue_event e
        where e.issue_id = r.issue_id and e.kind = 'request_told' and e.new_value #>> '{}' = ${release.id}
        order by e.occurred_at desc, e.id desc limit 1) as told_people,
      (select (e.meta ->> 'closed')::boolean from issue_event e
        where e.issue_id = r.issue_id and e.kind = 'request_told' and e.new_value #>> '{}' = ${release.id}
        order by e.occurred_at desc, e.id desc limit 1) as told_closed
    from service_request r
    join issue i on i.id = r.issue_id and i.deleted_at is null
    join project p on p.id = i.project_id and p.archived_at is null
    join status s on s.id = i.status_id
    join customer_company c on c.id = r.company_id
    left join project_service ps on ps.project_id = i.project_id
    where r.issue_id = any(${candidates}::uuid[])
      and ${release.shipped ? sql`r.told_release_id = ${release.id}::uuid` : sql`not ${requestTold('r', 'i')}`}
    order by p.key, i.number`.execute(db);
  const fixes = await fixOf(
    db,
    rows.map((row) => row.issue_id),
  );
  const readable = await readableAmong(db, access, [
    ...rows.map((row) => row.project_id),
    ...[...fixes.values()].flatMap((fix) =>
      fix.flatMap((issue) => [
        issue.projectId,
        ...(issue.release ? [issue.release.projectId] : []),
      ]),
    ),
  ]);
  const inThis = new Set(release.ids);
  const customers: CodeReleaseCustomer[] = [];
  for (const row of rows) {
    const fix = fixes.get(row.issue_id) ?? [];
    const here = fix.filter((issue) => inThis.has(issue.issueId));
    // Its fix's other issues on their way: a later release by name, else the furthest environment, each of another project after that project's name; null when the reader cannot read it.
    const elsewhere = fix.filter(
      (issue) => issue.state === 'on_its_way' && !inThis.has(issue.issueId),
    );
    const named = (projectId: string, projectName: string, name: string) =>
      projectId === release.projectId ? name : `${projectName} ${name}`;
    const laterName = (issue: (typeof fix)[number]): string | null =>
      issue.release
        ? readable.has(issue.release.projectId)
          ? named(issue.release.projectId, issue.release.projectName, issue.release.name)
          : null
        : readable.has(issue.projectId) && issue.environment !== null
          ? named(issue.projectId, issue.projectName, issue.environment)
          : null;
    const laterIssue = elsewhere.find((issue) => laterName(issue) !== null);
    const later = laterIssue ? laterName(laterIssue) : null;
    // A blocker open again since the request's Done holds it whatever this ship, an arrival or a take-out does, in this release or not (owner, 2026-12-22): it waits for that first, named only to a reader of its project.
    const open = fix.filter((issue) => issue.reopened);
    const reopened = open.find((issue) => readable.has(issue.projectId))?.key ?? null;
    const people = release.shipped
      ? (row.told_people ?? [])
      : row.live
        ? (
            await sql<{ name: string }>`
              select u.name from "user" u where ${emailedAbout(row)}
              order by lower(u.name), u.id`.execute(db)
          ).rows.map((person) => person.name)
        : [];
    const hears: CodeReleaseCustomer['hears'] = release.shipped
      ? 'told'
      : row.solved_when === 'done'
        ? 'at_done'
        : here.some((issue) => release.unfinished.has(issue.issueId))
          ? 'fix_open'
          : !row.done
            ? 'request_open'
            : elsewhere.length > 0 || open.length > 0
              ? 'later'
              : people.length === 0
                ? 'nobody'
                : 'ship';
    const whenOut: CodeReleaseCustomer['whenOut'] =
      release.shipped || !release.byDone || open.length > 0
        ? null
        : hears === 'ship' || hears === 'nobody'
          ? 'ship'
          : hears === 'fix_open' && row.done && elsewhere.length === 0
            ? here.some((issue) => !release.unfinished.has(issue.issueId))
              ? 'ship'
              : 'pass'
            : null;
    if (!readable.has(row.project_id)) {
      if (people.length > 0 && release.byDone) {
        hiddenHear.move ||= hears === 'ship';
        hiddenHear.out ||= whenOut !== null;
      }
      continue;
    }
    customers.push({
      key: row.key,
      title: row.title,
      number: row.number,
      company: { name: row.company_name, mark: row.company_mark },
      people,
      fixedBy: here
        .filter((issue) => !issue.self && readable.has(issue.projectId))
        .map((issue) => issue.key),
      self: here.some((issue) => issue.self),
      hears,
      whenOut,
      later: release.shipped || elsewhere.length === 0 ? null : later,
      // An environment is no release: the Ship dialog never calls it a later one (CS D2 review, minor 4).
      laterEnvironment: !release.shipped && laterIssue !== undefined && laterIssue.release === null,
      reopened: release.shipped ? null : reopened,
      toldAt: release.shipped ? iso(row.told_at) : null,
      closed: release.shipped && row.told_closed === true,
    });
  }
  return { customers, customersHidden: customers.length < rows.length, hiddenHear };
}

/** Where an issue is (`codeIssueEnvironmentsSchema`): every environment of its project in order with its arrival, the release that holds it (its stored row, else the next release when it is in that one's fact set, `byFact`, as the release page lists it: flow scan 2026-12-18), the planned releases for the picker, its pending or kept suggestion, and its open pull requests in the repositories the project uses now. */
export async function issueEnvironmentsOf(
  db: Kysely<DB>,
  issueId: string,
): Promise<CodeIssueEnvironments> {
  const issue = await db
    .selectFrom('issue as i')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .select(['p.id as project_id', 'p.key as project_key', 'p.kind'])
    .where('i.id', '=', issueId)
    .executeTakeFirstOrThrow();
  if (issue.kind !== 'delivery') throw issueNotFound();
  const used = (await usedRepositories(db, issue.project_id)).map(([repo]) => repo);
  const envs = await db
    .selectFrom('code_environment as e')
    .leftJoin('issue_environment as a', (join) =>
      join.onRef('a.environment_id', '=', 'e.id').on('a.issue_id', '=', issueId),
    )
    .leftJoin('code_pull_request as p', 'p.id', 'a.pull_request_id')
    .select([
      'e.id',
      'e.name',
      'e.branch',
      'e.url',
      'a.reached_at',
      'a.sha',
      'a.how',
      'a.by_login',
      'p.number',
      'p.url as pull_url',
      'p.repository_id',
    ])
    .where('e.project_id', '=', issue.project_id)
    .orderBy('e.position')
    .orderBy('e.id')
    .execute();
  const planned = await db
    .selectFrom('code_release')
    .select(['id', 'name', sql<string | null>`target_date::text`.as('target')])
    .where('project_id', '=', issue.project_id)
    .where('cut_at', 'is', null)
    .orderBy('created_at')
    .orderBy('id')
    .execute();
  const release = await db
    .selectFrom('code_release_issue as ri')
    .innerJoin('code_release as r', 'r.id', 'ri.release_id')
    .select([
      'r.id',
      'r.name',
      'r.cut_at',
      'r.shipped_at',
      sql<string | null>`r.target_date::text`.as('target'),
    ])
    .where('ri.issue_id', '=', issueId)
    .executeTakeFirst();
  // No stored row: the next release holds it by fact when it is in that release's fact set (Done, or on `cutFrom`).
  const next = planned[0];
  const byFact =
    release === undefined &&
    next !== undefined &&
    (await factSetOf(db, issue.project_id, await modeOfProject(db, issue.project_id), issueId))
      .length > 0;
  const suggestion = envs.length < 2 ? undefined : await shownOfIssue(db, issueId);
  const open =
    used.length === 0
      ? []
      : await db
          .selectFrom('code_pull_request as p')
          .innerJoin('code_issue_link as l', 'l.pull_request_id', 'p.id')
          .select(['p.number', 'p.url', 'p.requested_reviewers'])
          .distinct()
          .where('l.issue_id', '=', issueId)
          .where('p.state', '=', 'open')
          .where('p.merged_at', 'is', null)
          .where('p.repository_id', 'in', used)
          .orderBy('p.number', 'desc')
          .execute();
  const names = await actorNames(db, used, [
    ...envs.map((e) => e.by_login),
    ...open.flatMap((p) => p.requested_reviewers as string[]),
  ]);
  const actor = (login: string) => ({ login, name: names.get(login) ?? login });
  return {
    environments: envs.map((e) => ({
      id: e.id,
      name: e.name,
      branch: e.branch,
      url: e.url,
      reached:
        e.reached_at === null || e.sha === null || e.how === null
          ? null
          : {
              at: e.reached_at.toISOString(),
              sha: e.sha,
              how: e.how as CodeReachedHow,
              // A pull request of a repository the project no longer uses is not named.
              pullRequest:
                e.number === null || e.pull_url === null || !used.includes(e.repository_id ?? '')
                  ? null
                  : { number: e.number, url: e.pull_url },
              by: e.by_login === null ? null : actor(e.by_login),
            },
    })),
    release: byFact
      ? { name: next!.name, state: 'planned', next: true, target: next!.target, byFact: true }
      : release === undefined
        ? null
        : {
            name: release.name,
            state: stateOf(release),
            next: planned[0]?.id === release.id,
            target: release.target,
            byFact: false,
          },
    planned: planned.map((p, at) => ({ name: p.name, target: p.target, next: at === 0 })),
    suggestion:
      suggestion === undefined
        ? null
        : ((await suggestionsOf(db, issue.project_key, [suggestion]))[0] ?? null),
    openPullRequests: open.map((p) => ({
      number: p.number,
      url: p.url,
      waitingFor: (p.requested_reviewers as string[]).map(actor),
    })),
  };
}
