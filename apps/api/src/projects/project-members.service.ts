import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import {
  PROJECT_KEY,
  type ProjectMember,
  type ProjectRole,
  projectRoleSchema,
  type Visibility,
} from '@wilco/contracts';
import type { ExpressionBuilder, Kysely, Transaction } from 'kysely';
import {
  administersAll,
  allowed,
  defineAbilityFor,
  type CallerBinding,
} from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import {
  lockVisibleProject,
  projectNotFound,
  readableProject,
} from '../access/visible-projects.js';
import { type AuditChange, AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { settingsError } from './config-command.js';
import { TokenService } from '../tokens/token.service.js';

type LockedProject = { id: string; key: string; visibility: Visibility; kind: string };

// The explicit project bindings and their rows, with only the columns the contract lists.
const members = (db: Kysely<DB>, projectId: string) =>
  db
    .selectFrom('role_binding as b')
    .innerJoin('user', 'user.id', 'b.principal_id')
    .select(['user.id', 'user.name', 'user.image', 'user.email', 'user.disabled_at', 'b.role'])
    .where('b.principal_type', '=', 'user')
    .where('b.scope_type', '=', 'project')
    .where('b.scope_id', '=', projectId)
    .where('user.kind', '=', 'internal');
// The person's explicit binding in the project, for the one select, update and delete of it.
const bindingOf =
  (userId: string, projectId: string) => (eb: ExpressionBuilder<DB, 'role_binding'>) =>
    eb.and([
      eb('principal_type', '=', 'user'),
      eb('principal_id', '=', userId),
      eb('scope_type', '=', 'project'),
      eb('scope_id', '=', projectId),
    ]);
type MemberRow = Awaited<ReturnType<ReturnType<typeof members>['executeTakeFirstOrThrow']>>;

// `withEmail` only for an organisation Owner or Admin (decision 35).
const toMember = (row: MemberRow, withEmail: boolean): ProjectMember => ({
  person: { id: row.id, name: row.name, image: httpsImage(row.image) },
  ...(withEmail ? { email: row.email } : {}),
  role: projectRoleSchema.parse(row.role),
  disabledAt: row.disabled_at?.toISOString() ?? null,
});

// A project's explicit role bindings (decision 40): who has one, add or change one, remove one. Session only (tokens never administer). Hidden or missing projects are 404 and never recorded; a reader without `administer` is 403 and recorded (decision 23).
@Injectable()
export class ProjectMembersService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
    private readonly tokens: TokenService,
  ) {}

  // By name. ponytail: unpaged; a project has tens of explicit members, not thousands.
  async list(access: Access, key: string): Promise<ProjectMember[]> {
    const project = await readableProject(this.db, access, key);
    // A project's own Ideas holds no members: its project's are its people.
    const rows = await members(this.db, project.parentId ?? project.id)
      .orderBy('user.name')
      .orderBy('user.id')
      .execute();
    return rows.map((row) => toMember(row, administersAll(access.bindings)));
  }

  // Adds the person with the role, or changes their role; the same role again writes nothing. The person must be internal, active and hold an organisation role (422 `userId: unknown` otherwise, the same for an id that does not exist).
  put(access: Access, key: string, userId: string, role: ProjectRole): Promise<ProjectMember> {
    // What the entry says, refused or done.
    const change = (from: ProjectRole | null, project: LockedProject): AuditChange =>
      from === null
        ? { action: 'project_member_added', details: { projectId: project.id, role } }
        : {
            action: 'project_member_role_changed',
            details: { projectId: project.id, from, to: role },
          };
    // On the Ideas board, anyone on it adds a Member (or keeps one); every other role stays an Admin's.
    const memberOnly = (from: ProjectRole | null) =>
      role === 'Member' && (from === null || from === 'Member');
    return this.command(
      access,
      key,
      userId,
      change,
      memberOnly,
      async (trx, project, from, live) => {
        const person = await trx
          .selectFrom('user')
          .innerJoin('role_binding as org', (join) =>
            join
              .onRef('org.principal_id', '=', 'user.id')
              .on('org.principal_type', '=', 'user')
              .on('org.scope_type', '=', 'organisation'),
          )
          .select('user.id')
          .where('user.id', '=', userId)
          .where('user.kind', '=', 'internal')
          .where('user.disabled_at', 'is', null)
          .executeTakeFirst();
        if (!person) throw validationFailed({ userId: 'unknown' });
        if (from !== role) {
          if (from === null)
            await trx
              .insertInto('role_binding')
              .values({
                org_id: await organisationId(trx),
                principal_type: 'user',
                principal_id: userId,
                scope_type: 'project',
                scope_id: project.id,
                role,
                created_by: access.caller.userId,
              })
              .execute();
          else
            await trx
              .updateTable('role_binding')
              .set({ role })
              .where(bindingOf(userId, project.id))
              .execute();
          await this.audit.record(
            {
              ...change(from, project),
              outcome: 'success',
              ...byCaller(access.caller),
              target: { type: 'user', id: userId },
            },
            trx,
          );
        }
        const row = await members(trx, project.id)
          .where('user.id', '=', userId)
          .executeTakeFirstOrThrow();
        // By the caller's bindings as they are now: one demoted while this waited no longer sees emails.
        return toMember(row, administersAll(live));
      },
    );
  }

  // Removes the person's binding; nothing to remove is still 204 and records nothing. When that ends their read access (an organisation Member, a private project), their live tokens limited to this project are revoked in the same transaction (decision 32).
  remove(access: Access, key: string, userId: string): Promise<void> {
    return this.command(
      access,
      key,
      userId,
      (from, project) => ({
        action: 'project_member_removed',
        details: { projectId: project.id, role: from },
      }),
      // On the Ideas board, anyone on it removes a Member binding (nothing to remove is harmless); any other role stays an Admin's.
      (from) => from === null || from === 'Member',
      async (trx, project, from) => {
        if (from === null) return;
        // The person's user row first, for share, disabled or not: a token create of theirs in flight holds it for no key update, so it commits before the revocation below reads their tokens and its token is revoked too; a create that starts later reads the binding gone and is refused.
        await trx
          .selectFrom('user')
          .select('id')
          .where('id', '=', userId)
          .forShare()
          .executeTakeFirst();
        const org = await trx
          .selectFrom('role_binding')
          .select('role')
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', userId)
          .where('scope_type', '=', 'organisation')
          .executeTakeFirst();
        // The read rule by hand, a twin of the CASL rules (ability.ts), visibleProjectIds and readersOf: change them together.
        const endsAccess =
          project.visibility === 'private' && org?.role !== 'Owner' && org?.role !== 'Admin';
        // Tokens before the binding: the lock order of Global Constraints (user, token, binding), the order stillActive reads them in, so a write of this person in flight never deadlocks with this removal.
        const tokensRevoked = endsAccess
          ? await this.tokens.revokeLimitedTo(trx, userId, project.id)
          : 0;
        await trx.deleteFrom('role_binding').where(bindingOf(userId, project.id)).execute();
        await this.audit.record(
          {
            action: 'project_member_removed',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'user', id: userId },
            details: { projectId: project.id, role: from, tokensRevoked },
          },
          trx,
        );
      },
    );
  }

  // Runs one member command as `MembershipService.change` runs a role change (decision 22), allowed by `administer`, or on the Ideas board by `plan` when `memberOnly` says the change touches a Member binding alone: after the organisation row `for share` (so it never reads an organisation role a change in flight is replacing), it locks the project row, so two commands on one project run one after the other; reads the caller's bindings in this project as they are now, `for share`, and builds the ability from them, never the guard's, so an Admin removed while waiting is refused (`work` gets them too); then the target's current role. A caller who can no longer read the project gets 404; one who reads it without `administer` a 403 whose entry `refusals` writes after the rollback.
  private command<T>(
    access: Access,
    key: string,
    userId: string,
    refused: (from: ProjectRole | null, project: LockedProject) => AuditChange,
    memberOnly: (from: ProjectRole | null) => boolean,
    work: (
      trx: Transaction<DB>,
      project: LockedProject,
      from: ProjectRole | null,
      live: CallerBinding[],
    ) => Promise<T>,
  ): Promise<T> {
    if (!PROJECT_KEY.test(key)) return Promise.reject(projectNotFound());
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        // The organisation row first, `for share`: a role change or a disable in flight (they hold it `for no key update`) commits before this command reads anyone's organisation role, and two member commands do not wait on each other here.
        await trx.selectFrom('organisation').select('id').forShare().executeTakeFirstOrThrow();
        const row = await lockVisibleProject(trx, access, key, 'no key update');
        if (!row) throw projectNotFound();
        const project: LockedProject = {
          id: row.id,
          key: row.key,
          visibility: row.visibility,
          kind: row.kind,
        };
        const live = await liveBindings(trx, access.caller.userId, project.id);
        const ability = defineAbilityFor(access.caller, live);
        const tagged = () => subject('Project', { id: project.id, visibility: project.visibility });
        if (!allowed(ability, 'read', tagged())) throw projectNotFound();
        // After the read check, so it names the project to its readers only.
        if (row.parent_id !== null)
          throw settingsError.followsProject(
            (
              await trx
                .selectFrom('project')
                .select('name')
                .where('id', '=', row.parent_id)
                .executeTakeFirstOrThrow()
            ).name,
          );
        const current = await trx
          .selectFrom('role_binding')
          .select('role')
          .where(bindingOf(userId, project.id))
          .executeTakeFirst();
        const from = current ? projectRoleSchema.parse(current.role) : null;
        // The Ideas board's members rule (Ideas design, "Permissions and visibility"): `plan` there, which only people on the board hold, adds and removes a Member binding.
        const boardMember =
          project.kind === 'ideas' && memberOnly(from) && allowed(ability, 'plan', tagged());
        if (!boardMember && !allowed(ability, 'administer', tagged()))
          throw new Denied({
            ...refused(from, project),
            outcome: 'denied',
            ...byCaller(access.caller),
            target: { type: 'user', id: userId },
          });
        return work(trx, project, from, live);
      }),
    );
  }
}
