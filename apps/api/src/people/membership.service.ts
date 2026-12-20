import { subject } from '@casl/ability';
import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { APIError } from 'better-auth/api';
import {
  organisationRoleSchema,
  type OrganisationRole,
  type PersonAssistant,
  type PersonProject,
  projectRoleSchema,
  type UserListItem,
} from '@wilco/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';
import { administersAll, allowed, type AppAbility, type CallerBinding } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { bindingsWithIdeas } from '../access/still-active.js';
import {
  drifted,
  projectIdIs,
  readableProject,
  readersOf,
  visibleProjectIds,
} from '../access/visible-projects.js';
import type { Caller, RequestOrigin } from '../access/caller.js';
import { AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { addressKey, isOwnerEmail } from '../auth/domain-rule.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { containsPattern } from '../db/like.js';
import { forbidden } from '../http/api-error.js';
import { assistantsOf } from './assistants.js';
import { InvitationsService } from './invitations.service.js';
import { lockedAbility, lockOrganisation } from './organisation-lock.js';
import { httpsImage } from './https-image.js';

// Internal people with their organisation role, and only the columns the contract lists.
const people = (db: Kysely<DB>) =>
  db
    .selectFrom('user')
    .innerJoin('role_binding', (join) =>
      join
        .onRef('role_binding.principal_id', '=', 'user.id')
        .on('role_binding.principal_type', '=', 'user')
        .on('role_binding.scope_type', '=', 'organisation'),
    )
    .select([
      'user.id',
      'user.name',
      'user.email',
      'user.image',
      'user.avatar',
      'user.disabled_at',
      'user.last_seen_at',
      'user.created_at',
      'role_binding.role',
    ])
    .where('user.kind', '=', 'internal');
type PersonRow = Awaited<ReturnType<ReturnType<typeof people>['executeTakeFirstOrThrow']>>;

// What People's table tells an Owner or Admin of each person besides the email (connect and people design): their latest assistant and the keys of their projects.
interface Facts {
  readonly assistants: ReadonlyMap<string, PersonAssistant>;
  readonly projects: ReadonlyMap<string, PersonProject[]>;
}

// The projects each of these people has a binding in (archived ones and Ideas boards left out), where they were active last first: their latest event in the project (made in a browser or through one of their tokens alike), else the day the binding was made; then by key. A person in none is missing. One order for People's three keys and for the whole list (GET /users/:id/projects), so the first three always agree. The lookup per binding is one probe of the index issue_event_actor (0034).
async function projectsOf(
  db: Kysely<DB>,
  userIds?: readonly string[],
): Promise<Map<string, PersonProject[]>> {
  const rows = await db
    .selectFrom('role_binding')
    .innerJoin('project', 'project.id', 'role_binding.scope_id')
    .select(['role_binding.principal_id', 'project.key', 'project.name', 'role_binding.role'])
    .where('role_binding.principal_type', '=', 'user')
    .where('role_binding.scope_type', '=', 'project')
    .where('project.archived_at', 'is', null)
    // An Ideas board is where ideas wait, not a project of the person's work.
    .where('project.kind', '=', 'delivery')
    .$if(userIds !== undefined, (q) =>
      q.where('role_binding.principal_id', 'in', [...(userIds ?? [])]),
    )
    .orderBy('role_binding.principal_id')
    .orderBy(
      sql`coalesce((select max(e.occurred_at) from issue_event e where e.actor_id = role_binding.principal_id and e.project_id = project.id), role_binding.created_at)`,
      'desc',
    )
    .orderBy('project.key')
    .execute();
  const projects = new Map<string, PersonProject[]>();
  for (const row of rows)
    projects.set(row.principal_id, [
      ...(projects.get(row.principal_id) ?? []),
      { key: row.key, name: row.name, role: projectRoleSchema.parse(row.role) },
    ]);
  return projects;
}

const factsOf = async (db: Kysely<DB>, userIds?: readonly string[]): Promise<Facts> => ({
  assistants: await assistantsOf(db, userIds),
  projects: await projectsOf(db, userIds),
});

// `facts` only for an organisation Owner or Admin, who alone are told the email (decision 35), when the person was last seen, their assistant, their projects and when they joined (connect and people design); null for anyone else, whose answer has none of these keys.
const toItem = (row: PersonRow, facts: Facts | null): UserListItem => ({
  id: row.id,
  name: row.name,
  ...(facts
    ? {
        email: row.email,
        lastSeenAt: row.last_seen_at?.toISOString() ?? null,
        assistant: facts.assistants.get(row.id) ?? null,
        projects: (facts.projects.get(row.id) ?? []).slice(0, 3).map((project) => project.key),
        moreProjects: (facts.projects.get(row.id)?.length ?? 0) > 3,
        joinedAt: row.created_at.toISOString(),
      }
    : {}),
  image: httpsImage(row.image),
  avatar: row.avatar,
  organisationRole: organisationRoleSchema.parse(row.role),
  disabledAt: row.disabled_at?.toISOString() ?? null,
});

// The person as a tagged CASL subject, so the Admin's `cannot` on Owners is applied to their current role.
const userSubject = (person: { id: string; role: string }) =>
  subject('User', { id: person.id, orgRole: organisationRoleSchema.parse(person.role) });

const refuse = {
  notFound: () =>
    new NotFoundException({ statusCode: 404, code: 'not_found', message: 'Not found' }),
  self: () =>
    new ConflictException({
      statusCode: 409,
      code: 'cannot_disable_self',
      message: 'You cannot disable yourself.',
    }),
  lastOwner: () =>
    new ConflictException({
      statusCode: 409,
      code: 'last_owner',
      message: 'The organisation must keep at least one active Owner.',
    }),
};

@Injectable()
export class MembershipService {
  private readonly logger = new Logger('MembershipService');

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
    private readonly invitations: InvitationsService,
  ) {}

  // The person's organisation and project bindings, each project's repeated on its own Ideas (`bindingsWithIdeas`). A role the contract does not know throws, so the guard never builds an ability from it.
  bindingsOf(userId: string): Promise<CallerBinding[]> {
    return bindingsWithIdeas(this.db, userId);
  }

  // Gives a person their organisation role when a session is about to be created, and nothing changes for a person who already has a role, with one exception: the named owner becomes Owner whenever the organisation has no active Owner. That makes them Owner on a new organisation, lets a deliberate demotion stand while another Owner exists, and lets a locked-out organisation recover.
  //
  // A person with no organisation binding yet (new, or stored by a sign-in that never got its session) gets one only if admitted now (sign-in invitations design, "A half-finished first sign-in"): `viaDomain` (this sign-in came by an allowed domain), an open invitation for their address key, whose role they get and which is accepted in the same transaction, or, with no domains set, being the named owner. The last two want an address Google verified. Anyone else is refused with `not_invited` and nothing is written; the session hook logs it.
  async ensure(
    user: { id: string; email: string },
    origin: RequestOrigin,
    viaDomain: boolean,
  ): Promise<OrganisationRole> {
    const owner = isOwnerEmail(user.email, this.config.ownerEmail);
    return this.db.transaction().execute(async (trx) => {
      // Every role change takes this lock first, so overlapping sign-ins are written one after another and a raise to Owner is logged once.
      const { id: orgId } = await lockOrganisation(trx);
      const bindingOf = () =>
        trx
          .selectFrom('role_binding')
          .select(['id', 'role'])
          .where('principal_type', '=', 'user')
          .where('principal_id', '=', user.id)
          .where('scope_type', '=', 'organisation')
          .executeTakeFirst();
      const binding = await bindingOf();
      const current = binding?.role as OrganisationRole | undefined;
      let invitation: { id: string; role: OrganisationRole } | undefined;
      if (!binding) {
        const verified =
          (
            await trx
              .selectFrom('user')
              .select('email_verified')
              .where('id', '=', user.id)
              .executeTakeFirst()
          )?.email_verified === true;
        const key = addressKey(user.email);
        invitation =
          verified && key !== null
            ? await this.invitations.openFor(trx, key, { lock: true })
            : undefined;
        const namedOwner = verified && owner && this.config.allowedEmailDomains.length === 0;
        if (!viaDomain && !invitation && !namedOwner)
          throw new APIError('FORBIDDEN', {
            code: 'not_invited',
            message: 'This Google account has no access to this wilco.',
          });
      }
      // Read under the lock, so overlapping sign-ins and role changes agree on it. A disabled person is raised to nothing, even when they are the named owner.
      const raise =
        owner &&
        current !== 'Owner' &&
        (await trx
          .selectFrom('user')
          .select('id')
          .where('id', '=', user.id)
          .where('disabled_at', 'is', null)
          .executeTakeFirst()) !== undefined &&
        (await people(trx)
          .where('role_binding.role', '=', 'Owner')
          .where('user.disabled_at', 'is', null)
          .executeTakeFirst()) === undefined;
      const wanted: OrganisationRole = raise ? 'Owner' : (current ?? invitation?.role ?? 'Member');
      if (current === wanted) return current;

      if (binding) {
        await trx
          .updateTable('role_binding')
          .set({ role: wanted })
          .where('id', '=', binding.id)
          .execute();
      } else {
        const inserted = await trx
          .insertInto('role_binding')
          .values({
            org_id: orgId,
            principal_type: 'user',
            principal_id: user.id,
            scope_type: 'organisation',
            scope_id: orgId,
            role: wanted,
            created_by: null,
          })
          .onConflict((conflict) => conflict.doNothing())
          .returning('role')
          .executeTakeFirst();
        // Defensive only: every writer of an organisation binding takes the organisation lock first, so no conflict is expected here. If one comes anyway, the stored binding stands and was logged by its writer.
        if (!inserted) return (await bindingOf())?.role as OrganisationRole;
      }
      if (invitation) await this.invitations.accept(trx, invitation.id, user.id);
      await this.audit.record(
        {
          action: 'user_role_changed',
          outcome: 'success',
          actor: { kind: 'system', userId: null, credential: null },
          origin,
          target: { type: 'user', id: user.id },
          details: { from: current ?? null, to: wanted },
        },
        trx,
      );
      return wanted;
    });
  }

  // Internal people, ordered by name; emails, last seen, assistants, projects and the day they joined only to an organisation Owner or Admin (decision 35; connect and people design). ponytail: the whole list in one answer, filtered in the browser; past about 2,000 people add `q` and a cursor (decision 36).
  async list(access: Access): Promise<UserListItem[]> {
    const rows = await people(this.db).orderBy('user.name').orderBy('user.id').execute();
    const facts = administersAll(access.bindings) ? await factsOf(this.db) : null;
    return rows.map((row) => toItem(row, facts));
  }

  // Every project of the person (connect and people design, "Projects"), with the role there, where they were active last first: for an Owner or Admin alone. Anyone else is refused before the person is looked up, so the answer says nothing of who exists.
  async projectsOfPerson(access: Access, userId: string): Promise<PersonProject[]> {
    if (!administersAll(access.bindings)) throw forbidden();
    const person = await people(this.db).where('user.id', '=', userId).executeTakeFirst();
    if (!person) throw refuse.notFound();
    return (await projectsOf(this.db, [userId])).get(userId) ?? [];
  }

  // Stamps a visit in a browser at most once an hour, so a busy page does not turn every read into a write; the guard asks only when the hour has passed, and the condition here makes two tabs write once. Never throws, as `TokenService.touch`: a failure is logged with its error code only.
  async seen(userId: string): Promise<void> {
    try {
      await this.db
        .updateTable('user')
        .set({ last_seen_at: sql<Date>`now()` })
        .where('id', '=', userId)
        .where((eb) =>
          eb.or([
            eb('last_seen_at', 'is', null),
            eb('last_seen_at', '<', sql<Date>`now() - interval '1 hour'`),
          ]),
        )
        .execute();
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      this.logger.warn({
        msg: 'last seen stamp failed',
        code: typeof code === 'string' ? code : null,
      });
    }
  }

  // People who can read a project the caller can read (for a limited token: one of its projects, decision 28) whose name contains the query, or, when it holds an `@`, whose whole email equals it, in any case: part of an address finds nobody, and the email is never answered (decision 26 of milestone 5). `exact` (the assignee rule of MCP connect, delivery A1) matches an `@` query by email only, so a name that looks like someone's address never stands in for it, and any other query by the whole trimmed name, so it is not lost behind similar names. `projectKey`: only the people who can read that project (404 for one the caller cannot read), whom a mention there tells. A read: nothing is written.
  async find(
    access: Access,
    query: string,
    limit: number,
    exact = false,
    projectKey?: string,
  ): Promise<{ id: string; name: string }[]> {
    const projects =
      projectKey === undefined
        ? visibleProjectIds(this.db, access)
        : projectIdIs(this.db, (await readableProject(this.db, access, projectKey)).id);
    const rows = await readersOf(this.db, projects)
      .where((eb) => {
        const email = eb(sql`lower(${eb.ref('user.email')})`, '=', sql`lower(${query})`);
        if (exact)
          return query.includes('@')
            ? email
            : eb(sql`lower(btrim(${eb.ref('user.name')}))`, '=', sql`lower(${query})`);
        return eb.or([
          eb('user.name', 'ilike', containsPattern(query)),
          ...(query.includes('@') ? [email] : []),
        ]);
      })
      .orderBy('user.name')
      .orderBy('user.id')
      .limit(limit)
      .execute();
    // readersOf is the read rule in SQL: a refused row means the two drifted, so fail loudly rather than answer a silently shorter list (decision 25).
    for (const row of rows)
      if (!allowed(access.ability, 'read', userSubject(row))) throw drifted('user', row.id);
    return rows.map(({ id, name }) => ({ id, name }));
  }

  changeRole(caller: Caller, userId: string, role: OrganisationRole): Promise<UserListItem> {
    return this.change(caller, userId, async (trx, orgId, person, ability) => {
      const from = organisationRoleSchema.parse(person.role);
      const touchesOwner = from === 'Owner' || role === 'Owner';
      if (
        !allowed(ability, 'updateRole', userSubject(person)) ||
        (touchesOwner && !allowed(ability, 'nameOwner', subject('Organisation', { id: orgId })))
      )
        throw new Denied({
          action: 'user_role_changed',
          outcome: 'denied',
          ...byCaller(caller),
          target: { type: 'user', id: person.id },
          details: { from, to: role },
        });
      if (role !== 'Owner' && (await this.isLastActiveOwner(trx, person))) throw refuse.lastOwner();
      if (from === role) return;
      await trx
        .updateTable('role_binding')
        .set({ role })
        .where('principal_type', '=', 'user')
        .where('principal_id', '=', person.id)
        .where('scope_type', '=', 'organisation')
        .where('scope_id', '=', orgId)
        .execute();
      await this.audit.record(
        {
          action: 'user_role_changed',
          outcome: 'success',
          ...byCaller(caller),
          target: { type: 'user', id: person.id },
          details: { from, to: role },
        },
        trx,
      );
    });
  }

  // Disabling ends the person's sessions and revokes their live tokens in the same transaction, so they are out at once; enabling brings neither back. The revoke is the only write to `api_token` outside `tokens/`.
  disable(caller: Caller, userId: string): Promise<UserListItem> {
    return this.change(caller, userId, async (trx, _orgId, person, ability) => {
      const target = { type: 'user', id: person.id } as const;
      if (!allowed(ability, 'disable', userSubject(person)))
        throw new Denied({
          action: 'user_disabled',
          outcome: 'denied',
          ...byCaller(caller),
          target,
        });
      if (person.id === caller.userId) throw refuse.self();
      if (await this.isLastActiveOwner(trx, person)) throw refuse.lastOwner();
      if (person.disabled_at) return;
      await trx
        .updateTable('user')
        .set({ disabled_at: sql<Date>`now()` })
        .where('id', '=', person.id)
        .execute();
      await trx.deleteFrom('session').where('user_id', '=', person.id).execute();
      const revoked = await trx
        .updateTable('api_token')
        .set({ revoked_at: sql<Date>`now()` })
        .where('user_id', '=', person.id)
        .where('revoked_at', 'is', null)
        // An expired token is already ended: like `TokenService.revoke`, nothing is written for it, so its end stays the day it expired and the count holds live tokens only.
        .where('expires_at', '>', sql<Date>`now()`)
        .executeTakeFirst();
      await this.audit.record(
        {
          action: 'user_disabled',
          outcome: 'success',
          ...byCaller(caller),
          target,
          details: { tokensRevoked: Number(revoked.numUpdatedRows) },
        },
        trx,
      );
    });
  }

  // Enabling also ends any session left over: a sign-in that passed the disabled check just before the disable could have inserted one after the disable deleted the others.
  enable(caller: Caller, userId: string): Promise<UserListItem> {
    return this.change(caller, userId, async (trx, _orgId, person, ability) => {
      const target = { type: 'user', id: person.id } as const;
      if (!allowed(ability, 'disable', userSubject(person)))
        throw new Denied({
          action: 'user_enabled',
          outcome: 'denied',
          ...byCaller(caller),
          target,
        });
      if (!person.disabled_at) return;
      await trx
        .updateTable('user')
        .set({ disabled_at: null })
        .where('id', '=', person.id)
        .execute();
      await trx.deleteFrom('session').where('user_id', '=', person.id).execute();
      await this.audit.record(
        { action: 'user_enabled', outcome: 'success', ...byCaller(caller), target },
        trx,
      );
    });
  }

  // Runs one change in a transaction that first takes the organisation lock, then reads the caller's rights and the person, so every check reads what the change will write over. Answers the person as they are afterwards.
  //
  // The caller's ability is built here, under the lock, never taken from the guard (`lockedAbility`).
  private async change(
    caller: Caller,
    userId: string,
    work: (
      trx: Transaction<DB>,
      orgId: string,
      person: PersonRow,
      ability: AppAbility,
    ) => Promise<void>,
  ): Promise<UserListItem> {
    // A refusal is written after the rollback has released the organisation lock, so no second connection writes while it is held.
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const { orgId, ability } = await lockedAbility(trx, caller);
        const person = await people(trx).where('user.id', '=', userId).executeTakeFirst();
        if (!person) throw refuse.notFound();
        await work(trx, orgId, person, ability);
        return toItem(
          await people(trx).where('user.id', '=', userId).executeTakeFirstOrThrow(),
          await factsOf(trx, [userId]), // `work` refused everyone but an Owner or Admin
        );
      }),
    );
  }

  // Whether the person is an Owner who is not disabled and no other such Owner exists, so that demoting or disabling them would leave the organisation without one.
  private async isLastActiveOwner(trx: Transaction<DB>, person: PersonRow): Promise<boolean> {
    if (person.role !== 'Owner' || person.disabled_at) return false;
    const other = await people(trx)
      .where('role_binding.role', '=', 'Owner')
      .where('user.disabled_at', 'is', null)
      .where('user.id', '!=', person.id)
      .executeTakeFirst();
    return other === undefined;
  }
}
