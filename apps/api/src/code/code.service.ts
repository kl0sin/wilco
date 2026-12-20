import { randomBytes } from 'node:crypto';
import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  branchName,
  type CodeActor,
  type CodeBranch,
  type CodeCommit,
  type CodeConnection,
  type CodeDelivery,
  type CodeGithub,
  type CodeGithubHealth,
  type CodeDirectCommits,
  type CodeEpicBranch,
  type CodeEpicBranchChoices,
  type CodeEpicBranchSet,
  type CodeIssue,
  type CodeProject,
  type CodePullRequest,
  type CodePullRequestState,
  type CodeRepositoriesPut,
  type CodeSettingsPatch,
  type Visibility,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { allowed, highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { projectNotFound, readableProject, visibleProjectIds } from '../access/visible-projects.js';
import { type AuditChange, AuditLogService, byCaller } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { forbidden, apiError } from '../http/api-error.js';
import { readerIssue } from '../for-you/seen.service.js';
import { issueNotFound } from '../issues/issue.service.js';
import { configCommandAnswering, type RecordChange } from '../projects/config-command.js';
import {
  epicBranch,
  epicBranchChoices,
  epicRow,
  isMainMerge,
  mergeThatTook,
  setEpicBranch,
} from './epic-branch.js';
import { branchMatches } from './environments.service.js';
import {
  appJwt,
  convertManifest,
  hookDeliveries,
  installedRepositories,
  lastFailed,
} from './github-client.js';
import { openSealed, seal, sealedAt } from './seal.js';
import { recordInstallation } from './webhook.js';

// The newest commits an issue answers (design, call 6); the counts equal the rows.
export const ISSUE_COMMITS = 500;
// How long a connect or install `state` stays good (design, "Security").
const STATE_MINUTES = 10;

const repositoryNotFound = () => apiError(404, 'repository_not_found', 'Repository not found');
// One answer for a missing, used, expired or someone else's `state`, and for a setup return without one.
const connectNotFound = () => apiError(404, 'not_found', 'Not found');

type Purpose = 'manifest' | 'install';
type StateValue = { userId: string; purpose: Purpose };

const prState = (row: {
  state: string;
  draft: boolean;
  merged_at: Date | null;
}): CodePullRequestState =>
  row.merged_at !== null
    ? 'merged'
    : row.state === 'closed'
      ? 'closed'
      : row.draft
        ? 'draft'
        : 'open';

const iso = (date: Date | null): string | null => (date === null ? null : date.toISOString());

// The App the organisation connected, as the connect routes need it, with its key opened.
export type OpenConnection = {
  id: string;
  appId: string;
  slug: string;
  githubUrl: string;
  apiUrl: string;
  pem: string;
};

// Code linked to issues (design 2026-12-02-wilco-code-and-releases): the issue's code, the project's code settings, and the GitHub App's connect, install and setup returns. Every read goes through the access rules: an issue's code only for a reader of the issue, a project's only for a reader of the project; what cannot be read answers as what does not exist. No secret ever leaves this file but sealed.
@Injectable()
export class CodeService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
  ) {}

  /* ===== Reads ===== */

  /** `GET /issues/:key/code`: a reader of the issue; a hidden, missing or deleted issue, or an Ideas project's, is the missing issue's 404. */
  async issue(access: Access, key: string): Promise<CodeIssue> {
    const { id } = await readerIssue(this.db, access, key);
    const code = await issueCode(this.db, id);
    // An epic's Code card row comes with its code (epic branch design), so the card is drawn once, with its row.
    const row = code.connected ? await epicRow(this.db, id) : null;
    return row === null ? code : { ...code, epicBranch: row };
  }

  /** `GET /issues/:key/epic-branch`: a reader of the epic; a standard issue, a hidden, missing or deleted one, or an Ideas project's, is the missing issue's 404. */
  async epicBranch(access: Access, key: string): Promise<CodeEpicBranch> {
    const { id } = await readerIssue(this.db, access, key);
    return epicBranch(this.db, id);
  }

  /** `GET /issues/:key/epic-branch/choices`: a reader of the epic, as the read. */
  async epicBranchChoices(access: Access, key: string): Promise<CodeEpicBranchChoices> {
    const { id } = await readerIssue(this.db, access, key);
    return epicBranchChoices(this.db, id);
  }

  /** `PUT /issues/:key/epic-branch`: a reader of the epic who may edit it (`setEpicBranch`); answers the read. */
  async setEpicBranch(
    access: Access,
    key: string,
    body: CodeEpicBranchSet,
  ): Promise<CodeEpicBranch> {
    const { id } = await readerIssue(this.db, access, key);
    await setEpicBranch(this.db, this.audit, access, key, id, body);
    return epicBranch(this.db, id);
  }

  /** `GET /projects/:key/code`: every reader of a delivery project; an Ideas project is the missing project's 404. */
  async project(access: Access, key: string): Promise<CodeProject> {
    const project = await readableProject(this.db, access, key);
    return codeProjectOf(this.db, this.config, access, project.id);
  }

  /** `GET /code/github`, Organisation › GitHub (code rules design, "GitHub moves to the organisation"): an organisation Owner or Admin only; the connection and every repository of its live installations, each with the live projects that tick it (a name the reader cannot read is null). */
  async github(access: Access): Promise<CodeGithub> {
    this.connector(access);
    const orgId = await organisationId(this.db);
    const installed = await installedOf(this.db, orgId);
    const usedBy = await projectsUsing(
      this.db,
      access,
      installed.map((r) => r.id),
      null,
    );
    return {
      connection: await connectionOf(this.db, this.config, orgId),
      repositories: installed.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        url: `${r.github_url}/${r.full_name}`,
        usedBy: usedBy.get(r.id) ?? [],
      })),
    };
  }

  /** `GET /code/github/health`, Organisation › GitHub (an organisation Owner or Admin only): the App webhook's last 30 deliveries as GitHub saw them, read with the App's JWT at the connection's API address, and wilco's own "last heard". A GitHub that does not answer, refuses, or a key that no longer opens or signs, is a state, never a 500. Nothing is kept, nothing is audited (a read). */
  async health(access: Access): Promise<CodeGithubHealth> {
    this.connector(access);
    const row = await this.db
      .selectFrom('code_connection')
      .select([
        'id',
        'app_id',
        'slug',
        'account',
        'account_type',
        'github_url',
        'api_url',
        'private_key',
        'last_heard_at',
      ])
      .where('org_id', '=', await organisationId(this.db))
      .executeTakeFirst();
    const none = { lastFailed: null, deliveries: [] };
    if (!row) return { state: 'none', lastHeardAt: null, redeliverUrl: null, ...none };
    // "Recent deliveries" with "Redeliver" are on the App's Advanced tab: an organisation's App under its settings, a person's under theirs; the App's public page while the owner's kind is not known.
    const redeliverUrl =
      row.account_type === 'Organization'
        ? `${row.github_url}/organizations/${encodeURIComponent(row.account)}/settings/apps/${row.slug}/advanced`
        : row.account_type === 'User'
          ? `${row.github_url}/settings/apps/${row.slug}/advanced`
          : `${row.github_url}/apps/${row.slug}`;
    const known = { lastHeardAt: iso(row.last_heard_at), redeliverUrl };
    let jwt: string;
    try {
      jwt = appJwt(
        row.app_id,
        openSealed(this.config.authSecret, row.private_key, sealedAt('private_key', row.id)),
      );
    } catch {
      return { state: 'refused', ...known, ...none };
    }
    const listed = await hookDeliveries(row.api_url, jwt);
    if (typeof listed === 'string') return { state: listed, ...known, ...none };
    const deliveries: CodeDelivery[] = listed
      .map((d) => ({
        id: String(d.id),
        guid: d.guid,
        deliveredAt: d.delivered_at.toISOString(),
        event: d.event,
        action: d.action ?? null,
        statusCode: d.status_code,
        status: d.status,
        redelivery: d.redelivery,
        ok: d.status_code >= 200 && d.status_code < 300,
      }))
      // Newest first; in the same second, GitHub's later id is the later delivery.
      .sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt) || Number(b.id) - Number(a.id))
      .slice(0, 30);
    return {
      state: 'ok',
      ...known,
      lastFailed: lastFailed(deliveries),
      deliveries,
    };
  }

  /* ===== Settings (project Admin, versioned like the other settings commands) ===== */

  settings(access: Access, key: string, body: CodeSettingsPatch): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'code_settings_changed', details: {} },
      async (trx, project, record) => {
        const { code_branch_prefix: was } = await trx
          .selectFrom('project')
          .select('code_branch_prefix')
          .where('id', '=', project)
          .executeTakeFirstOrThrow();
        if (was === body.branchPrefix) return false;
        await trx
          .updateTable('project')
          .set({ code_branch_prefix: body.branchPrefix })
          .where('id', '=', project)
          .execute();
        await record({ action: 'code_settings_changed', details: { fields: ['branchPrefix'] } });
        return true;
      },
    );
  }

  repositories(access: Access, key: string, body: CodeRepositoriesPut): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'code_repositories_changed', details: {} },
      async (trx, project, record) => {
        // Only repositories of the installations of this organisation's connection: any other id, of another organisation included, is the unknown id's 404.
        const { org_id: orgId } = await trx
          .selectFrom('project')
          .select('org_id')
          .where('id', '=', project)
          .executeTakeFirstOrThrow();
        const offered = await installedOf(trx, orgId);
        const ids = new Set(offered.map((r) => r.id));
        if (!body.repositoryIds.every((id) => ids.has(id))) throw repositoryNotFound();
        const used = (
          await trx
            .selectFrom('project_repository')
            .select('repository_id')
            .where('project_id', '=', project)
            .execute()
        ).map((r) => r.repository_id);
        const wanted = new Set(body.repositoryIds);
        const added = body.repositoryIds.filter((id) => !used.includes(id));
        // Only among the repositories shown: a tick of one GitHub took away stays, hidden, so it links again when given back.
        const removed = used.filter((id) => ids.has(id) && !wanted.has(id));
        if (added.length === 0 && removed.length === 0) return false;
        // An environment reads its branches from one of them (design, call 8).
        if (
          removed.length > 0 &&
          (await trx
            .selectFrom('code_environment')
            .select('id')
            .where('project_id', '=', project)
            .where('repository_id', 'in', removed)
            .executeTakeFirst())
        )
          throw apiError(409, 'repository_in_use', 'An environment reads it.');
        if (removed.length > 0)
          await trx
            .deleteFrom('project_repository')
            .where('project_id', '=', project)
            .where('repository_id', 'in', removed)
            .execute();
        if (added.length > 0)
          await trx
            .insertInto('project_repository')
            .values(added.map((repository_id) => ({ project_id: project, repository_id })))
            .execute();
        await record({
          action: 'code_repositories_changed',
          details: { added, removed },
        });
        return true;
      },
    );
  }

  private command(
    access: Access,
    key: string,
    version: number,
    refused: AuditChange,
    work: CodeWork,
  ): Promise<CodeProject> {
    return codeCommand(this.db, this.audit, this.config, access, key, version, refused, work);
  }

  /* ===== Connecting (organisation Owner or Admin, session only) ===== */

  /** The organisation Owner or Admin who connects (Organisation › GitHub); anyone else 403. */
  connector(access: Access): void {
    const role = highestRole(access.bindings);
    if (role !== 'Owner' && role !== 'Admin') throw forbidden();
  }

  /** A one-use `state`, random, bound to the person and the purpose, good for ten minutes. Kept in Better Auth's `verification` table under its own prefix. */
  async mintState(access: Access, purpose: Purpose): Promise<string> {
    const state = randomBytes(24).toString('base64url');
    const value: StateValue = { userId: access.caller.userId, purpose };
    await this.db
      .insertInto('verification')
      .values({
        identifier: `code-github:${state}`,
        value: JSON.stringify(value),
        expires_at: sql<Date>`now() + make_interval(mins => ${STATE_MINUTES})`,
      })
      .execute();
    return state;
  }

  /** Takes a `state` once, or 404 when it is missing, used, expired, of another purpose or another person (whose try leaves it as it was). A state minted before GitHub moved to the organisation names a project too; it is ignored. */
  async takeState(access: Access, purpose: Purpose, state: unknown): Promise<void> {
    if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(state)) throw connectNotFound();
    const row = await this.db
      .deleteFrom('verification')
      .where('identifier', '=', `code-github:${state}`)
      .where('expires_at', '>', sql<Date>`now()`)
      .where(sql<boolean>`value::jsonb ->> 'userId' = ${access.caller.userId}`)
      .where(sql<boolean>`value::jsonb ->> 'purpose' = ${purpose}`)
      .returning('value')
      .executeTakeFirst();
    if (!row) throw connectNotFound();
  }

  /** The manifest's return: GitHub's conversion becomes the organisation's connection (made again, it replaces the App in place), audited `code_connected`. */
  async connect(access: Access, code: unknown, state: unknown): Promise<void> {
    await this.takeState(access, 'manifest', state);
    this.connector(access);
    if (typeof code !== 'string') throw connectNotFound();
    const app = await convertManifest(this.config.github.apiUrl, code);
    await this.db.transaction().execute(async (trx) => {
      const orgId = await organisationId(trx);
      await saveConnection(trx, this.config, orgId, access.caller.userId, {
        appId: String(app.id),
        slug: app.slug,
        clientId: app.client_id,
        account: app.owner.login,
        accountType: app.owner.type ?? null,
        pem: app.pem,
        webhookSecret: app.webhook_secret,
        clientSecret: app.client_secret,
      });
      await this.audit.record(
        {
          action: 'code_connected',
          details: { appId: String(app.id) },
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'organisation', id: orgId },
        },
        trx,
      );
    });
  }

  /** The organisation's connection with its key opened, for the install route and the setup return; 404 without one. */
  async openConnection(): Promise<OpenConnection> {
    const row = await this.db
      .selectFrom('code_connection')
      .select(['id', 'app_id', 'slug', 'github_url', 'api_url', 'private_key'])
      .where('org_id', '=', await organisationId(this.db))
      .executeTakeFirst();
    if (!row) throw connectNotFound();
    return {
      id: row.id,
      appId: row.app_id,
      slug: row.slug,
      githubUrl: row.github_url,
      apiUrl: row.api_url,
      pem: openSealed(this.config.authSecret, row.private_key, sealedAt('private_key', row.id)),
    };
  }

  /** The setup return after "Install it on GitHub": the installation and its repositories, read from GitHub, audited `code_installation_added`. */
  async setup(access: Access, installationId: unknown, state: unknown): Promise<void> {
    await this.takeState(access, 'install', state);
    this.connector(access);
    if (typeof installationId !== 'string' || !/^[1-9][0-9]{0,17}$/.test(installationId))
      throw connectNotFound();
    const connection = await this.openConnection();
    const repositories = await installedRepositories(
      connection.apiUrl,
      connection.appId,
      connection.pem,
      installationId,
    );
    await this.db.transaction().execute(async (trx) => {
      const account = await trx
        .selectFrom('code_connection')
        .select('account')
        .where('id', '=', connection.id)
        .executeTakeFirstOrThrow();
      await recordInstallation(trx, connection.id, {
        githubId: installationId,
        account: repositories[0]?.owner.login ?? account.account,
        repositories,
      });
      await this.audit.record(
        {
          action: 'code_installation_added',
          details: { installationId },
          outcome: 'success',
          ...byCaller(access.caller),
          target: { type: 'organisation', id: await organisationId(trx) },
        },
        trx,
      );
    });
  }
}

type CodeWork = (trx: Kysely<DB>, projectId: string, record: RecordChange) => Promise<boolean>;

/** A command on a delivery project's code settings or environments (project Admin, versioned like the other settings commands), answering `codeProjectSchema`. An Ideas project is the missing project's 404, before any lock. */
export async function codeCommand(
  db: Kysely<DB>,
  audit: AuditLogService,
  config: Config,
  access: Access,
  key: string,
  version: number,
  refused: AuditChange,
  work: CodeWork,
): Promise<CodeProject> {
  await deliveryProject(db, access, key);
  return configCommandAnswering(
    db,
    audit,
    access,
    key,
    { version, refused },
    (trx, project, _live, record) => work(trx, project.id, record),
    (trx, live, projectId) => codeProjectOf(trx, config, live, projectId),
  );
}

/** Saves the organisation's connection, its key and secrets sealed and bound to its row (the manifest's return and the development seed), in the caller's transaction. */
export async function saveConnection(
  trx: Kysely<DB>,
  config: Config,
  orgId: string,
  userId: string,
  app: {
    appId: string;
    slug: string;
    clientId: string;
    account: string;
    accountType: 'User' | 'Organization' | null;
    pem: string;
    webhookSecret: string;
    clientSecret: string;
  },
): Promise<string> {
  const values = {
    github_url: config.github.url,
    api_url: config.github.apiUrl,
    app_id: app.appId,
    slug: app.slug,
    client_id: app.clientId,
    account: app.account,
    account_type: app.accountType,
    // Sealed below, once the row's id is known: each value is bound to its row (seal.ts), and the app may not choose the id.
    private_key: Buffer.alloc(0),
    webhook_secret: Buffer.alloc(0),
    client_secret: Buffer.alloc(0),
    created_by: userId,
  };
  // Another App replaces the old one: the old App's installations no longer hear anything, so they end, and the person installs the new App.
  await trx
    .updateTable('code_installation')
    .set({ removed_at: sql<Date>`now()` })
    .where('removed_at', 'is', null)
    .where(
      'connection_id',
      'in',
      trx
        .selectFrom('code_connection')
        .select('id')
        .where('org_id', '=', orgId)
        .where('app_id', '!=', app.appId),
    )
    .execute();
  const { id } = await trx
    .insertInto('code_connection')
    .values({ ...values, org_id: orgId })
    .onConflict((oc) =>
      oc
        .column('org_id')
        .doUpdateSet({ ...values, created_at: sql<Date>`now()`, last_heard_at: null }),
    )
    .returning('id')
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('code_connection')
    .set({
      private_key: seal(config.authSecret, app.pem, sealedAt('private_key', id)),
      webhook_secret: seal(config.authSecret, app.webhookSecret, sealedAt('webhook_secret', id)),
      client_secret: seal(config.authSecret, app.clientSecret, sealedAt('client_secret', id)),
    })
    .where('id', '=', id)
    .execute();
  return id;
}

// A delivery project the caller reads; an Ideas project, hidden or missing, is the same 404.
export async function deliveryProject(
  db: Kysely<DB>,
  access: Access,
  key: string,
): Promise<{ id: string; key: string }> {
  const project = await readableProject(db, access, key);
  const { kind } = await db
    .selectFrom('project')
    .select('kind')
    .where('id', '=', project.id)
    .executeTakeFirstOrThrow();
  if (kind !== 'delivery') throw projectNotFound();
  return project;
}

// The live repositories of the live installations of the organisation's connection.
function installedOf(db: Kysely<DB>, orgId: string) {
  return db
    .selectFrom('code_repository as r')
    .innerJoin('code_installation as i', 'i.id', 'r.installation_id')
    .innerJoin('code_connection as c', 'c.id', 'i.connection_id')
    .select(['r.id', 'r.full_name', 'c.github_url'])
    .where('c.org_id', '=', orgId)
    .where('i.removed_at', 'is', null)
    .where('r.removed_at', 'is', null)
    .orderBy('r.full_name')
    .execute();
}

/** The project's code settings as the contract answers them. A project Admin gets every repository of the installation, others the used ones; whether it ticks one GitHub no longer lets wilco read, to everyone. Environments in the order code moves. */
export async function codeProjectOf(
  db: Kysely<DB>,
  config: Config,
  access: Access,
  projectId: string,
): Promise<CodeProject> {
  const project = await db
    .selectFrom('project')
    .select(['key', 'kind', 'visibility', 'config_version', 'code_branch_prefix', 'org_id'])
    .where('id', '=', projectId)
    .executeTakeFirstOrThrow();
  if (project.kind !== 'delivery') throw projectNotFound();
  const admin = allowed(
    access.ability,
    'administer',
    subject('Project', { id: projectId, visibility: project.visibility as Visibility }),
  );
  const used = new Set(
    (
      await db
        .selectFrom('project_repository')
        .select('repository_id')
        .where('project_id', '=', projectId)
        .execute()
    ).map((r) => r.repository_id),
  );
  const live = await installedOf(db, project.org_id);
  const installed = live.filter((r) => admin || used.has(r.id));
  const heard = new Set(live.map((r) => r.id));
  // The other live projects that tick each repository, for the project's Admin only (the one who ticks).
  const usedBy =
    admin && installed.length
      ? await projectsUsing(
          db,
          access,
          installed.map((r) => r.id),
          projectId,
        )
      : new Map<string, (string | null)[]>();
  const repositories = installed.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    url: `${r.github_url}/${r.full_name}`,
    used: used.has(r.id),
    usedBy: usedBy.get(r.id) ?? [],
  }));
  return {
    version: project.config_version,
    connection: await connectionOf(db, config, project.org_id),
    repositories,
    hiddenTicks: [...used].some((id) => !heard.has(id)),
    branchPrefix: project.code_branch_prefix,
    environments: (
      await db
        .selectFrom('code_environment as e')
        .innerJoin('code_repository as r', 'r.id', 'e.repository_id')
        .select([
          'e.id',
          'e.name',
          'e.repository_id',
          'r.full_name',
          'e.branch',
          'e.url',
          'e.head_sha',
          'e.last_arrival_at',
        ])
        .where('e.project_id', '=', projectId)
        .orderBy('e.position')
        .orderBy('e.id')
        .execute()
    ).map((e) => ({
      id: e.id,
      name: e.name,
      repositoryId: e.repository_id,
      repository: e.full_name,
      branch: e.branch,
      url: e.url,
      headSha: e.head_sha,
      lastArrivalAt: iso(e.last_arrival_at),
    })),
  };
}

// The live projects that tick each repository, but `except`: a name the reader may read, else null ("another project"), oldest tick first.
async function projectsUsing(
  db: Kysely<DB>,
  access: Access,
  repositoryIds: readonly string[],
  except: string | null,
): Promise<Map<string, (string | null)[]>> {
  const usedBy = new Map<string, (string | null)[]>();
  if (repositoryIds.length === 0) return usedBy;
  let query = db
    .selectFrom('project_repository as pr')
    .innerJoin('project as p', 'p.id', 'pr.project_id')
    .select((eb) => [
      'pr.repository_id',
      'p.name',
      eb('p.id', 'in', visibleProjectIds(db, access)).as('readable'),
    ])
    .where('p.archived_at', 'is', null)
    .where('pr.repository_id', 'in', repositoryIds);
  if (except !== null) query = query.where('pr.project_id', '!=', except);
  for (const row of await query.orderBy('pr.created_at').orderBy('p.name').execute())
    usedBy.set(row.repository_id, [
      ...(usedBy.get(row.repository_id) ?? []),
      row.readable ? row.name : null,
    ]);
  return usedBy;
}

async function connectionOf(
  db: Kysely<DB>,
  config: Config,
  orgId: string,
): Promise<CodeConnection> {
  const connection = await db
    .selectFrom('code_connection')
    .select(['id', 'slug', 'account', 'account_type', 'github_url', 'created_at', 'last_heard_at'])
    .where('org_id', '=', orgId)
    .executeTakeFirst();
  if (!connection)
    return {
      state: 'none',
      app: null,
      account: null,
      accountType: null,
      since: null,
      lastHeardAt: null,
      manageUrl: null,
    };
  const installations = await db
    .selectFrom('code_installation')
    .select(['github_id', 'account', 'suspended_at'])
    .where('connection_id', '=', connection.id)
    .where('removed_at', 'is', null)
    .orderBy('created_at')
    .execute();
  const installUrl = new URL('/api/v1/code/github/install', config.baseUrl);
  // "Manage on GitHub": the settings of the installation whose account the page names, on the connection's GitHub; the App's page while its owner's kind is not known (a connection made before wilco kept it).
  const shown = installations[0];
  const manageUrl =
    shown === undefined || connection.account_type === null
      ? `${connection.github_url}/apps/${connection.slug}`
      : connection.account_type === 'Organization'
        ? `${connection.github_url}/organizations/${encodeURIComponent(shown.account)}/settings/installations/${shown.github_id}`
        : `${connection.github_url}/settings/installations/${shown.github_id}`;
  return {
    state:
      installations.length === 0
        ? 'created'
        : installations.some((i) => i.suspended_at !== null)
          ? 'suspended'
          : 'installed',
    app: { slug: connection.slug, installUrl: installUrl.href },
    account: installations[0]?.account ?? connection.account,
    // The column's check allows only these two (migration 0032); null for a connection made before wilco kept it.
    accountType: connection.account_type as CodeConnection['accountType'],
    since: connection.created_at.toISOString(),
    lastHeardAt: iso(connection.last_heard_at),
    manageUrl,
  };
}

/** The repositories a project uses now, on a live installation: what every read of its code shows, as [id, full name]. */
export async function usedRepositories(
  db: Kysely<DB>,
  projectId: string,
): Promise<(readonly [string, string])[]> {
  return (
    await db
      .selectFrom('project_repository as pr')
      .innerJoin('code_repository as r', 'r.id', 'pr.repository_id')
      .innerJoin('code_installation as i', 'i.id', 'r.installation_id')
      .select(['r.id', 'r.full_name'])
      .where('pr.project_id', '=', projectId)
      .where('r.removed_at', 'is', null)
      .where('i.removed_at', 'is', null)
      .execute()
  ).map((r) => [r.id, r.full_name] as const);
}

/* ===== The issue's code ===== */

type CommitRow = {
  id: string;
  repository_id: string;
  sha: string;
  first_line: string;
  author_login: string | null;
  author_name: string;
  authored_at: Date;
  url: string;
  // When it reached the branch it is listed under, and whether that push was its first anywhere (null: heard before the mark).
  pushed_at: Date;
  first_push: boolean | null;
};

/** A project's main branches per repository, as patterns: the repository's default branch and the branches its environments read. A commit first pushed to one of them is a direct commit. */
async function mainBranches(
  db: Kysely<DB>,
  projectId: string,
  repositories: readonly string[],
): Promise<Map<string, string[]>> {
  const rows = await db
    .selectFrom('code_repository')
    .select(['id as repository_id', 'default_branch as branch'])
    .where('id', 'in', repositories)
    .where('default_branch', 'is not', null)
    .unionAll(
      db
        .selectFrom('code_environment')
        .select(['repository_id', 'branch'])
        .where('project_id', '=', projectId),
    )
    .execute();
  const mains = new Map<string, string[]>();
  for (const { repository_id, branch } of rows)
    if (branch !== null) mains.set(repository_id, [...(mains.get(repository_id) ?? []), branch]);
  return mains;
}

/** An issue's code (`codeIssueSchema`), from the repositories its project uses now: its pull requests, the branches that name it with their commits, the branches that do not with the commits on them that name it, and the commits that name it pushed straight to a main branch ("Direct commits"), each commit once, the newest 500, the counts equal to the rows. */
export async function issueCode(db: Kysely<DB>, issueId: string): Promise<CodeIssue> {
  const issue = await db
    .selectFrom('issue as i')
    .innerJoin('project as p', 'p.id', 'i.project_id')
    .select([
      'i.title',
      'i.number',
      'p.id as project_id',
      'p.key',
      'p.kind',
      'p.code_branch_prefix',
    ])
    .where('i.id', '=', issueId)
    .executeTakeFirstOrThrow();
  if (issue.kind !== 'delivery') throw issueNotFound();
  const answer: CodeIssue = {
    connected: false,
    branchName: branchName(issue.code_branch_prefix, `${issue.key}-${issue.number}`, issue.title),
    counts: { pullRequests: 0, commits: 0 },
    pullRequests: [],
    branches: [],
    direct: [],
  };
  const used = await usedRepositories(db, issue.project_id);
  if (used.length === 0) return answer;
  const repositoryName = new Map(used);
  const repositories = [...repositoryName.keys()];
  answer.connected = true;

  const links = db.selectFrom('code_issue_link').where('issue_id', '=', issueId);
  const pullRequests = await db
    .selectFrom('code_pull_request as p')
    .selectAll('p')
    .where('p.id', 'in', links.select('pull_request_id').where('pull_request_id', 'is not', null))
    .where('p.repository_id', 'in', repositories)
    .orderBy('p.opened_at', 'desc')
    .orderBy('p.number', 'desc')
    .execute();
  const branchRows = () =>
    db
      .selectFrom('code_branch as b')
      .select(['b.id', 'b.repository_id', 'b.name', 'b.deleted_at'])
      .select((eb) =>
        eb
          .selectFrom('code_pull_request as p')
          .select(
            sql<string>`json_build_object('number', p.number, 'state', p.state, 'draft', p.draft, 'merged', p.merged_at is not null, 'base', p.base_branch)::text`.as(
              'pr',
            ),
          )
          .whereRef('p.repository_id', '=', 'b.repository_id')
          .whereRef('p.head_branch', '=', 'b.name')
          .orderBy('p.opened_at', 'desc')
          .limit(1)
          .as('pull_request'),
      );
  const branches = await branchRows()
    .where('b.id', 'in', links.select('branch_id').where('branch_id', 'is not', null))
    .where('b.repository_id', 'in', repositories)
    .execute();
  const branchCommits =
    branches.length === 0
      ? []
      : await db
          .selectFrom('code_branch_commit as bc')
          .innerJoin('code_commit as c', 'c.id', 'bc.commit_id')
          .select([
            'bc.branch_id',
            'c.id',
            'c.repository_id',
            'c.sha',
            'c.first_line',
            'c.author_login',
            'c.author_name',
            'c.authored_at',
            'c.url',
            sql<Date>`coalesce(bc.pushed_at, bc.first_seen_at)`.as('pushed_at'),
            'bc.first_push',
          ])
          .where(
            'bc.branch_id',
            'in',
            branches.map((b) => b.id),
          )
          .orderBy('c.authored_at', 'desc')
          .orderBy('c.sha')
          .execute();
  // Commits that name the issue, each with the branch it was first seen on; never one GitHub made from a pull request (its merge commit SHA, in the same repository, matched here so a push heard first is covered).
  const named = await db
    .selectFrom('code_commit as c')
    .innerJoinLateral(
      (eb) =>
        eb
          .selectFrom('code_branch_commit as bc')
          .innerJoin('code_branch as b', 'b.id', 'bc.branch_id')
          .select([
            'b.id as branch_id',
            'b.name as branch',
            sql<Date>`coalesce(bc.pushed_at, bc.first_seen_at)`.as('pushed_at'),
            'bc.first_push',
          ])
          .whereRef('bc.commit_id', '=', 'c.id')
          .orderBy('bc.first_seen_at')
          .orderBy('b.name')
          .limit(1)
          .as('seen'),
      (join) => join.onTrue(),
    )
    .select([
      'c.id',
      'c.repository_id',
      'c.sha',
      'c.first_line',
      'c.author_login',
      'c.author_name',
      'c.authored_at',
      'c.url',
      'seen.branch_id',
      'seen.branch',
      'seen.pushed_at',
      'seen.first_push',
    ])
    .where('c.id', 'in', links.select('commit_id').where('commit_id', 'is not', null))
    .where('c.repository_id', 'in', repositories)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('code_pull_request as p')
            .select('p.id')
            .whereRef('p.repository_id', '=', 'c.repository_id')
            .whereRef('p.merge_commit_sha', '=', 'c.sha'),
        ),
      ),
    )
    .orderBy('c.authored_at', 'desc')
    .orderBy('c.sha')
    .execute();

  // Each commit once: under its first branch, else as a direct commit, unless it copies a branch commit of the issue (same author, first line and author time: a rebase merge). The newest 500 of them.
  const copyOf = (c: CommitRow) =>
    `${c.repository_id}|${c.author_login ?? c.author_name}|${c.first_line}|${c.authored_at.toISOString()}`;
  const placed = new Map<string, string>(); // commit → the branch it is listed under
  const copies = new Set<string>();
  type Fold = { branch: (typeof branches)[number]; commits: CommitRow[] };
  const newestFirst = (x: Fold, y: Fold) =>
    (y.commits[0]?.authored_at.getTime() ?? 0) - (x.commits[0]?.authored_at.getTime() ?? 0) ||
    x.branch.name.localeCompare(y.branch.name);
  const order: Fold[] = branches
    .map((b) => ({ branch: b, commits: branchCommits.filter((c) => c.branch_id === b.id) }))
    .sort(newestFirst);
  const kept: { row: CommitRow; at: number }[] = [];
  for (const { branch, commits } of order)
    for (const c of commits)
      if (!placed.has(c.id)) {
        placed.set(c.id, branch.id);
        copies.add(copyOf(c));
        kept.push({ row: c, at: c.authored_at.getTime() });
      }
  // The rest are direct commits when pushed straight to a main branch (the repository's default branch, or a branch one of the project's environments reads); on any other branch they go under that branch, which lists only the commits that name this issue.
  const rest = named.filter((c) => !placed.has(c.id) && !copies.has(copyOf(c)));
  const mains = await mainBranches(db, issue.project_id, repositories);
  const isMain = (c: (typeof named)[number]) =>
    (mains.get(c.repository_id) ?? []).some((pattern) => branchMatches(pattern, c.branch));
  const loose = rest.filter((c) => !isMain(c));
  // A rebase merge's copy of a loose commit on a main branch is that commit again.
  for (const c of loose) copies.add(copyOf(c));
  const direct = rest.filter((c) => isMain(c) && !copies.has(copyOf(c)));
  if (loose.length > 0) {
    const looseBranches = await branchRows()
      .where(
        'b.id',
        'in',
        loose.map((c) => c.branch_id),
      )
      .execute();
    for (const branch of looseBranches) {
      const commits = loose.filter((c) => c.branch_id === branch.id);
      for (const c of commits) placed.set(c.id, branch.id);
      order.push({ branch, commits });
    }
    order.sort(newestFirst);
  }
  for (const c of [...direct, ...loose]) kept.push({ row: c, at: c.authored_at.getTime() });
  const newest = new Set(
    kept
      .sort((a, b) => b.at - a.at || a.row.sha.localeCompare(b.row.sha))
      .slice(0, ISSUE_COMMITS)
      .map((k) => k.row.id),
  );

  // Whether the issue's work on a branch came after the branch's last merge into its pull request's base (`pushedSinceMerge`): a merge takes what reached the branch before it, as the epic's branch counts "in main" (`mergeThatTook`). A commit pushed elsewhere first (a merge brought it) or a merge of the base back into the branch is not the issue's new work.
  const merges =
    order.length === 0
      ? []
      : await db
          .selectFrom('code_pull_request')
          .select(['repository_id', 'head_branch', 'base_branch', 'number', 'merged_at'])
          .where('merged_at', 'is not', null)
          .where('repository_id', 'in', repositories)
          .where('head_branch', 'in', [...new Set(order.map(({ branch }) => branch.name))])
          .execute();
  const sinceMerge = ({ branch, commits }: Fold, base: string): boolean => {
    const pushed = commits
      .filter((c) => c.first_push !== false && !isMainMerge(c.first_line, base))
      .reduce<Date | null>((at, c) => (at === null || c.pushed_at > at ? c.pushed_at : at), null);
    const took = merges
      .filter(
        (m) =>
          m.repository_id === branch.repository_id &&
          m.head_branch === branch.name &&
          m.base_branch === base,
      )
      .map((m) => ({ number: m.number, mergedAt: m.merged_at! }));
    return pushed !== null && mergeThatTook(took, pushed) === null;
  };

  const names = await actorNames(
    db,
    repositories,
    pullRequests.flatMap((p) => [
      p.author_login,
      p.merged_by_login,
      ...(p.requested_reviewers as string[]),
    ]),
  );
  const actor = (login: string): CodeActor => ({ login, name: names.get(login) ?? login });
  const commit = (c: CommitRow): CodeCommit => ({
    sha: c.sha,
    firstLine: c.first_line,
    author: { login: c.author_login, name: c.author_name },
    at: c.authored_at.toISOString(),
    url: c.url,
  });

  answer.pullRequests = pullRequests.map((p): CodePullRequest => ({
    repository: repositoryName.get(p.repository_id)!,
    number: p.number,
    title: p.title,
    state: prState(p),
    headBranch: p.head_branch,
    baseBranch: p.base_branch,
    url: p.url,
    author: actor(p.author_login),
    openedAt: p.opened_at.toISOString(),
    mergedAt: iso(p.merged_at),
    mergedBy: p.merged_at !== null && p.merged_by_login !== null ? actor(p.merged_by_login) : null,
    closedAt: iso(p.closed_at),
    waitingFor:
      p.state === 'open' ? (p.requested_reviewers as string[]).map((login) => actor(login)) : [],
  }));
  answer.branches = order.map((fold): CodeBranch => {
    const { branch, commits } = fold;
    const shown = commits.filter((c) => newest.has(c.id) && placed.get(c.id) === branch.id);
    const pr =
      branch.pull_request === null
        ? null
        : (JSON.parse(branch.pull_request) as {
            number: number;
            state: string;
            draft: boolean;
            merged: boolean;
            base: string;
          });
    return {
      repository: repositoryName.get(branch.repository_id)!,
      name: branch.name,
      deleted: branch.deleted_at !== null,
      pullRequest:
        pr === null
          ? null
          : {
              number: pr.number,
              state: prState({
                state: pr.state,
                draft: pr.draft,
                merged_at: pr.merged ? new Date(0) : null,
              }),
              base: pr.base,
            },
      pushedSinceMerge: pr !== null && pr.merged && sinceMerge(fold, pr.base),
      lastCommitAt: iso(commits[0]?.authored_at ?? null),
      commits: shown.map(commit),
    };
  });
  const groups = new Map<string, CodeDirectCommits>();
  for (const c of direct) {
    if (!newest.has(c.id)) continue;
    const repository = repositoryName.get(c.repository_id)!;
    const group = `${repository}\u0000${c.branch}`;
    if (!groups.has(group)) groups.set(group, { repository, branch: c.branch, commits: [] });
    groups.get(group)!.commits.push(commit(c));
  }
  answer.direct = [...groups.values()];
  answer.counts = {
    pullRequests: answer.pullRequests.length,
    commits:
      answer.branches.reduce((n, b) => n + b.commits.length, 0) +
      answer.direct.reduce((n, d) => n + d.commits.length, 0),
  };
  return answer;
}

// GitHub people by login (design, "Privacy"): the newest stored commit author name with that login in the project's repositories, otherwise the login itself. Never a wilco person.
export async function actorNames(
  db: Kysely<DB>,
  repositories: readonly string[],
  logins: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(logins.filter((l): l is string => l !== null))];
  if (wanted.length === 0) return new Map();
  const { rows } = await sql<{ author_login: string; author_name: string }>`
    select distinct on (author_login) author_login, author_name from code_commit
    where author_login = any(${wanted}::text[]) and repository_id = any(${repositories}::uuid[])
    order by author_login, authored_at desc`.execute(db);
  return new Map(rows.map((r) => [r.author_login, r.author_name]));
}
