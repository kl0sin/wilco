import { epicRefSchema, issueSchema } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import { AuditLogService } from '../src/audit/audit-log.service.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import type { ImportedEvent, ImportedIssue } from '../src/import/jira-mapper.js';
import { ImportRefused } from '../src/import/jira-site.js';
import { type ImportRun, IssueImport } from '../src/issues/issue-import.js';
import { placeholderEmail } from '../src/people/placeholder-users.js';
import { auditRows, eventRows, holdingProject, one, rows, TEST_APP_URL } from './support/db.js';
import { createIssue, type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';

const SOURCE = 'jira:jira.example.net';
const RUN_ID = '019aa0c0-0000-7000-8000-0000000000a1';

describe('the import writer', () => {
  let f: Fleet;
  let db: Kysely<DB>;
  let writer: IssueImport;
  let run: ImportRun;
  beforeAll(async () => {
    f = await startFleet();
    db = createDb<DB>(TEST_APP_URL);
    writer = new IssueImport(db, new AuditLogService(db));
  });
  afterAll(async () => {
    await db?.destroy();
    await f?.app.close();
  });
  const issue = (number: number, extra: Partial<ImportedIssue> = {}): ImportedIssue => ({
    externalId: String(10000 + number),
    number,
    title: `Imported ${number}`,
    description: '',
    typeId: f.type('Task').id,
    statusId: f.status('To do').id,
    resolution: null,
    resolvedAt: null,
    priority: 'medium',
    labels: [],
    size: null,
    reporterId: f.anna.userId,
    assigneeId: null,
    createdAt: '2026-02-23T08:00:00.000Z',
    updatedAt: '2026-02-23T08:00:00.000Z',
    ...extra,
  });
  const created = (number: number): ImportedEvent => ({
    externalId: `${10000 + number}:created`,
    request: `${10000 + number}:created`,
    occurredAt: '2026-02-23T08:00:00.000Z',
    actorId: f.anna.userId,
    kind: 'created',
    field: null,
    oldValue: null,
    newValue: null,
    oldDisplay: null,
    newDisplay: null,
    meta: {},
  });
  const change = (
    number: number,
    history: string,
    index: number,
    extra: Partial<ImportedEvent>,
  ): ImportedEvent => ({
    ...created(number),
    externalId: `${history}:${index}`,
    request: history,
    kind: 'field_changed',
    occurredAt: '2026-02-24T10:00:00.000Z',
    ...extra,
  });

  it('refuses an unknown person, and a person who cannot administer the project, recording the second', async () => {
    const begin = (asEmail: string) =>
      writer.begin({ projectKey: 'FLT', asEmail, runId: RUN_ID, source: SOURCE, replay: false });
    await expect(begin('nobody@example.com')).rejects.toThrow(
      new ImportRefused('--as: no active person with that email can administer FLT.'),
    );
    await expect(begin('piotr@example.com')).rejects.toThrow(
      new ImportRefused('--as: no active person with that email can administer FLT.'),
    );
    expect(await auditRows('jira_imported')).toEqual([
      expect.objectContaining({ actor_id: f.piotr.userId, outcome: 'denied', via: 'import' }),
    ]);
    await expect(
      writer.begin({
        projectKey: 'HRB',
        asEmail: 'anna@example.com',
        runId: RUN_ID,
        source: SOURCE,
        replay: false,
      }),
    ).rejects.toThrow(
      new ImportRefused('There is no project HRB in wilco: create it from a template first.'),
    );
  });

  it('refuses a customer and an enabled placeholder without an entry, and reads the email in any case', async () => {
    const begin = (asEmail: string) =>
      writer.begin({ projectKey: 'FLT', asEmail, runId: RUN_ID, source: SOURCE, replay: false });
    const entries = (await auditRows('jira_imported')).length;
    await rows(sql`update "user" set kind = 'customer' where id = ${f.anna.userId}`);
    try {
      await expect(begin('anna@example.com')).rejects.toThrow(ImportRefused);
    } finally {
      await rows(sql`update "user" set kind = 'internal' where id = ${f.anna.userId}`);
    }
    const placeholder = placeholderEmail(SOURCE, '712020:0000-placeholder');
    await rows(
      sql`insert into "user" (name, email, kind) values ('Jan S.', ${placeholder}, 'internal')`,
    );
    await expect(begin(placeholder)).rejects.toThrow(ImportRefused);
    expect(await auditRows('jira_imported')).toHaveLength(entries);
    expect((await begin('ANNA@Example.COM')).actorId).toBe(f.anna.userId);
  });

  // The global lock order is the project, then the person, then the bindings: begin waiting on the project must hold neither, or a member command holding the project and waiting on them deadlocks with it.
  it('locks the project before the person and the bindings', async () => {
    let held: unknown = null;
    const started = await holdingProject(
      async (trx) => {
        // `nowait` fails at once on a row begin holds; caught, so the holder still commits and begin goes on.
        await sql`savepoint probe`.execute(trx);
        try {
          await sql`select 1 from "user" where id = ${f.anna.userId} for update nowait`.execute(
            trx,
          );
          await sql`select 1 from role_binding where principal_id = ${f.anna.userId} for update nowait`.execute(
            trx,
          );
        } catch (error) {
          held = error;
          await sql`rollback to savepoint probe`.execute(trx);
        }
      },
      () =>
        writer.begin({
          projectKey: 'FLT',
          asEmail: 'anna@example.com',
          runId: RUN_ID,
          source: SOURCE,
          replay: false,
        }),
    );
    expect(held).toBeNull();
    expect(started.actorId).toBe(f.anna.userId);
  });

  it('sets the import lock and hands over the project shape', async () => {
    run = await writer.begin({
      projectKey: 'FLT',
      asEmail: 'anna@example.com',
      runId: RUN_ID,
      source: SOURCE,
      replay: false,
    });
    expect(run).toEqual({
      runId: RUN_ID,
      source: SOURCE,
      replay: false,
      project: { id: f.fleet.id, key: 'FLT' },
      actorId: f.anna.userId,
    });
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: true });
    expect((await writer.shape(run)).statuses.map((s) => s.name)).toEqual(
      f.fleet.statuses.map((s) => s.name),
    );
  });

  it('keeps the original time, one request per Jira change, and no names', async () => {
    const result = await writer.write(run, issue(7, { createdAt: '2026-03-02T09:14:05.123Z' }), [
      { ...created(7), occurredAt: '2026-03-02T09:14:05.123Z' },
      change(7, '10201', 0, {
        kind: 'transitioned',
        field: 'status',
        oldValue: f.status('To do').id,
        newValue: f.status('In progress').id,
        oldDisplay: 'To do',
        newDisplay: 'In progress',
        occurredAt: '2026-03-02T09:30:00.500Z',
      }),
      change(7, '10201', 1, {
        field: 'assignee',
        oldValue: null,
        newValue: f.piotr.userId,
        occurredAt: '2026-03-02T09:30:00.500Z',
      }),
      change(7, '10202', 0, {
        field: 'size',
        oldValue: null,
        newValue: null,
        newDisplay: '3',
        occurredAt: '2026-03-03T11:47:18.442Z',
      }),
    ]);
    expect(result).toEqual({ issue: true, events: 4, existed: false });
    const [row] = await rows(
      sql<{
        id: string;
        number: number;
        created_via: string;
        created_at: Date;
        version: number;
      }>`select id, number, created_via, created_at, version from issue where external_id = '10007'`,
    );
    expect(row).toMatchObject({
      number: 7,
      created_via: 'import',
      created_at: new Date('2026-03-02T09:14:05.123Z'),
      version: 1,
    });
    const events = await eventRows(row?.id);
    expect(
      events.map((e) => [
        e.occurred_at.toISOString(),
        e.via,
        e.actor_kind,
        e.credential_kind,
        e.source,
        e.external_id,
      ]),
    ).toEqual([
      ['2026-03-02T09:14:05.123Z', 'import', 'user', null, SOURCE, '10007:created'],
      ['2026-03-02T09:30:00.500Z', 'import', 'user', null, SOURCE, '10201:0'],
      ['2026-03-02T09:30:00.500Z', 'import', 'user', null, SOURCE, '10201:1'],
      ['2026-03-03T11:47:18.442Z', 'import', 'user', null, SOURCE, '10202:0'],
    ]);
    expect(events[1]?.request_id).toBe(events[2]?.request_id);
    expect(new Set(events.map((e) => e.request_id)).size).toBe(3);
    expect(events.every((e) => e.recorded_at > e.occurred_at)).toBe(true);
    expect(events[3]).toMatchObject({ old_value: null, new_value: null, new_display: '3' });
  });

  it('writes an issue and its history once, however often it is given', async () => {
    const before = await eventRows();
    const again = await writer.write(run, issue(7, { title: 'Changed in Jira since' }), [
      created(7),
      change(7, '10201', 0, { field: 'title' }),
    ]);
    expect(again).toEqual({ issue: false, events: 0, existed: true });
    expect(await eventRows()).toEqual(before);
    const appended = await writer.write(run, issue(7), [
      change(7, '10207', 0, {
        field: 'title',
        oldValue: 'a',
        newValue: 'b',
        oldDisplay: 'a',
        newDisplay: 'b',
      }),
    ]);
    expect(appended).toEqual({ issue: false, events: 1, existed: true });
    expect(
      await one(sql<{ title: string }>`select title from issue where external_id = '10007'`),
    ).toEqual({ title: 'Imported 7' });
  });

  it('moves the counter above the highest number and keeps ranks in key order', async () => {
    await writer.write(run, issue(2), [created(2)]);
    await writer.write(run, issue(9), [created(9)]);
    expect(
      await one(sql<{ n: number }>`select next_issue_number as n from project where key = 'FLT'`),
    ).toEqual({ n: 10 });
    const ranked = await rows(
      sql<{
        number: number;
      }>`select number from issue where project_id = ${f.fleet.id} order by rank`,
    );
    expect(ranked.map((r) => r.number)).toEqual([7, 2, 9]); // in the order written, which the command makes key order
  });

  it('writes each label once', async () => {
    await writer.write(run, issue(8, { labels: ['berth', 'sync', 'berth'] }), [created(8)]);
    expect(
      await one(sql<{ labels: string[] }>`select labels from issue where external_id = '10008'`),
    ).toEqual({ labels: ['berth', 'sync'] });
  });

  it("keeps a resolution only with a resolved time, and only this project's statuses and types", async () => {
    await writer.write(
      run,
      issue(11, {
        statusId: f.status('Closed').id,
        resolution: "Won't do",
        resolvedAt: '2026-03-01T15:00:00.000Z',
      }),
      [created(11)],
    );
    expect(
      await one(
        sql<{
          resolution: string;
          resolved_at: Date;
        }>`select resolution, resolved_at from issue where external_id = '10011'`,
      ),
    ).toEqual({ resolution: "Won't do", resolved_at: new Date('2026-03-01T15:00:00.000Z') });
    await expect(
      writer.write(run, issue(12, { resolution: 'Duplicate' }), [created(12)]),
    ).rejects.toThrow(/violates check constraint/);
    await expect(
      writer.write(run, issue(13, { statusId: '019aa0c0-0000-7000-8000-0000000000ff' }), [
        created(13),
      ]),
    ).rejects.toThrow(/violates foreign key constraint/);
    expect(await rows(sql`select 1 from issue where number in (12, 13)`)).toEqual([]);
    expect(
      await rows(
        sql`select 1 from issue_event where external_id in ('10012:created', '10013:created')`,
      ),
    ).toEqual([]);
  });

  // Epics design, "The trial import": an epic-level issue gets a colour by the create's rule, in insert order; a done epic holds none. No parent is written.
  it('gives each imported epic a colour by the rule, in insert order, and no parent', async () => {
    const epicType = f.type('Epic').id;
    await writer.write(run, issue(21, { typeId: epicType }), [created(21)]);
    await writer.write(
      run,
      issue(22, {
        typeId: epicType,
        statusId: f.status('Closed').id,
        resolution: "Won't do",
        resolvedAt: '2026-03-01T15:00:00.000Z',
      }),
      [created(22)],
    );
    await writer.write(run, issue(23, { typeId: epicType }), [created(23)]);
    await writer.write(run, issue(24), [created(24)]);
    expect(
      await rows(
        sql<{
          number: number;
          epic_color: string | null;
          parent_id: string | null;
        }>`select number, epic_color, parent_id from issue where number between 21 and 24 and project_id = ${f.fleet.id} order by number`,
      ),
    ).toEqual([
      { number: 21, epic_color: 'indigo', parent_id: null },
      { number: 22, epic_color: 'violet', parent_id: null },
      { number: 23, epic_color: 'violet', parent_id: null },
      { number: 24, epic_color: null, parent_id: null },
    ]);
  });

  it('records the run with counts only, and opens the project again', async () => {
    await writer.finish(run, 'success', { issues: 4, events: 7, placeholders: 0, unmapped: 1 });
    const [entry] = (await auditRows('jira_imported')).filter((e) => e.outcome === 'success');
    expect(entry).toMatchObject({
      actor_id: f.anna.userId,
      actor_kind: 'user',
      via: 'import',
      credential_kind: null,
      credential_id: null,
      target_type: 'project',
      target_id: f.fleet.id,
      request_id: RUN_ID,
      details: { runId: RUN_ID, replay: false, issues: 4, events: 7, placeholders: 0, unmapped: 1 },
    });
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
    // Open again: an imported Task given the imported epic reads it as a whole tag, its colour the import's.
    const anna = client(f.app, f.anna);
    await anna.post('/projects/FLT/order', { keys: ['FLT-24'], parent: 'FLT-21' }).expect(200);
    const child = issueSchema.parse((await anna.get('/issues/FLT-24').expect(200)).body);
    expect(epicRefSchema.parse(child.parent)).toEqual({
      key: 'FLT-21',
      title: expect.any(String),
      color: 'indigo',
    });
  });

  it('refuses a project holding issues imported from another site', async () => {
    await expect(
      writer.begin({
        projectKey: 'FLT',
        asEmail: 'anna@example.com',
        runId: RUN_ID,
        source: 'jira:other.example.net',
        replay: true,
      }),
    ).rejects.toThrow(
      new ImportRefused(
        'FLT has issues that were not imported from this Jira site: the trial imports only into a project whose issues all came from it.',
      ),
    );
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  });

  it('refuses a project with issues that were not imported', async () => {
    await createIssue(f, { title: 'Made in wilco' });
    await expect(
      writer.begin({
        projectKey: 'FLT',
        asEmail: 'anna@example.com',
        runId: RUN_ID,
        source: SOURCE,
        replay: true,
      }),
    ).rejects.toThrow(
      new ImportRefused(
        'FLT has issues that were not imported from this Jira site: the trial imports only into a project whose issues all came from it.',
      ),
    );
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: false });
  });

  it('leaves the project locked after a failed run, and records the failure', async () => {
    await rows(sql`update project set importing_since = now() where key = 'FLT'`);
    await writer.finish({ ...run, runId: '019aa0c0-0000-7000-8000-0000000000a2' }, 'failed', {
      issues: 1,
      events: 1,
      placeholders: 0,
      unmapped: 0,
    });
    expect(
      await one(
        sql<{
          locked: boolean;
        }>`select importing_since is not null as locked from project where key = 'FLT'`,
      ),
    ).toEqual({ locked: true });
    expect((await auditRows('jira_imported')).at(-1)).toMatchObject({ outcome: 'failed' });
  });

  // Jira keeps an issue's id when it moves it to another project, and every project of one site shares the source (review finding).
  it('never writes into one project an issue imported into another, and says so', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'HRB', name: 'Harbour', template: 'software' })
      .expect(201);
    const harbour = await writer.begin({
      projectKey: 'HRB',
      asEmail: 'anna@example.com',
      runId: RUN_ID,
      source: SOURCE,
      replay: false,
    });
    const shape = await writer.shape(harbour);
    const before = await eventRows();
    const moved = issue(3, {
      externalId: '10007',
      typeId: shape.types[0]?.id ?? '',
      statusId: shape.statuses[0]?.id ?? '',
    });
    expect(
      await writer.write(harbour, moved, [
        created(7),
        change(7, '10299', 0, { field: 'title', oldValue: 'a', newValue: 'b' }),
      ]),
    ).toEqual({ elsewhere: true });
    expect(await eventRows()).toEqual(before);
    expect(await rows(sql`select 1 from issue where project_id = ${harbour.project.id}`)).toEqual(
      [],
    );
  });

  // Milestone 7 in the tree (milestone 4's Task 0): a retired status or type takes no issue, and an archived project takes no import.
  it('maps onto active statuses and types only, and refuses an archived project at the start and under the lock', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'ARC', name: 'Archive', template: 'software' })
      .expect(201);
    await rows(
      sql`update status set retired_at = now() where name = 'Reopened' and project_id = (select id from project where key = 'ARC')`,
    );
    await rows(
      sql`update issue_type set retired_at = now() where name = 'Bug' and project_id = (select id from project where key = 'ARC')`,
    );
    const begin = () =>
      writer.begin({
        projectKey: 'ARC',
        asEmail: 'anna@example.com',
        runId: RUN_ID,
        source: SOURCE,
        replay: false,
      });
    const archive = await begin();
    const shape = await writer.shape(archive);
    expect(shape.statuses.map((s) => s.name)).not.toContain('Reopened');
    expect(shape.types.map((t) => t.name)).toEqual(['Task', 'Epic']);

    // Archived by hand while the run holds the lock open: milestone 7 refuses that, the writer checks it anyway.
    await rows(sql`update project set archived_at = now() where key = 'ARC'`);
    const before = await eventRows();
    await expect(
      writer.write(
        archive,
        issue(1, { typeId: shape.types[0]?.id ?? '', statusId: shape.statuses[0]?.id ?? '' }),
        [created(1)],
      ),
    ).rejects.toThrow(new ImportRefused('ARC is archived in wilco.'));
    expect(await eventRows()).toEqual(before);
    expect(await rows(sql`select 1 from issue where project_id = ${archive.project.id}`)).toEqual(
      [],
    );
    await expect(begin()).rejects.toThrow(new ImportRefused('ARC is archived in wilco.'));
  });
});
