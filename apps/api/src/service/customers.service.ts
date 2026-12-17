import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type {
  AddCustomerPerson,
  CreateCustomerCompany,
  CustomerCompany,
  CustomerCompanyDetail,
  CustomerCompanyList,
  CustomerPerson,
  UpdateCustomerCompany,
} from '@wilco/contracts';
import { type Kysely, sql, type SqlBool, type Transaction } from 'kysely';
import { administersAll, allowed } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { Caller } from '../access/caller.js';
import { type AuditChange, AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { AUTH, type Auth } from '../auth/auth.js';
import { addressKey } from '../auth/domain-rule.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { apiError, forbidden, validationFailed } from '../http/api-error.js';
import { MailOutbox } from '../mail/outbox.js';
import { lockedAbility } from '../people/organisation-lock.js';
import { httpsImage } from '../people/https-image.js';
import { customerWithKey } from './customer-rows.js';

const notFound = () => apiError(404, 'not_found', 'Not found');
const iso = (at: Date | null): string | null => at?.toISOString() ?? null;

// Organisation › Customers (Customer Service design, "Who manages what"): the organisation's Owners and Admins keep customer companies, their people and which projects each may use. Customers are users of kind customer, never bound to a role, so they are in no People list, picker or project. Every write takes the organisation lock (as People's do), is refused before any lookup for anyone else, and is audited by ids only.
@Injectable()
export class CustomersService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(AUTH) private readonly auth: Auth,
    private readonly audit: AuditLogService,
    private readonly outbox: MailOutbox,
  ) {}

  // The companies, archived ones after the others, each by name.
  async list(access: Access): Promise<CustomerCompanyList> {
    if (!administersAll(access.bindings)) throw forbidden();
    const companies = await this.companies(this.db);
    const faces = await this.people(
      this.db,
      companies.map((company) => company.id),
    );
    return {
      companies: companies.map((company) => ({
        ...company,
        people: (faces.get(company.id) ?? [])
          .filter((person) => person.disabledAt === null)
          .slice(0, 5)
          .map(({ id, name, image }) => ({ id, name, image })),
      })),
      mail: { ready: this.config.mail !== undefined, failing: await this.outbox.failing() },
    };
  }

  async get(access: Access, id: string): Promise<CustomerCompanyDetail> {
    if (!administersAll(access.bindings)) throw forbidden();
    return this.detail(this.db, id);
  }

  create(caller: Caller, body: CreateCustomerCompany): Promise<CustomerCompanyDetail> {
    return this.write(caller, { action: 'customer_company_created' }, null, async (trx, orgId) => {
      const { id } = await trx
        .insertInto('customer_company')
        .values({
          org_id: orgId,
          name: body.name,
          short_name: body.shortName ?? null,
          email_domain: body.domain ?? null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      return { id, change: { action: 'customer_company_created' } };
    });
  }

  update(caller: Caller, id: string, body: UpdateCustomerCompany): Promise<CustomerCompanyDetail> {
    const fields = (['name', 'shortName', 'domain'] as const).filter(
      (field) => body[field] !== undefined,
    );
    return this.write(caller, { action: 'customer_company_changed' }, id, async (trx) => {
      await this.live(trx, id);
      if (fields.length > 0)
        await trx
          .updateTable('customer_company')
          .set({
            ...(body.name === undefined ? {} : { name: body.name }),
            ...(body.shortName === undefined ? {} : { short_name: body.shortName }),
            ...(body.domain === undefined ? {} : { email_domain: body.domain }),
          })
          .where('id', '=', id)
          .execute();
      return { id, change: { action: 'customer_company_changed', details: { fields } } };
    });
  }

  // Archiving ends the sessions of the company's people: they cannot sign in while it is archived (`customerStanding`).
  archive(caller: Caller, id: string): Promise<CustomerCompanyDetail> {
    return this.write(caller, { action: 'customer_company_archived' }, id, async (trx) => {
      await this.live(trx, id);
      await trx
        .updateTable('customer_company')
        .set({ archived_at: sql<Date>`now()` })
        .where('id', '=', id)
        .execute();
      await trx
        .deleteFrom('session')
        .where(
          'user_id',
          'in',
          trx.selectFrom('customer_person').select('user_id').where('company_id', '=', id),
        )
        .execute();
      return { id, change: { action: 'customer_company_archived' } };
    });
  }

  // Adds a person by address and name. One address is one kind of account: a team member's address or an open invitation's is refused, and so is an active customer of another company. The address of a removed or disabled customer brings that account back here, enabled; their requests keep them.
  async addPerson(
    caller: Caller,
    companyId: string,
    body: AddCustomerPerson,
  ): Promise<CustomerPerson> {
    const key = addressKey(body.email);
    if (key === null) throw validationFailed({ email: 'invalid' });
    let userId = '';
    await this.write(caller, { action: 'customer_person_added' }, companyId, async (trx) => {
      await this.live(trx, companyId);
      const team = await trx
        .selectFrom('user')
        .select('email')
        .where('kind', '=', 'internal')
        .execute();
      const invited = await trx
        .selectFrom('invitation')
        .select('id')
        .where('email_key', '=', key)
        .where('accepted_at', 'is', null)
        .executeTakeFirst();
      if (invited || team.some((row) => addressKey(row.email) === key))
        throw apiError(409, 'team_address', 'This address belongs to the team.');
      const found = await customerWithKey(trx, key);
      if (
        found &&
        found.company_id !== null &&
        found.company_id !== companyId &&
        !found.disabled_at
      )
        throw apiError(
          409,
          'customer_elsewhere',
          'This person is a customer of another company already.',
        );
      if (found) {
        userId = found.id;
        await trx
          .updateTable('user')
          .set({ disabled_at: null })
          .where('id', '=', found.id)
          .execute();
        if (found.company_id === null)
          await trx
            .insertInto('customer_person')
            .values({ user_id: found.id, company_id: companyId, added_by: caller.userId })
            .execute();
        else if (found.company_id !== companyId)
          await trx
            .updateTable('customer_person')
            .set({ company_id: companyId, added_by: caller.userId, created_at: sql<Date>`now()` })
            .where('user_id', '=', found.id)
            .execute();
      } else {
        // Better Auth finds a user by this exact address, so it is kept trimmed and lower-cased.
        ({ id: userId } = await trx
          .insertInto('user')
          .values({
            email: body.email.trim().toLowerCase(),
            name: body.name,
            email_verified: true,
            kind: 'customer',
          })
          .returning('id')
          .executeTakeFirstOrThrow());
        await trx
          .insertInto('customer_person')
          .values({ user_id: userId, company_id: companyId, added_by: caller.userId })
          .execute();
      }
      return {
        id: companyId,
        change: { action: 'customer_person_added', details: { userId } },
      };
    });
    return this.person(companyId, userId);
  }

  disablePerson(caller: Caller, companyId: string, userId: string): Promise<CustomerPerson> {
    return this.personChange(caller, companyId, userId, 'customer_person_disabled', async (trx) => {
      await trx
        .updateTable('user')
        .set({ disabled_at: sql<Date>`now()` })
        .where('id', '=', userId)
        .where('disabled_at', 'is', null)
        .execute();
      await trx.deleteFrom('session').where('user_id', '=', userId).execute();
    });
  }

  // Enabling also ends any session left over, as People's enable does.
  enablePerson(caller: Caller, companyId: string, userId: string): Promise<CustomerPerson> {
    return this.personChange(caller, companyId, userId, 'customer_person_enabled', async (trx) => {
      await trx.updateTable('user').set({ disabled_at: null }).where('id', '=', userId).execute();
      await trx.deleteFrom('session').where('user_id', '=', userId).execute();
    });
  }

  // Takes the person out of the company and disables their account; their requests keep their name.
  async removePerson(caller: Caller, companyId: string, userId: string): Promise<void> {
    await this.write(caller, { action: 'customer_person_removed' }, companyId, async (trx) => {
      await this.personOf(trx, companyId, userId);
      await trx.deleteFrom('customer_person').where('user_id', '=', userId).execute();
      await trx
        .updateTable('user')
        .set({ disabled_at: sql<Date>`coalesce(disabled_at, now())` })
        .where('id', '=', userId)
        .execute();
      await trx.deleteFrom('session').where('user_id', '=', userId).execute();
      return {
        id: companyId,
        change: { action: 'customer_person_removed', details: { userId } },
      };
    });
  }

  // "Email them the portal address": the welcome mail, with a sign-in link, through the magic-link send (which mails only a person who may sign in now, at most five an hour per address).
  async portalEmail(caller: Caller, companyId: string, userId: string): Promise<void> {
    const { ability } = await this.db.transaction().execute((trx) => lockedAbility(trx, caller));
    if (!this.administers(ability)) throw forbidden();
    const person = await this.db
      .selectFrom('customer_person as p')
      .innerJoin('user as u', 'u.id', 'p.user_id')
      .innerJoin('customer_company as c', 'c.id', 'p.company_id')
      .select('u.email')
      .where('p.user_id', '=', userId)
      .where('p.company_id', '=', companyId)
      .where('c.archived_at', 'is', null)
      .executeTakeFirst();
    if (!person) throw notFound();
    if (!this.config.mail) throw apiError(409, 'mail_not_ready', 'This install cannot send email.');
    // In process, with no request: the send words it as a welcome only then.
    await this.auth.api.signInMagicLink({
      body: { email: person.email, callbackURL: '/support', metadata: { kind: 'welcome' } },
      headers: new Headers(),
    });
  }

  // Gives or takes a project from the company (the project's Admins do the same from the project, Task 8). An archived company is not found.
  async setAccess(caller: Caller, companyId: string, key: string, on: boolean): Promise<void> {
    const action = on ? 'customer_access_given' : 'customer_access_taken';
    await this.write(caller, { action }, companyId, async (trx) => {
      await this.live(trx, companyId);
      const project = await trx
        .selectFrom('project')
        .select('id')
        .where('key', '=', key)
        .where('kind', '=', 'delivery')
        .executeTakeFirst();
      if (!project) throw notFound();
      await setCompanyAccess(trx, caller, companyId, project.id, on);
      return { id: companyId, change: { action, details: { projectId: project.id } } };
    });
  }

  private administers(ability: Awaited<ReturnType<typeof lockedAbility>>['ability']): boolean {
    return allowed(ability, 'updateRole', subject('User', { id: '', orgRole: 'Member' }));
  }

  // One write: the organisation lock, the caller's rights as stored now (refused and recorded before anything is read), the change and its audit entry in one transaction; answers the company as it is after.
  private async write(
    caller: Caller,
    refused: AuditChange,
    targetId: string | null,
    work: (trx: Transaction<DB>, orgId: string) => Promise<{ id: string; change: AuditChange }>,
  ): Promise<CustomerCompanyDetail> {
    try {
      return await this.audit.refusals(() =>
        this.db.transaction().execute(async (trx) => {
          const { orgId, ability } = await lockedAbility(trx, caller);
          if (!this.administers(ability))
            throw new Denied({
              ...refused,
              outcome: 'denied',
              ...byCaller(caller),
              ...(targetId === null ? {} : { target: { type: 'customer_company', id: targetId } }),
            } as Parameters<AuditLogService['record']>[0]);
          const { id, change } = await work(trx, orgId);
          await this.audit.record(
            {
              ...change,
              outcome: 'success',
              ...byCaller(caller),
              target: { type: 'customer_company', id },
            } as Parameters<AuditLogService['record']>[0],
            trx,
          );
          return this.detail(trx, id);
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error, 'customer_company_name'))
        throw apiError(409, 'company_exists', 'A company of this name exists already.');
      throw error;
    }
  }

  private async personChange(
    caller: Caller,
    companyId: string,
    userId: string,
    action: 'customer_person_disabled' | 'customer_person_enabled',
    work: (trx: Transaction<DB>) => Promise<void>,
  ): Promise<CustomerPerson> {
    await this.write(caller, { action }, companyId, async (trx) => {
      await this.personOf(trx, companyId, userId);
      await work(trx);
      return { id: companyId, change: { action, details: { userId } } };
    });
    return this.person(companyId, userId);
  }

  private async live(trx: Kysely<DB>, id: string): Promise<void> {
    const found = await trx
      .selectFrom('customer_company')
      .select('id')
      .where('id', '=', id)
      .where('archived_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (!found) throw notFound();
  }

  private async personOf(trx: Kysely<DB>, companyId: string, userId: string): Promise<void> {
    const found = await trx
      .selectFrom('customer_person')
      .select('user_id')
      .where('user_id', '=', userId)
      .where('company_id', '=', companyId)
      .executeTakeFirst();
    if (!found) throw notFound();
  }

  private async person(companyId: string, userId: string): Promise<CustomerPerson> {
    const found = (await this.people(this.db, [companyId])).get(companyId);
    const person = found?.find((row) => row.id === userId);
    if (!person) throw notFound();
    return person;
  }

  private async detail(db: Kysely<DB>, id: string): Promise<CustomerCompanyDetail> {
    const [company] = await this.companies(db, id);
    if (!company) throw notFound();
    return { ...company, people: (await this.people(db, [id])).get(id) ?? [] };
  }

  // The companies (one, or all with archived ones last), each with the projects it may use and its last request.
  private async companies(db: Kysely<DB>, id?: string): Promise<Omit<CustomerCompany, 'people'>[]> {
    const rows = await db
      .selectFrom('customer_company as c')
      .select([
        'c.id',
        'c.name',
        'c.short_name',
        'c.email_domain',
        'c.archived_at',
        (eb) =>
          eb
            .selectFrom('service_request as r')
            .select((inner) => inner.fn.max('r.created_at').as('at'))
            .whereRef('r.company_id', '=', 'c.id')
            .as('last_request_at'),
      ])
      .$if(id !== undefined, (query) => query.where('c.id', '=', id!))
      .orderBy(sql`c.archived_at is not null`)
      .orderBy(sql`lower(c.name)`)
      .orderBy('c.id')
      .execute();
    const ids = rows.map((row) => row.id);
    const projects =
      ids.length === 0
        ? []
        : await db
            .selectFrom('customer_company_project as a')
            .innerJoin('project as p', 'p.id', 'a.project_id')
            .select(['a.company_id', 'p.key', 'p.name'])
            .where(sql<SqlBool>`a.company_id = any(${ids}::uuid[])`)
            .where('p.archived_at', 'is', null)
            .orderBy('p.key')
            .execute();
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      shortName: row.short_name,
      domain: row.email_domain,
      archivedAt: iso(row.archived_at),
      lastRequestAt: iso(row.last_request_at as Date | null),
      projects: projects
        .filter((project) => project.company_id === row.id)
        .map(({ key, name }) => ({ key, name })),
    }));
  }

  // Each company's people, by name.
  private async people(
    db: Kysely<DB>,
    companyIds: readonly string[],
  ): Promise<Map<string, CustomerPerson[]>> {
    const out = new Map<string, CustomerPerson[]>();
    if (companyIds.length === 0) return out;
    const rows = await db
      .selectFrom('customer_person as p')
      .innerJoin('user as u', 'u.id', 'p.user_id')
      .select([
        'p.company_id',
        'u.id',
        'u.name',
        'u.email',
        'u.image',
        'u.disabled_at',
        'u.last_seen_at',
        'p.created_at',
      ])
      .where(sql<SqlBool>`p.company_id = any(${[...companyIds]}::uuid[])`)
      .orderBy(sql`lower(u.name)`)
      .orderBy('u.id')
      .execute();
    for (const row of rows)
      out.set(row.company_id, [
        ...(out.get(row.company_id) ?? []),
        {
          id: row.id,
          name: row.name,
          email: row.email,
          image: httpsImage(row.image),
          disabledAt: iso(row.disabled_at),
          addedAt: row.created_at.toISOString(),
          lastSeenAt: iso(row.last_seen_at),
        },
      ]);
    return out;
  }
}

// A company's access to a project, given or taken; shared by Organisation › Customers and the project's Customer Service settings.
export async function setCompanyAccess(
  trx: Kysely<DB>,
  caller: Caller,
  companyId: string,
  projectId: string,
  on: boolean,
): Promise<void> {
  if (on)
    await trx
      .insertInto('customer_company_project')
      .values({ company_id: companyId, project_id: projectId, granted_by: caller.userId })
      .onConflict((conflict) => conflict.doNothing())
      .execute();
  else
    await trx
      .deleteFrom('customer_company_project')
      .where('company_id', '=', companyId)
      .where('project_id', '=', projectId)
      .execute();
}
