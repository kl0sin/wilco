import { Inject, Injectable } from '@nestjs/common';
import type {
  CodeEnvironmentCreate,
  CodeEnvironmentPatch,
  CodeProject,
  Reorder,
  Versioned,
} from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type { Access } from '../access/access.js';
import { AuditLogService } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { codeCommand } from './code.service.js';

// Kept in its own file, so the rules read it without the settings services (no import cycle).
export { branchMatches } from './branch-match.js';

const environmentNotFound = () => apiError(404, 'environment_not_found', 'Environment not found');

type Fields = 'name' | 'repositoryId' | 'branch' | 'url';

// A project's environments (design, "Settings › Code and environments", calls 7 to 9): added last, changed, reordered and removed by a project Admin, versioned and audited like the other settings commands; each answers `codeProjectSchema`. An environment reads one repository the project uses; a release keeps the two it points at.
@Injectable()
export class EnvironmentsService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
  ) {}

  add(access: Access, key: string, body: CodeEnvironmentCreate): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'environment_added', details: {} },
      async (trx, project, record) => {
        await checked(trx, project, null, body);
        const { id } = await trx
          .insertInto('code_environment')
          .values({
            project_id: project,
            name: body.name,
            position: sql<number>`(select coalesce(max(position), -1) + 1 from code_environment where project_id = ${project})`,
            repository_id: body.repositoryId,
            branch: body.branch,
            url: body.url ?? null,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await record({ action: 'environment_added', details: { environmentId: id } });
        return true;
      },
    );
  }

  change(
    access: Access,
    key: string,
    environmentId: string,
    body: CodeEnvironmentPatch,
  ): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'environment_changed', details: {} },
      async (trx, project, record) => {
        const was = await environmentOf(trx, project, environmentId);
        await checked(trx, project, was.id, body);
        const now = {
          name: body.name ?? was.name,
          repositoryId: body.repositoryId ?? was.repository_id,
          branch: body.branch ?? was.branch,
          url: body.url === undefined ? was.url : body.url,
        };
        const before = {
          name: was.name,
          repositoryId: was.repository_id,
          branch: was.branch,
          url: was.url,
        };
        const fields = (Object.keys(now) as Fields[]).filter((f) => now[f] !== before[f]);
        if (fields.length === 0) return false;
        // Renaming, a branch change and a new repository act from the next push and the next cut (design, call 7); what has arrived stays.
        await trx
          .updateTable('code_environment')
          .set({
            name: now.name,
            repository_id: now.repositoryId,
            branch: now.branch,
            url: now.url,
          })
          .where('id', '=', was.id)
          .execute();
        await record({ action: 'environment_changed', details: { environmentId: was.id, fields } });
        return true;
      },
    );
  }

  remove(
    access: Access,
    key: string,
    environmentId: string,
    body: Versioned,
  ): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'environment_removed', details: {} },
      async (trx, project, record) => {
        const { id } = await environmentOf(trx, project, environmentId);
        const used = await trx
          .selectFrom('code_release')
          .select('id')
          .where((eb) => eb.or([eb('cut_from_id', '=', id), eb('ships_to_id', '=', id)]))
          .executeTakeFirst();
        if (used) throw apiError(409, 'environment_in_use', 'A release uses it.');
        // The rules that hear it switch off first (code rules design, decision 8): its delete then empties their environment.
        await trx
          .updateTable('code_rule')
          .set({ enabled: false, off_reason: 'environment_removed', updated_at: sql<Date>`now()` })
          .where('environment_id', '=', id)
          .execute();
        await trx.deleteFrom('issue_environment').where('environment_id', '=', id).execute();
        await trx.deleteFrom('code_environment').where('id', '=', id).execute();
        await record({ action: 'environment_removed', details: { environmentId: id } });
        return true;
      },
    );
  }

  reorder(access: Access, key: string, body: Reorder): Promise<CodeProject> {
    return this.command(
      access,
      key,
      body.version,
      { action: 'environments_reordered', details: {} },
      async (trx, project, record) => {
        const rows = await trx
          .selectFrom('code_environment')
          .select('id')
          .where('project_id', '=', project)
          .orderBy('position')
          .orderBy('id')
          .execute();
        const same =
          new Set(body.ids).size === body.ids.length &&
          body.ids.length === rows.length &&
          rows.every((row) => body.ids.includes(row.id));
        if (!same) throw validationFailed({ ids: 'invalid_value' });
        if (rows.every((row, index) => row.id === body.ids[index])) return false;
        await sql`update code_environment e set position = o.position - 1 from unnest(${[...body.ids]}::uuid[]) with ordinality as o(id, position) where e.id = o.id and e.project_id = ${project}`.execute(
          trx,
        );
        await record({ action: 'environments_reordered', details: {} });
        return true;
      },
    );
  }

  private command(
    access: Access,
    key: string,
    version: number,
    refused: Parameters<typeof codeCommand>[6],
    work: Parameters<typeof codeCommand>[7],
  ): Promise<CodeProject> {
    return codeCommand(this.db, this.audit, this.config, access, key, version, refused, work);
  }
}

async function environmentOf(trx: Kysely<DB>, projectId: string, id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw environmentNotFound();
  const row = await trx
    .selectFrom('code_environment')
    .select(['id', 'name', 'repository_id', 'branch', 'url'])
    .where('project_id', '=', projectId)
    .where('id', '=', id.toLowerCase())
    .executeTakeFirst();
  if (!row) throw environmentNotFound();
  return row;
}

// The field refusals (contract): a repository the project does not use, a name it has (in any case).
async function checked(
  trx: Kysely<DB>,
  projectId: string,
  self: string | null,
  body: { name?: string | undefined; repositoryId?: string | undefined },
): Promise<void> {
  const fields: Record<string, string> = {};
  if (body.repositoryId !== undefined) {
    const used = await trx
      .selectFrom('project_repository')
      .select('repository_id')
      .where('project_id', '=', projectId)
      .where('repository_id', '=', body.repositoryId)
      .executeTakeFirst();
    if (!used) fields.repositoryId = 'not_used';
  }
  if (body.name !== undefined) {
    let taken = trx
      .selectFrom('code_environment')
      .select('id')
      .where('project_id', '=', projectId)
      .where(sql<boolean>`lower(name) = lower(${body.name})`);
    if (self !== null) taken = taken.where('id', '!=', self);
    if (await taken.executeTakeFirst()) fields.name = 'taken';
  }
  if (Object.keys(fields).length > 0) throw validationFailed(fields);
}
