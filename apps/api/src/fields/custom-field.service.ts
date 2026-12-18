import { subject } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type {
  BoardField,
  ChangeField,
  CreateBoardField,
  CreateField,
  CustomField,
  FieldOption,
} from '@wilco/contracts';
import { type Kysely, type Selectable, type SqlBool, type Transaction, sql } from 'kysely';
import { allowed, defineAbilityFor, highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { liveBindings } from '../access/still-active.js';
import { visibleProjectIds } from '../access/visible-projects.js';
import { type AuditChange, AuditLogService, byCaller, Denied } from '../audit/audit-log.service.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { organisationId } from '../db/organisation.js';
import { isUniqueViolation } from '../db/unique-violation.js';
import { apiError, validationFailed } from '../http/api-error.js';
import { addToOwnView } from '../ideas/board-views.js';
import { boardFieldsOf } from '../ideas/ideas-rows.js';
import { ideasBoardAt, lockBoardFor } from '../projects/ideas-board.js';
import { fieldNotFound, knownTo, toCustomField } from './custom-values.js';

const FIELD_COLUMNS = ['id', 'name', 'type', 'options', 'version', 'retired_at'] as const;
type FieldRow = Selectable<Pick<DB['custom_field'], (typeof FIELD_COLUMNS)[number]>>;
// What a field command did: the row to answer, and the entry to record (null: nothing changed, nothing written).
type Done = { field: FieldRow; change: AuditChange | null };
type FieldWork = (
  trx: Transaction<DB>,
  orgId: string,
  field: FieldRow | undefined,
) => Promise<Done>;
// Who runs a field command: the organisation's Owners and Admins (`defineFields`), or, from the Ideas board, anyone on it (`plan` on its project), for the board's own fields only (Ideas design, "Fields and options").
type Scope = 'organisation' | 'board';

const fieldShared = (organisationsIdeas = false) =>
  apiError(
    409,
    'field_shared',
    organisationsIdeas
      ? 'The organisation’s ideas use this field too; change it there.'
      : 'This field is shown in another project: an Admin changes it in the organisation’s settings.',
  );

const SELECTS: ReadonlySet<string> = new Set(['select', 'multi_select']);

// The organisation's custom field definitions (decision 19): read by every person with an organisation role, each field only where `knownTo` says, defined by Owners and Admins (`defineFields`). Never deleted: a field or an option is retired and keeps its values.
@Injectable()
export class CustomFieldService {
  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    private readonly audit: AuditLogService,
  ) {}

  // Active fields by their position (the order every project's rail shows), then retired ones by name.
  async list(access: Access): Promise<CustomField[]> {
    if (!highestRole(access.bindings)) return []; // nobody without an organisation role reaches a route; defensive
    const rows = await this.db
      .selectFrom('custom_field')
      .select(FIELD_COLUMNS)
      .where('org_id', '=', await organisationId(this.db))
      .where(knownTo(this.db, access))
      .orderBy(sql`retired_at is not null`)
      .orderBy(sql`case when retired_at is null then position end`)
      .orderBy('name')
      .orderBy('id')
      .execute();
    return rows.map(toCustomField);
  }

  create(access: Access, body: CreateField): Promise<CustomField> {
    return this.command(
      access,
      null,
      null,
      { action: 'custom_field_created', details: { type: body.type } },
      creating(body, access.caller.userId),
    );
  }

  /** POST /ideas/fields: anyone on the board adds a field (Ideas design, "Fields and options"), made as `create` makes one, then switched on in Ideas for its default type (the type an idea is put in with), recorded as the switch Settings › Changes reads, and added as the last column of its adder's view. */
  createOnBoard(access: Access, body: CreateBoardField, key?: string): Promise<BoardField> {
    const make = creating(body, access.caller.userId);
    return this.command(
      access,
      null,
      null,
      { action: 'custom_field_created', details: { type: body.type } },
      async (trx, orgId, field, board) => {
        const done = await make(trx, orgId, field);
        if (!board) return done; // never: the board scope always has its board
        // The field's entry first, then the switch's: the order they happened in.
        await this.audit.record(
          {
            action: 'custom_field_created',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'custom_field', id: done.field.id },
            details: { type: body.type },
          },
          trx,
        );
        const type = await trx
          .selectFrom('issue_type')
          .select('id')
          .where('project_id', '=', board.id)
          .where('level', '=', 'standard')
          .where('retired_at', 'is', null)
          .orderBy('position')
          .limit(1)
          .executeTakeFirst();
        const typeIds = type ? [type.id] : null;
        await trx
          .insertInto('custom_field_project')
          .values({
            project_id: board.id,
            field_id: done.field.id,
            enabled: true,
            required: false,
            type_ids: typeIds,
          })
          .execute();
        // A change of the board's settings, as a switch in Settings is: an Admin's page loaded before it must not overwrite it.
        await trx
          .updateTable('project')
          .set((eb) => ({ config_version: eb('config_version', '+', 1) }))
          .where('id', '=', board.id)
          .execute();
        await this.audit.record(
          {
            action: 'project_field_changed',
            outcome: 'success',
            ...byCaller(access.caller),
            target: { type: 'project', id: board.id },
            details: {
              fieldId: done.field.id,
              enabled: true,
              required: false,
              typeIds,
              fields: typeIds ? ['enabled', 'typeIds'] : ['enabled'],
            },
          },
          trx,
        );
        await addToOwnView(trx, board.id, access.caller.userId, `field:${done.field.id}`);
        return { field: done.field, change: null };
      },
      'board',
      key,
    );
  }

  change(access: Access, fieldId: string, body: ChangeField): Promise<CustomField> {
    return this.changing(access, fieldId, body, 'organisation');
  }

  /** PATCH /ideas/fields/:fieldId: anyone on the board renames a board field and edits its options, as `change` does; a field not shown in Ideas is 404, one shown in another project too is an Admin's (409 `field_shared`). */
  changeOnBoard(
    access: Access,
    fieldId: string,
    body: ChangeField,
    key?: string,
  ): Promise<BoardField> {
    return this.changing(access, fieldId, body, 'board', key);
  }

  private changing<S extends Scope>(
    access: Access,
    fieldId: string,
    body: ChangeField,
    scope: S,
    key?: string,
  ): Promise<S extends 'board' ? BoardField : CustomField> {
    const refused: AuditChange = { action: 'custom_field_changed', details: {} };
    return this.command(
      access,
      fieldId,
      body.version,
      refused,
      async (trx, orgId, field) => {
        if (!field) throw fieldNotFound();
        const fields: ('name' | 'options')[] = [];
        if (body.name !== undefined && body.name !== field.name) {
          // Its own name in another case passes: the check leaves the field itself out, and compares as the index does (PostgreSQL's lower(), not JavaScript's). A retired field holds no name.
          if (field.retired_at === null) await nameFree(trx, orgId, body.name, field.id);
          fields.push('name');
        }
        let options = field.options as FieldOption[]; // written only here, in this shape
        let optionIds: string[] = [];
        if (body.options !== undefined) {
          if (!SELECTS.has(field.type)) throw validationFailed({ options: 'invalid_value' });
          // Every stored option exactly once (decision 19): never deleted, only retired.
          const sent = body.options.flatMap((o) => (o.id === undefined ? [] : [o.id]));
          if (
            new Set(sent).size !== sent.length ||
            sent.length !== options.length ||
            !options.every((o) => sent.includes(o.id))
          )
            throw validationFailed({ options: 'invalid_value' });
          // A retired option may share its label with an active one.
          await checkLabels(
            trx,
            body.options.filter((o) => !o.retired),
          );
          // Compared option by option: jsonb does not keep key order, so the stored objects never stringify like the sent ones (decision 3: the same options again write nothing).
          const same = body.options.every((o, index) => {
            const stored = options[index];
            return (
              stored !== undefined &&
              o.id === stored.id &&
              o.label === stored.label &&
              o.color === stored.color &&
              o.retired === stored.retired
            );
          });
          if (!same) {
            const before = new Map(options.map((o) => [o.id, o.retired]));
            const ids = await newIds(trx, body.options.length - sent.length);
            let made = 0;
            options = body.options.map((o) => ({
              id: o.id ?? ids[made++] ?? '',
              label: o.label,
              color: o.color,
              retired: o.retired,
            }));
            // Ids only (decision 26): the options added, retired or restored; a rename or a recolour is in `fields` alone.
            optionIds = options.filter((o) => before.get(o.id) !== o.retired).map((o) => o.id);
            fields.push('options');
          }
        }
        if (fields.length === 0) return { field, change: null };
        const changed = await trx
          .updateTable('custom_field')
          .set((eb) => ({
            ...(fields.includes('name') ? { name: body.name } : {}),
            ...(fields.includes('options') ? { options: JSON.stringify(options) } : {}),
            version: eb('version', '+', 1),
          }))
          .where('id', '=', field.id)
          .returning(FIELD_COLUMNS)
          .executeTakeFirstOrThrow();
        return {
          field: changed,
          change: {
            action: 'custom_field_changed',
            details: { fields, ...(fields.includes('options') ? { optionIds } : {}) },
          },
        };
      },
      scope,
      key,
    );
  }

  retire(access: Access, fieldId: string, version: number): Promise<CustomField> {
    return this.retiring(access, fieldId, version, true);
  }

  restore(access: Access, fieldId: string, version: number): Promise<CustomField> {
    return this.retiring(access, fieldId, version, false);
  }

  private retiring(
    access: Access,
    fieldId: string,
    version: number,
    retire: boolean,
  ): Promise<CustomField> {
    const change: AuditChange = retire
      ? { action: 'custom_field_retired', details: {} }
      : { action: 'custom_field_restored', details: {} };
    return this.command(access, fieldId, version, change, async (trx, orgId, field) => {
      if (!field) throw fieldNotFound();
      if ((field.retired_at !== null) === retire) return { field, change: null }; // already so: nothing written
      if (!retire) await nameFree(trx, orgId, field.name, field.id);
      const changed = await trx
        .updateTable('custom_field')
        .set((eb) => ({
          retired_at: retire ? sql<Date>`now()` : null,
          version: eb('version', '+', 1),
        }))
        .where('id', '=', field.id)
        .returning(FIELD_COLUMNS)
        .executeTakeFirstOrThrow();
      return { field: changed, change };
    });
  }

  // One field command (decision 18, the lock order of Global Constraints): the organisation row for share, the caller's live bindings and an ability from them, defineFields or a recorded 403, then the field row FOR UPDATE and its version, then the work and its entry in the same transaction.
  // From the board (`scope` 'board'): the board row FOR UPDATE and `plan` on it in place of `defineFields` (a recorded 403 names the board), 409 on an archived board; the field must be shown in Ideas (else 404), in no other project (else 409 `field_shared`) and, from a project's own Ideas, in no project the caller does not read (else 404); the answer is the field as the board reads it.
  private command<S extends Scope = 'organisation'>(
    access: Access,
    fieldId: string | null,
    version: number | null,
    refused: AuditChange,
    work: (
      trx: Transaction<DB>,
      orgId: string,
      field: FieldRow | undefined,
      board: { id: string } | null,
    ) => Promise<Done>,
    scope?: S,
    key?: string,
  ): Promise<S extends 'board' ? BoardField : CustomField> {
    return this.audit
      .refusals(() =>
        this.db.transaction().execute(async (trx) => {
          // For share only: field commands do not wait for each other here. Two creates, renames or a restore racing a create can both pass nameFree; the second then meets custom_field_active_name, answered 422 taken below.
          const org = await trx
            .selectFrom('organisation')
            .select('id')
            .forShare()
            .executeTakeFirstOrThrow();
          const board =
            scope === 'board'
              ? await lockBoardFor(
                  trx,
                  access,
                  'update',
                  refused,
                  key === undefined ? undefined : await ideasBoardAt(trx, access, key),
                )
              : null;
          if (
            !board &&
            !allowed(
              defineAbilityFor(access.caller, await liveBindings(trx, access.caller.userId)),
              'defineFields',
              subject('Organisation', { id: org.id }),
            )
          ) {
            // A target names a row: an id that names no field of the organisation is recorded without one (a plain read, no lock; the answer is the same 403).
            const target =
              fieldId !== null &&
              (await trx
                .selectFrom('custom_field')
                .select('id')
                .where('id', '=', fieldId)
                .where('org_id', '=', org.id)
                .executeTakeFirst())
                ? { target: { type: 'custom_field' as const, id: fieldId } }
                : {};
            throw new Denied({
              ...refused,
              outcome: 'denied',
              ...byCaller(access.caller),
              ...target,
            });
          }
          const field =
            fieldId === null
              ? undefined
              : await trx
                  .selectFrom('custom_field')
                  .select(FIELD_COLUMNS)
                  .where('id', '=', fieldId)
                  .where('org_id', '=', org.id)
                  .forUpdate()
                  .executeTakeFirst();
          if (fieldId !== null && !field) throw fieldNotFound();
          if (board && field) {
            // The organisation's own Ideas shares its template fields with every project's Ideas and keeps changing them; a project's own Ideas leaves them to it. Another project's own Ideas never counts (Ideas per project design, "Fields"; leak 4: no board's people learn that some project's Ideas uses a field). The organisation's sentence only for a reader of the organisation's Ideas.
            const shown = await trx
              .selectFrom('custom_field_project as s')
              .select([
                sql<boolean>`exists (select from custom_field_project o
                  where o.field_id = s.field_id and o.project_id <> s.project_id
                    and o.project_id not in (select id from project where kind = 'ideas' and parent_id is not null))`.as(
                  'shared',
                ),
                sql<boolean>`exists (select from custom_field_project o
                  where o.field_id = s.field_id
                    and o.project_id in (select id from project where kind = 'ideas' and parent_id is null)
                    and o.project_id in (${visibleProjectIds(trx, access)}))`.as('organisations'),
                sql<boolean>`exists (select from custom_field_project o
                  where o.field_id = s.field_id
                    and o.project_id not in (${visibleProjectIds(trx, access)}))`.as('hidden'),
              ])
              .where('s.project_id', '=', board.id)
              .where('s.field_id', '=', field.id)
              .where('s.enabled', '=', true)
              .executeTakeFirst();
            if (!shown || field.retired_at !== null) throw fieldNotFound();
            // ponytail: an Admin switching the field on elsewhere at this moment locks that project, not this field, so the two can both commit; lock the field in setField if that ever matters.
            if (shown.shared) throw fieldShared(board.parentId !== null && shown.organisations);
            // Set up in a project the caller does not read (security review A2-3): that board's field, answered as no field at all, naming no project. After `shared`, so a field shared with the organisation's Ideas answers as before; the organisation's own Ideas keeps changing the template fields every project's Ideas shares, private ones' too.
            if (board.parentId !== null && shown.hidden) throw fieldNotFound();
          }
          if (field && version !== null && version !== field.version)
            throw apiError(409, 'version_conflict', 'This field has changed since you loaded it.', {
              version: field.version,
            });
          const done = await work(trx, org.id, field, board);
          if (done.change !== null)
            await this.audit.record(
              {
                ...done.change,
                outcome: 'success',
                ...byCaller(access.caller),
                target: { type: 'custom_field', id: done.field.id },
              },
              trx,
            );
          if (!board)
            return toCustomField(done.field) as S extends 'board' ? BoardField : CustomField;
          const answer = (await boardFieldsOf(trx, board.id)).find((f) => f.id === done.field.id);
          if (!answer) throw fieldNotFound(); // never: the field was just shown in Ideas
          return answer as S extends 'board' ? BoardField : CustomField;
        }),
      )
      .catch((error: unknown) => {
        // The unique index is nameFree's backstop under a race (above): the same answer nameFree gives.
        if (isUniqueViolation(error, 'custom_field_active_name'))
          throw validationFailed({ name: 'taken' });
        throw error;
      });
  }
}

// The work of a create, from Organisation settings or from the board: the field's rules, then the insert.
function creating(body: CreateField, userId: string): FieldWork {
  return async (trx, orgId) => {
    const options = body.options ?? [];
    if (options.length > 0 && !SELECTS.has(body.type))
      throw validationFailed({ options: 'invalid_value' });
    await nameFree(trx, orgId, body.name, null);
    await checkLabels(trx, options);
    return {
      field: await insertField(trx, orgId, body, userId),
      change: { action: 'custom_field_created', details: { type: body.type } },
    };
  };
}

// The one insert of a field, last in the organisation's order, its option ids made by the database: `create` above after its checks, and the Ideas template in its project's transaction (Ideas design, "Names": it picks a free name first).
export async function insertField(
  trx: Kysely<DB>,
  orgId: string,
  body: CreateField,
  createdBy: string,
): Promise<FieldRow> {
  const options = body.options ?? [];
  // Two creates racing may read the same max: harmless, the order is (position, id).
  const { next } = await trx
    .selectFrom('custom_field')
    .select(sql<number>`coalesce(max(position), -1) + 1`.as('next'))
    .where('org_id', '=', orgId)
    .executeTakeFirstOrThrow();
  const ids = await newIds(trx, options.length);
  return trx
    .insertInto('custom_field')
    .values({
      org_id: orgId,
      name: body.name,
      type: body.type,
      options: JSON.stringify(
        options.map((o, index): FieldOption => ({
          id: ids[index] ?? '',
          label: o.label,
          color: o.color,
          retired: false,
        })),
      ),
      position: next,
      created_by: createdBy,
    })
    .returning(FIELD_COLUMNS)
    .executeTakeFirstOrThrow();
}

// A name no active field of the organisation has, for a field the Ideas template makes: the name itself, else "<name> (Ideas)", then "<name> (Ideas 2)" on (Ideas design, "Names"). Compared as the unique index compares.
export async function freeFieldName(trx: Kysely<DB>, orgId: string, name: string): Promise<string> {
  for (let n = 0; ; n += 1) {
    const candidate = n === 0 ? name : n === 1 ? `${name} (Ideas)` : `${name} (Ideas ${n})`;
    const clash = await trx
      .selectFrom('custom_field')
      .select('id')
      .where('org_id', '=', orgId)
      .where('retired_at', 'is', null)
      .where(sql<SqlBool>`lower(name) = lower(${candidate})`)
      .executeTakeFirst();
    if (!clash) return candidate;
  }
}

// The database makes the ids (Node has no UUIDv7), all in one statement.
async function newIds(trx: Kysely<DB>, count: number): Promise<string[]> {
  if (count === 0) return [];
  const { rows } = await sql<{
    id: string;
  }>`select uuidv7() as id from generate_series(1, ${count}::int)`.execute(trx);
  return rows.map((row) => row.id);
}

// A name no other active field of the organisation has, compared as the unique index compares it.
async function nameFree(
  trx: Kysely<DB>,
  orgId: string,
  name: string,
  exceptId: string | null,
): Promise<void> {
  const clash = await trx
    .selectFrom('custom_field')
    .select('id')
    .where('org_id', '=', orgId)
    .where('retired_at', 'is', null)
    .where('id', 'is distinct from', exceptId)
    .where(sql<SqlBool>`lower(name) = lower(${name})`)
    .executeTakeFirst();
  if (clash) throw validationFailed({ name: 'taken' });
}

// Each active label once, case-insensitively (decision 12), compared as field names are: by PostgreSQL's lower(), not JavaScript's (which lowers a final Σ to ς).
async function checkLabels(trx: Kysely<DB>, options: readonly { label: string }[]): Promise<void> {
  if (options.length < 2) return;
  const labels = options.map((o) => o.label);
  const { rows } = await sql<{
    labels: number;
  }>`select count(distinct lower(label))::int as labels from unnest(${labels}::text[]) as label`.execute(
    trx,
  );
  if (rows[0]?.labels !== labels.length) throw validationFailed({ options: 'taken' });
}
