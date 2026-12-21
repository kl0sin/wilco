import { subject } from '@casl/ability';
import { PROJECT_KEY, type ProjectSettings, type Visibility } from '@wilco/contracts';
import type { Kysely, Transaction } from 'kysely';
import { allowed, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { lockVisibleProject, projectNotFound } from '../access/visible-projects.js';
import {
  type AuditChange,
  type AuditLogService,
  byCaller,
  Denied,
} from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { fieldNotFound } from '../fields/custom-values.js';
import { apiError } from '../http/api-error.js';
import { settingsOf } from './project-detail.js';

export type ConfigProject = {
  id: string;
  key: string;
  visibility: Visibility;
  archivedAt: Date | null;
  importingSince: Date | null;
  configVersion: number;
  /** The delivery project a project's own Ideas follows; null for every other project. */
  parentId: string | null;
};
// Writes one success entry of the command in its transaction, by the caller, with the project as target.
export type RecordChange = (change: AuditChange) => Promise<void>;
// Answers whether it changed anything: a command that changed nothing bumps nothing (decision 3). `live` is the caller's access rebuilt from their bindings as they are now.
export type ConfigWork = (
  trx: Transaction<DB>,
  project: ConfigProject,
  live: Access,
  record: RecordChange,
) => Promise<boolean>;

// The refusals of settings commands (decision 30), defined once: issue commands answer `archived` with this body too.
export const settingsError = {
  archived: () => apiError(409, 'project_archived', 'This project is archived.'),
  // A trial import is running (milestone 4): its issues are mapped onto the statuses and types as they are, and it writes into the project until it ends.
  importing: () =>
    apiError(
      409,
      'project_importing',
      'This project is being imported and keeps its statuses, issue types and archive state until the import ends.',
    ),
  notArchived: () => apiError(409, 'project_not_archived', 'This project is not archived.'),
  // A project's own Ideas keeps its parent's people, visibility and name (Ideas per project design, "The access rule"): asked only after the read check, so it never names a project to an outsider.
  followsProject: (parent: string) =>
    apiError(
      409,
      'ideas_follow_project',
      `These ideas follow ${parent}'s people: change them on ${parent}.`,
    ),
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'This configuration has changed since you loaded it.', {
      version,
    }),
  lastInCategory: () =>
    apiError(
      409,
      'last_status_in_category',
      'A project keeps at least one status in each category.',
    ),
  lastStandardType: () =>
    apiError(409, 'last_standard_type', 'A project keeps at least one standard issue type.'),
  statusInUse: () => apiError(409, 'status_in_use', 'Issues use this status.'),
  typeInUse: () => apiError(409, 'type_in_use', 'Issues use this issue type.'),
  tooMany: (what: 'statuses' | 'issue types') =>
    apiError(409, 'too_many', `A project has at most 100 ${what}.`),
  // The sprints switch is not turned off under a running sprint (sprints switch design, goal 5).
  sprintRunning: (name: string) => apiError(409, 'sprint_running', `End ${name} first.`),
  statusNotFound: () => apiError(404, 'status_not_found', 'Status not found'),
  typeNotFound: () => apiError(404, 'type_not_found', 'Issue type not found'),
  fieldNotFound,
};

// Runs one settings command (decision 4), as ProjectMembersService.command runs a member command: the organisation row for share (a role change in flight commits first), the project row FOR UPDATE by an explicit select (it conflicts with the FOR KEY SHARE every issue command takes first, so no issue command runs between this command's reads and its commit; an UPDATE alone would take only FOR NO KEY UPDATE, which does not), the caller's bindings as they are now and an ability built from them; a caller who cannot read the project gets 404, one who reads it without administer a 403 whose entry `refusals` records after the rollback; an archived project 409 unless the command is unarchive (`archived: 'only'`); a stale version 409 with the current one. Then the work, the bump, and the settings read in this transaction.
export function configCommand(
  db: Kysely<DB>,
  audit: AuditLogService,
  access: Access,
  key: string,
  options: ConfigOptions,
  work: ConfigWork,
): Promise<ProjectSettings> {
  return configCommandAnswering(db, audit, access, key, options, work, settingsOf);
}

// `version` null: the command keeps its own version (Customer Service's settings), or none.
type ConfigOptions = {
  version: number | null;
  refused: AuditChange;
  archived?: 'refuse' | 'only';
};

// The same command answering something else than the project's settings, read in its transaction with the caller's access as it is now (the code settings answer `codeProjectSchema`).
export function configCommandAnswering<T>(
  db: Kysely<DB>,
  audit: AuditLogService,
  access: Access,
  key: string,
  options: ConfigOptions,
  work: ConfigWork,
  answer: (trx: Kysely<DB>, live: Access, projectId: string) => Promise<T>,
): Promise<T> {
  if (!PROJECT_KEY.test(key)) return Promise.reject(projectNotFound());
  return audit.refusals(() =>
    db.transaction().execute(async (trx) => {
      await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
      const row = await lockVisibleProject(trx, access, key, 'update');
      if (!row) throw projectNotFound();
      const project: ConfigProject = {
        id: row.id,
        key: row.key,
        visibility: row.visibility,
        archivedAt: row.archived_at,
        importingSince: row.importing_since,
        configVersion: row.config_version,
        parentId: row.parent_id,
      };
      const live = await liveBindings(trx, access.caller.userId, project.id);
      const ability = defineAbilityFor(access.caller, live);
      const now: Access = { caller: access.caller, bindings: live, ability };
      const tagged = () => subject('Project', { id: project.id, visibility: project.visibility });
      if (!allowed(ability, 'read', tagged())) throw projectNotFound();
      if (!allowed(ability, 'administer', tagged()))
        throw new Denied({
          ...options.refused,
          outcome: 'denied',
          ...byCaller(access.caller),
          target: { type: 'project', id: project.id },
        });
      const archived = project.archivedAt !== null;
      if ((options.archived ?? 'refuse') === 'refuse' && archived) throw settingsError.archived();
      if (options.archived === 'only' && !archived) throw settingsError.notArchived();
      if (options.version !== null && options.version !== project.configVersion)
        throw settingsError.versionConflict(project.configVersion);
      const record: RecordChange = (change) =>
        audit.record(
          {
            ...change,
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: project.id },
          },
          trx,
        );
      if (await work(trx, project, now, record))
        await trx
          .updateTable('project')
          .set((eb) => ({ config_version: eb('config_version', '+', 1) }))
          .where('id', '=', project.id)
          .execute();
      return answer(trx, now, project.id);
    }),
  );
}
