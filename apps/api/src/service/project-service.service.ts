import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type {
  ProjectService,
  SolvedWhen,
  SwitchServiceOn,
  UpdateProjectService,
  Visibility,
  WorkingHours,
} from '@wilco/contracts';
import { type Kysely, sql, type Transaction } from 'kysely';
import { allowed, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import {
  lockVisibleProject,
  projectIdIs,
  projectNotFound,
  readableProject,
  readersOf,
} from '../access/visible-projects.js';
import { type AuditChange, AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { httpsImage } from '../people/https-image.js';
import { configCommandAnswering, type ConfigProject } from '../projects/config-command.js';
import { setCompanyAccess } from './customers.service.js';
import { paceOf } from './pace.js';
import { orgZone } from '../issues/sprint-settle.js';
import { type Clock, dayMinutes } from './working-time.js';

const refuse = {
  versionConflict: (version: number) =>
    apiError(409, 'version_conflict', 'These settings have changed since you loaded them.', {
      version,
    }),
  mailNotReady: () =>
    apiError(
      409,
      'mail_not_ready',
      'This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM.',
    ),
  noKinds: () => apiError(422, 'no_kinds', 'Customer Service needs at least one request kind.'),
  notFound: () => apiError(404, 'not_found', 'Not found'),
};

// The three kinds the switch offers (design, "Data"), each on a type of that name, else the first live standard type, with the prototype's one-line help.
const DEFAULT_KINDS = [
  {
    label: 'Something is broken',
    description: 'It worked before, or it should work and does not.',
    type: 'Bug',
  },
  {
    label: 'I have a question',
    description: 'How to do something, or what something means.',
    type: 'Task',
  },
  {
    label: "I'd like something new",
    description: 'An idea that would help your work.',
    type: 'Story',
  },
] as const;

// A target in working hours that would take more than about five years of calendar days: every request's due time walks there day by day (`addWorkingMinutes` gives up at ten).
const tooLong = (minutes: number | null, hours: WorkingHours | null): boolean =>
  minutes !== null &&
  hours !== null &&
  (Math.ceil(minutes / dayMinutes({ ...hours, zone: 'UTC' })) * 7) / hours.days.length > 5 * 366;

// The clock a project's targets count in: its working hours in its zone (else the organisation's), or null around the clock. Fixed onto each request when it arrives.
export async function projectClock(
  db: Kysely<DB>,
  row: { working_hours: unknown; time_zone: string | null } | undefined,
): Promise<Clock> {
  const hours = row?.working_hours as WorkingHours | null | undefined;
  if (!hours) return null;
  const zone =
    row?.time_zone ??
    (await sql<{ zone: string }>`select ${orgZone} as zone`.execute(db)).rows[0]!.zone;
  return { ...hours, zone };
}

// Project › Settings › Customer Service (Customer Service design): read by anyone who reads the project, changed by its Admins (as the project's settings are), with its own version. Watchers: an Admin names anyone who reads the project; anyone names themself.
@Injectable()
export class ProjectServiceService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
    private readonly audit: AuditLogService,
  ) {}

  async read(access: Access, key: string): Promise<ProjectService> {
    const project = await readableProject(this.db, access, key);
    return this.answer(this.db, access, project.id);
  }

  update(access: Access, key: string, body: UpdateProjectService): Promise<ProjectService> {
    const fields = (Object.keys(body) as (keyof UpdateProjectService)[]).filter(
      (field) => field !== 'version',
    );
    return this.command(
      access,
      key,
      { action: 'customer_service_changed', details: { fields } },
      body.version,
      async (trx, project, row, record) => {
        if (body.targets !== undefined) {
          const { workingHours } = body.targets;
          const fields: Record<string, string> = {};
          for (const field of ['firstReplyMinutes', 'solveMinutes'] as const)
            if (tooLong(body.targets[field], workingHours)) fields[`targets.${field}`] = 'too_long';
          if (Object.keys(fields).length > 0) throw validationFailed(fields);
        }
        if (body.kinds !== undefined) {
          if (row.enabled && body.kinds.length === 0) throw refuse.noKinds();
          await this.replaceKinds(trx, project.id, body.kinds);
        }
        const values = {
          ...(body.publicName === undefined ? {} : { public_name: body.publicName }),
          ...(body.info === undefined ? {} : { info: body.info }),
          ...(body.supportHours === undefined ? {} : { support_hours: body.supportHours }),
          ...(body.contact === undefined ? {} : { contact: body.contact }),
          ...(body.link === undefined ? {} : { link: body.link }),
          ...(body.solvedWhen === undefined ? {} : { solved_when: body.solvedWhen }),
          ...(body.targets === undefined
            ? {}
            : {
                first_reply_target_minutes: body.targets.firstReplyMinutes,
                solve_target_minutes: body.targets.solveMinutes,
                working_hours:
                  body.targets.workingHours === null
                    ? null
                    : JSON.stringify(body.targets.workingHours),
                time_zone: body.targets.timeZone,
              }),
        };
        if (Object.keys(values).length > 0)
          await trx
            .updateTable('project_service')
            .set(values)
            .where('project_id', '=', project.id)
            .execute();
        await record({ action: 'customer_service_changed', details: { fields } });
        return true;
      },
    );
  }

  // Switching on needs mail (the customer hears through it) and at least one kind; `defaults` makes the three offered kinds when there are none. The person who switches it on hears about requests.
  switchOn(access: Access, key: string, body: SwitchServiceOn): Promise<ProjectService> {
    return this.command(
      access,
      key,
      { action: 'customer_service_switched', details: { enabled: true } },
      body.version,
      async (trx, project, row, record) => {
        if (!this.config.mail) throw refuse.mailNotReady();
        if (row.enabled) return false;
        const kinds = await trx
          .selectFrom('service_request_kind')
          .select('id')
          .where('project_id', '=', project.id)
          .execute();
        if (kinds.length === 0) {
          if (!body.defaults) throw refuse.noKinds();
          await this.defaultKinds(trx, project.id);
        }
        await trx
          .updateTable('project_service')
          .set({ enabled: true })
          .where('project_id', '=', project.id)
          .execute();
        // Somebody hears about the first request (team review I1): the person who switched it on, until they leave the list.
        await trx
          .insertInto('project_service_watcher')
          .values({
            project_id: project.id,
            user_id: access.caller.userId,
            added_by: access.caller.userId,
          })
          .onConflict((conflict) => conflict.doNothing())
          .execute();
        await record({ action: 'customer_service_switched', details: { enabled: true } });
        return true;
      },
    );
  }

  switchOff(access: Access, key: string, version: number): Promise<ProjectService> {
    return this.command(
      access,
      key,
      { action: 'customer_service_switched', details: { enabled: false } },
      version,
      async (trx, project, row, record) => {
        if (!row.enabled) return false;
        await trx
          .updateTable('project_service')
          .set({ enabled: false })
          .where('project_id', '=', project.id)
          .execute();
        await record({ action: 'customer_service_switched', details: { enabled: false } });
        return true;
      },
    );
  }

  // Giving or taking a company's access is instant and keeps the settings' version (it is no draft of the save bar). An archived company is not found.
  setCompany(access: Access, key: string, companyId: string, on: boolean): Promise<ProjectService> {
    const action = on ? 'customer_access_given' : 'customer_access_taken';
    return this.command(
      access,
      key,
      { action, details: { companyId } },
      null,
      async (trx, project, _row, record) => {
        const company = await trx
          .selectFrom('customer_company')
          .select('id')
          .where('id', '=', companyId)
          .where('archived_at', 'is', null)
          .forShare()
          .executeTakeFirst();
        if (!company) throw refuse.notFound();
        await setCompanyAccess(trx, access.caller, companyId, project.id, on);
        await record({ action, details: { companyId } });
        return false;
      },
    );
  }

  // "Who hears about requests": an Admin of the project for anyone who reads it, anyone for themself. A watcher must read the project. Leaving keeps the follows already made.
  setWatcher(access: Access, key: string, userId: string, on: boolean): Promise<ProjectService> {
    const action = on ? 'request_watcher_added' : 'request_watcher_removed';
    return this.audit.refusals(() =>
      this.db.transaction().execute(async (trx) => {
        const row = await lockVisibleProject(trx, access, key, 'share');
        if (!row) throw projectNotFound();
        const live = await liveBindings(trx, access.caller.userId, row.id);
        const ability = defineAbilityFor(access.caller, live);
        const now: Access = { caller: access.caller, bindings: live, ability };
        const tagged = () => subject('Project', { id: row.id, visibility: row.visibility });
        if (!allowed(ability, 'read', tagged())) throw projectNotFound();
        const target = { type: 'project', id: row.id } as const;
        if (userId !== access.caller.userId && !allowed(ability, 'administer', tagged()))
          throw new Denied({
            action,
            outcome: 'denied',
            ...byCaller(access.caller),
            target,
            details: { userId },
          });
        if (on) {
          const reader = await readersOf(trx, projectIdIs(trx, row.id))
            .where('user.id', '=', userId)
            .executeTakeFirst();
          if (!reader) throw validationFailed({ userId: 'unknown' });
          await trx
            .insertInto('project_service_watcher')
            .values({ project_id: row.id, user_id: userId, added_by: access.caller.userId })
            .onConflict((conflict) => conflict.doNothing())
            .execute();
        } else
          await trx
            .deleteFrom('project_service_watcher')
            .where('project_id', '=', row.id)
            .where('user_id', '=', userId)
            .execute();
        await this.audit.record(
          {
            action,
            outcome: 'success',
            ...byCaller(access.caller),
            target,
            details: { userId },
          },
          trx,
        );
        return this.answer(trx, now, row.id);
      }),
    );
  }

  // A settings command of the project (configCommand's locks and checks), with the project's Customer Service row made if missing and locked, and its own version checked and moved on when `work` changed something.
  private command(
    access: Access,
    key: string,
    refused: AuditChange,
    version: number | null,
    work: (
      trx: Transaction<DB>,
      project: ConfigProject,
      row: { enabled: boolean; version: number },
      record: (change: AuditChange) => Promise<void>,
    ) => Promise<boolean>,
  ): Promise<ProjectService> {
    return configCommandAnswering(
      this.db,
      this.audit,
      access,
      key,
      { version: null, refused },
      async (trx, project, _live, record) => {
        // Customer Service is a delivery project's, as a company's access is (CustomersService.setAccess).
        const { kind } = await trx
          .selectFrom('project')
          .select('kind')
          .where('id', '=', project.id)
          .executeTakeFirstOrThrow();
        if (kind !== 'delivery') throw refuse.notFound();
        await trx
          .insertInto('project_service')
          .values({ project_id: project.id })
          .onConflict((conflict) => conflict.doNothing())
          .execute();
        const row = await trx
          .selectFrom('project_service')
          .select(['enabled', 'version'])
          .where('project_id', '=', project.id)
          .forUpdate()
          .executeTakeFirstOrThrow();
        if (version !== null && version !== row.version) throw refuse.versionConflict(row.version);
        if (await work(trx, project, row, record))
          await trx
            .updateTable('project_service')
            .set((eb) => ({ version: eb('version', '+', 1) }))
            .where('project_id', '=', project.id)
            .execute();
        // The project's own configuration version stays: these are not its statuses or types.
        return false;
      },
      (trx, live, projectId) => this.answer(trx, live, projectId),
    );
  }

  // Kinds replaced as a list, in its order: a kind sent with its id is changed, one without is new, one not sent goes. Each on a live standard type of the project (a request is never an epic or a subtask).
  private async replaceKinds(
    trx: Transaction<DB>,
    projectId: string,
    kinds: NonNullable<UpdateProjectService['kinds']>,
  ): Promise<void> {
    const types = new Set(
      (
        await trx
          .selectFrom('issue_type')
          .select('id')
          .where('project_id', '=', projectId)
          .where('retired_at', 'is', null)
          .where('level', '=', 'standard')
          .execute()
      ).map((type) => type.id),
    );
    const existing = new Set(
      (
        await trx
          .selectFrom('service_request_kind')
          .select('id')
          .where('project_id', '=', projectId)
          .execute()
      ).map((kind) => kind.id),
    );
    const fields: Record<string, string> = {};
    kinds.forEach((kind, index) => {
      if (!types.has(kind.typeId.toLowerCase())) fields[`kinds.${index}.typeId`] = 'unknown';
      if (kind.id !== undefined && !existing.has(kind.id.toLowerCase()))
        fields[`kinds.${index}.id`] = 'unknown';
    });
    if (Object.keys(fields).length > 0) throw validationFailed(fields);
    const kept = new Set(kinds.flatMap((kind) => (kind.id ? [kind.id.toLowerCase()] : [])));
    const gone = [...existing].filter((id) => !kept.has(id));
    if (gone.length > 0)
      await trx.deleteFrom('service_request_kind').where('id', 'in', gone).execute();
    for (const [position, kind] of kinds.entries()) {
      const values = {
        label: kind.label,
        description: kind.description,
        issue_type_id: kind.typeId.toLowerCase(),
        position,
      };
      if (kind.id)
        await trx
          .updateTable('service_request_kind')
          .set(values)
          .where('id', '=', kind.id.toLowerCase())
          .execute();
      else
        await trx
          .insertInto('service_request_kind')
          .values({ ...values, project_id: projectId })
          .execute();
    }
  }

  private async defaultKinds(trx: Transaction<DB>, projectId: string): Promise<void> {
    const types = await trx
      .selectFrom('issue_type')
      .select(['id', 'name', 'level'])
      .where('project_id', '=', projectId)
      .where('retired_at', 'is', null)
      .orderBy('position')
      .orderBy('id')
      .execute();
    const fallback = types.find((type) => type.level === 'standard') ?? types[0];
    if (!fallback) throw refuse.noKinds();
    await trx
      .insertInto('service_request_kind')
      .values(
        DEFAULT_KINDS.map((kind, position) => ({
          project_id: projectId,
          label: kind.label,
          description: kind.description,
          issue_type_id: (types.find((type) => type.name === kind.type) ?? fallback).id,
          position,
        })),
      )
      .execute();
  }

  // The settings as the caller reads them; `others` (companies to give access to) only for the project's Admins.
  private async answer(db: Kysely<DB>, access: Access, projectId: string): Promise<ProjectService> {
    const project = await db
      .selectFrom('project')
      .select(['id', 'visibility'])
      .where('id', '=', projectId)
      .executeTakeFirstOrThrow();
    const admin = allowed(
      access.ability,
      'administer',
      subject('Project', { id: project.id, visibility: project.visibility as Visibility }),
    );
    const [row, kinds, companies, watchers] = await Promise.all([
      db
        .selectFrom('project_service')
        .selectAll()
        .where('project_id', '=', projectId)
        .executeTakeFirst(),
      db
        .selectFrom('service_request_kind')
        .select(['id', 'label', 'description', 'issue_type_id'])
        .where('project_id', '=', projectId)
        .orderBy('position')
        .orderBy('id')
        .execute(),
      db
        .selectFrom('customer_company as c')
        .leftJoin('customer_company_project as a', (join) =>
          join.onRef('a.company_id', '=', 'c.id').on('a.project_id', '=', projectId),
        )
        .select(['c.id', 'c.name', 'c.short_name', 'a.project_id'])
        .where('c.archived_at', 'is', null)
        .orderBy(sql`lower(c.name)`)
        .orderBy('c.id')
        .execute(),
      db
        .selectFrom('project_service_watcher as w')
        .innerJoin('user as u', 'u.id', 'w.user_id')
        .select(['u.id', 'u.name', 'u.image'])
        .where('w.project_id', '=', projectId)
        .orderBy(sql`lower(u.name)`)
        .orderBy('u.id')
        .execute(),
    ]);
    const ref = (company: (typeof companies)[number]) => ({
      id: company.id,
      name: company.name,
      shortName: company.short_name,
    });
    const workingHours = (row?.working_hours ?? null) as WorkingHours | null;
    const clock = await projectClock(db, row);
    return {
      enabled: row?.enabled ?? false,
      publicName: row?.public_name ?? null,
      info: row?.info ?? '',
      supportHours: row?.support_hours ?? '',
      contact: row?.contact ?? '',
      link: row?.link ?? null,
      targets: {
        firstReplyMinutes: row?.first_reply_target_minutes ?? null,
        solveMinutes: row?.solve_target_minutes ?? null,
        workingHours,
        timeZone: row?.time_zone ?? null,
      },
      kinds: kinds.map((kind) => ({
        id: kind.id,
        label: kind.label,
        description: kind.description,
        typeId: kind.issue_type_id,
      })),
      companies: companies.filter((company) => company.project_id !== null).map(ref),
      others: admin ? companies.filter((company) => company.project_id === null).map(ref) : [],
      watchers: watchers.map((person) => ({
        id: person.id,
        name: person.name,
        image: httpsImage(person.image),
      })),
      watching: watchers.some((person) => person.id === access.caller.userId),
      mailReady: this.config.mail !== undefined,
      dayMinutes: dayMinutes(clock),
      pace: await paceOf(db, projectId, {
        firstReplyTarget: row?.first_reply_target_minutes != null,
        solveTarget: row?.solve_target_minutes != null,
        clock,
      }),
      // No row reads as the default (solved-when-shipped design, "Told, stored once").
      solvedWhen: (row?.solved_when ?? 'ships') as SolvedWhen,
      version: row?.version ?? 1,
    };
  }
}
