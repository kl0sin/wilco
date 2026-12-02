import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type {
  CodeIssueEnvironments,
  CodeReachedHow,
  CodeRelease,
  CodeReleaseCut,
  CodeReleaseDraft,
  CodeReleaseIssue,
  CodeReleasePatch,
  CodeReleases,
  CodeReleaseWarning,
  StatusCategory,
  TypeIcon,
  Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { readerIssue } from '../for-you/seen.service.js';
import { apiError, forbidden } from '../http/api-error.js';
import { issueNotFound } from '../issues/issue.service.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from '../projects/config-command.js';
import { cutSet } from './arrivals.js';
import { actorNames, deliveryProject, usedRepositories } from './code.service.js';

const releaseNotFound = () => apiError(404, 'release_not_found', 'Release not found');
const refuse = {
  open: () => apiError(409, 'release_open', 'A release is open.'),
  nothing: () => apiError(409, 'nothing_to_cut', 'Nothing waits to be cut.'),
  taken: () => apiError(409, 'release_name_taken', 'The project has a release of that name.'),
};

type Env = { id: string; name: string; branch: string; url: string | null; position: number };
type IssueRow = {
  id: string;
  number: number;
  title: string;
  type_name: string;
  type_icon: string;
  status_name: string;
  status_color: string;
  status_category: string;
};

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());
const ref = (e: Env) => ({ id: e.id, name: e.name, branch: e.branch });

/** A release's name when none is given (design): the newest name's second number raised, the rest dropped (2.3.1 → 2.4); the first release 1.0. */
export function nextReleaseName(newest: string | undefined): string {
  const m = newest === undefined ? null : /^(\d+)(?:\.(\d+))?/.exec(newest);
  return m === null ? '1.0' : `${m[1]}.${Number(m[2] ?? 0) + 1}`;
}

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

// Releases (design, "Releases", "The release page", "Cutting and filling a release") and where an issue is. Every read goes through the access rules: Releases and a release for a reader of the project, an issue's environments for a reader of the issue; what cannot be read answers as what does not exist. A cut and a description need project Member or Admin.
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
    const releases = (
      await this.db
        .selectFrom('code_release')
        .select(['name', 'description', 'shipped_at', 'cut_at'])
        .where('project_id', '=', project.id)
        .orderBy('cut_at', 'desc')
        .limit(100)
        .execute()
    ).map((r) => ({
      name: r.name,
      firstLine: firstLineOf(r.description),
      state: r.shipped_at === null ? ('open' as const) : ('shipped' as const),
      cutAt: r.cut_at.toISOString(),
      shippedAt: iso(r.shipped_at),
    }));
    // Fewer than two environments: the project releases by Done (design, "Releases without environments").
    if (envs.length < 2)
      return {
        cutFrom: null,
        shipsTo: null,
        next: {
          open: null,
          issues: await releaseIssues(
            this.db,
            project.key,
            await doneSet(this.db, project.id).execute(),
          ),
        },
        earlier: [],
        releases,
      };
    const cutFrom = envs.at(-2)!;
    const shipsTo = envs.at(-1)!;
    const open = await this.db
      .selectFrom('code_release')
      .select(['id', 'name', 'cut_from_id'])
      .where('project_id', '=', project.id)
      .where('shipped_at', 'is', null)
      .executeTakeFirst();
    // "Next release" is exactly the cut's set, or the open release's issues once cut.
    const waiting = open
      ? await this.db
          .selectFrom('code_release_issue as ri')
          .innerJoin('issue as i', 'i.id', 'ri.issue_id')
          .leftJoin('issue_environment as at', (join) =>
            join.onRef('at.issue_id', '=', 'i.id').on('at.environment_id', '=', open.cut_from_id),
          )
          .select(['i.id', 'at.reached_at'])
          .where('ri.release_id', '=', open.id)
          .where('i.deleted_at', 'is', null)
          .execute()
      : await cutSet(this.db, project.id, cutFrom.id, shipsTo.id).execute();
    const earlier = [];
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
      earlier.push({
        environment: ref(env),
        issues: await releaseIssues(this.db, project.key, rows),
      });
    }
    return {
      cutFrom: ref(cutFrom),
      shipsTo: ref(shipsTo),
      next: {
        open: open ? { name: open.name } : null,
        issues: await releaseIssues(this.db, project.key, waiting),
      },
      earlier,
      releases,
    };
  }

  /** `GET /projects/:key/releases/:name`. */
  async release(access: Access, key: string, name: string): Promise<CodeRelease> {
    const project = await deliveryProject(this.db, access, key);
    return releaseOf(this.db, project, await releaseId(this.db, project.id, name));
  }

  /** `GET /projects/:key/releases/:name/draft`: nothing saved. */
  async draft(access: Access, key: string, name: string): Promise<CodeReleaseDraft> {
    const project = await deliveryProject(this.db, access, key);
    const id = await releaseId(this.db, project.id, name);
    const rows = await this.db
      .selectFrom('code_release_issue as ri')
      .innerJoin('issue as i', 'i.id', 'ri.issue_id')
      .select(['i.id', sql<Date | null>`null`.as('reached_at')])
      .where('ri.release_id', '=', id)
      .where('i.deleted_at', 'is', null)
      .execute();
    return { description: draftOf(await releaseIssues(this.db, project.key, rows, 'number')) };
  }

  /** `POST /projects/:key/releases` (design, "Cutting and filling a release"; with fewer than two environments, "Releases without environments": the Done issues, shipped at the cut, no environments and no commits). */
  async cut(access: Access, key: string, body: CodeReleaseCut): Promise<CodeRelease> {
    const project = await this.mayWrite(access, key, { action: 'code_release_cut', details: {} });
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // The project's row serialises two cuts (a cut by Done locks no environment).
        const archived = await trx
          .selectFrom('project')
          .select('archived_at')
          .where('id', '=', project.id)
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        if (archived.archived_at !== null) throw settingsError.archived();
        const envs = await environmentsOf(trx, project.id);
        let range: { cutFrom: string; shipsTo: string; to: string; toBranch: string } | null = null;
        let taking: { id: string }[];
        if (envs.length < 2) {
          taking = await doneSet(trx, project.id).execute();
          if (taking.length === 0) throw refuse.nothing();
        } else {
          const cutFrom = envs.at(-2)!;
          const shipsTo = envs.at(-1)!;
          // Its row first, as arrivals take it: an issue arriving meanwhile is either in this cut or joins the open release after it.
          const head = await trx
            .selectFrom('code_environment')
            .select(['head_sha', 'head_branch'])
            .where('id', '=', cutFrom.id)
            .forUpdate()
            .executeTakeFirstOrThrow();
          const open = await trx
            .selectFrom('code_release')
            .select('id')
            .where('project_id', '=', project.id)
            .where('shipped_at', 'is', null)
            .executeTakeFirst();
          if (open) throw refuse.open();
          taking = await cutSet(trx, project.id, cutFrom.id, shipsTo.id).execute();
          if (taking.length === 0 || head.head_sha === null || head.head_branch === null)
            throw refuse.nothing();
          range = {
            cutFrom: cutFrom.id,
            shipsTo: shipsTo.id,
            to: head.head_sha,
            toBranch: head.head_branch,
          };
        }
        const names = new Set(
          (
            await trx
              .selectFrom('code_release')
              .select('name')
              .where('project_id', '=', project.id)
              .execute()
          ).map((r) => r.name),
        );
        let name = body.name;
        if (name !== undefined && names.has(name)) throw refuse.taken();
        const previous = await trx
          .selectFrom('code_release')
          .select(['name', 'to_sha'])
          .where('project_id', '=', project.id)
          .orderBy('cut_at', 'desc')
          .orderBy('id', 'desc')
          .executeTakeFirst();
        if (name === undefined) {
          name = nextReleaseName(previous?.name);
          while (names.has(name)) name = nextReleaseName(name);
        }
        const { id } = await trx
          .insertInto('code_release')
          .values({
            project_id: project.id,
            name,
            cut_from_id: range?.cutFrom ?? null,
            ships_to_id: range?.shipsTo ?? null,
            // A release by Done records no commit, so the first one by environments after it has no range.
            from_sha: range === null ? null : (previous?.to_sha ?? null),
            to_sha: range?.to ?? null,
            to_branch: range?.toBranch ?? null,
            cut_by: access.caller.userId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        // By Done it ships at its cut.
        if (range === null)
          await trx
            .updateTable('code_release')
            .set((eb) => ({ shipped_at: eb.ref('cut_at') }))
            .where('id', '=', id)
            .execute();
        await trx
          .insertInto('code_release_issue')
          .values(taking.map((t) => ({ release_id: id, issue_id: t.id, added: 'cut' })))
          .execute();
        await this.audit.record(
          {
            action: 'code_release_cut',
            details: { releaseId: id },
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: project.id },
          },
          trx,
        );
        return releaseOf(trx, project, id);
      }),
    );
  }

  /** `PATCH /projects/:key/releases/:name`: the whole description, with the release's version. */
  async patch(
    access: Access,
    key: string,
    name: string,
    body: CodeReleasePatch,
  ): Promise<CodeRelease> {
    const project = await this.mayWrite(access, key, null);
    return this.db.transaction().execute(async (trx) => {
      const archived = await trx
        .selectFrom('project')
        .select('archived_at')
        .where('id', '=', project.id)
        .forKeyShare()
        .executeTakeFirstOrThrow();
      if (archived.archived_at !== null) throw settingsError.archived();
      const id = await releaseId(trx, project.id, name);
      const row = await trx
        .selectFrom('code_release')
        .select(['version', 'description'])
        .where('id', '=', id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      if (row.version !== body.version)
        throw apiError(409, 'version_conflict', 'This release has changed since you loaded it.', {
          version: row.version,
        });
      if (row.description !== body.description)
        await trx
          .updateTable('code_release')
          .set((eb) => ({ description: body.description, version: eb('version', '+', 1) }))
          .where('id', '=', id)
          .execute();
      return releaseOf(trx, project, id);
    });
  }

  // A delivery project the caller reads and may plan in (project Member or Admin); a reader without the right is 403, recorded for a cut.
  private async mayWrite(
    access: Access,
    key: string,
    refusal: { action: 'code_release_cut'; details: Record<string, never> } | null,
  ): Promise<{ id: string; key: string }> {
    const project = await deliveryProject(this.db, access, key);
    const { visibility } = await this.db
      .selectFrom('project')
      .select('visibility')
      .where('id', '=', project.id)
      .executeTakeFirstOrThrow();
    if (
      allowed(
        access.ability,
        'plan',
        subject('Project', { id: project.id, visibility: visibility as Visibility }),
      )
    )
      return project;
    if (refusal !== null)
      await this.audit.record({
        ...refusal,
        outcome: 'denied',
        ...byCaller(access.caller),
        target: { type: 'project', id: project.id },
      });
    throw forbidden();
  }
}

/** What a cut by Done takes, and "Next release" lists, in a project with fewer than two environments (design, "Releases without environments"): its Done issues (`resolved_at` set) in no release, not an epic, not deleted. No bound by the newest cut: an issue Done again with its earlier time (an undone reopen, a restore) or Done by a transition that committed after a cut read this set would otherwise be in no release ever; "in no release" alone keeps an issue from shipping twice. `reached_at` is when it reached Done. */
function doneSet(db: Kysely<DB>, projectId: string) {
  return db
    .selectFrom('issue as i')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .select(['i.id', 'i.resolved_at as reached_at'])
    .where('i.project_id', '=', projectId)
    .where('i.deleted_at', 'is', null)
    .where('t.level', '!=', 'epic')
    .where('i.resolved_at', 'is not', null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('code_release_issue as r')
            .select('r.issue_id')
            .whereRef('r.issue_id', '=', 'i.id'),
        ),
      ),
    );
}

async function environmentsOf(db: Kysely<DB>, projectId: string): Promise<Env[]> {
  return db
    .selectFrom('code_environment')
    .select(['id', 'name', 'branch', 'url', 'position'])
    .where('project_id', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();
}

async function releaseId(db: Kysely<DB>, projectId: string, name: string): Promise<string> {
  const row = await db
    .selectFrom('code_release')
    .select('id')
    .where('project_id', '=', projectId)
    .where('name', '=', name)
    .executeTakeFirst();
  if (!row) throw releaseNotFound();
  return row.id;
}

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
  return db
    .selectFrom('issue as i')
    .innerJoin('issue_type as t', 't.id', 'i.type_id')
    .innerJoin('status as s', 's.id', 'i.status_id')
    .select([
      'i.id',
      'i.number',
      'i.title',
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
  key: `${projectKey}-${r.number}`,
  title: r.title,
  type: { name: r.type_name, icon: r.type_icon as TypeIcon },
  status: {
    name: r.status_name,
    color: r.status_color,
    category: r.status_category as StatusCategory,
  },
  section: r.type_icon === 'bug' ? ('fixes' as const) : ('new' as const),
});

async function releaseOf(
  db: Kysely<DB>,
  project: { id: string; key: string },
  id: string,
): Promise<CodeRelease> {
  const r = await db
    .selectFrom('code_release as r')
    .leftJoin('user as u', 'u.id', 'r.cut_by')
    .selectAll('r')
    .select(['u.name as cut_by_name', 'u.image as cut_by_image'])
    .where('r.id', '=', id)
    .executeTakeFirstOrThrow();
  const envs = await environmentsOf(db, project.id);
  // A release by Done points at no environment.
  const cutFrom = envs.find((e) => e.id === r.cut_from_id);
  const shipsTo = envs.find((e) => e.id === r.ships_to_id);
  const previous = await db
    .selectFrom('code_release')
    .select(['name', 'to_sha'])
    .where('project_id', '=', project.id)
    .where((eb) =>
      eb.or([
        eb('cut_at', '<', r.cut_at),
        eb.and([eb('cut_at', '=', r.cut_at), eb('id', '<', r.id)]),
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
    cutFrom === undefined
      ? undefined
      : await db
          .selectFrom('code_environment as e')
          .innerJoin('code_repository as repo', 'repo.id', 'e.repository_id')
          .innerJoin('code_installation as i', 'i.id', 'repo.installation_id')
          .innerJoin('code_connection as c', 'c.id', 'i.connection_id')
          .select(['c.github_url', 'repo.full_name'])
          .where('e.id', '=', cutFrom.id)
          .executeTakeFirst();

  // Each issue with the furthest environment it reached.
  const members = await db
    .selectFrom('code_release_issue as ri')
    .innerJoin('issue as i', 'i.id', 'ri.issue_id')
    .select('i.id')
    .where('ri.release_id', '=', id)
    .where('i.deleted_at', 'is', null)
    .execute();
  const ids = members.map((m) => m.id);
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
  const rows = ids.length === 0 ? [] : await issueRows(db, ids);
  rows.sort((a, b) => a.number - b.number);
  const issues = rows.map((row) => {
    const far = furthest.get(row.id);
    return {
      ...issueOf(project.key, row),
      reachedAt: iso(far?.at ?? null),
      where: far?.env.name ?? null,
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
      arrivals.some((a) => a.issue_id === row.id && a.environment_id === r.ships_to_id),
  );
  if (shippedNotDone.length > 0)
    warnings.push({
      kind: 'shipped_not_done',
      issues: shippedNotDone.map((row) => ({ ...plain(project.key, row), pullRequest: null })),
    });

  return {
    name: r.name,
    version: r.version,
    state: r.shipped_at === null ? 'open' : 'shipped',
    cutFrom: cutFrom === undefined ? null : ref(cutFrom),
    shipsTo: shipsTo === undefined ? null : ref(shipsTo),
    cutAt: r.cut_at.toISOString(),
    cutBy:
      r.cut_by === null
        ? null
        : { id: r.cut_by, name: r.cut_by_name ?? '', image: httpsImage(r.cut_by_image) },
    shippedAt: iso(r.shipped_at),
    from,
    to: r.to_sha,
    toBranch: r.to_branch,
    compareUrl:
      from === null || github === undefined || r.to_sha === null
        ? null
        : `${github.github_url}/${github.full_name}/compare/${from.sha}...${r.to_sha}`,
    description: r.description,
    issues,
    warnings,
  };
}

const plain = (projectKey: string, row: IssueRow) => ({
  key: `${projectKey}-${row.number}`,
  title: row.title,
  status: {
    name: row.status_name,
    color: row.status_color,
    category: row.status_category as StatusCategory,
  },
});

/** Where an issue is (`codeIssueEnvironmentsSchema`): every environment of its project in order with its arrival, the release that holds it, and its open pull requests in the repositories the project uses now. */
export async function issueEnvironmentsOf(
  db: Kysely<DB>,
  issueId: string,
): Promise<CodeIssueEnvironments> {
  const issue = await db
    .selectFrom('issue as i')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .select(['p.id as project_id', 'p.kind'])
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
  const release = await db
    .selectFrom('code_release_issue as ri')
    .innerJoin('code_release as r', 'r.id', 'ri.release_id')
    .select(['r.name', 'r.shipped_at'])
    .where('ri.issue_id', '=', issueId)
    .executeTakeFirst();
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
    release:
      release === undefined
        ? null
        : { name: release.name, state: release.shipped_at === null ? 'open' : 'shipped' },
    openPullRequests: open.map((p) => ({
      number: p.number,
      url: p.url,
      waitingFor: (p.requested_reviewers as string[]).map(actor),
    })),
  };
}
