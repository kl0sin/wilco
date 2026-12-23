import { request as httpRequest, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Client } from '@modelcontextprotocol/client';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'kysely';
import request from 'supertest';
import { AuditLogService } from '../src/audit/audit-log.service.js';
import { createDb } from '../src/db/create-db.js';
import type { DB } from '../src/db/db.types.js';
import { IssueImport } from '../src/issues/issue-import.js';
import { LISTENER_NAME } from '../src/live/live-hub.js';
import { signInAs } from './support/auth.js';
import { startApp } from './support/env.js';
import { auditRows, one, rows, TEST_APP_URL, TEST_MIGRATION_URL } from './support/db.js';
import {
  board,
  createIssue,
  day,
  type Fleet,
  moveCard,
  place,
  planSprint,
  startFleet,
} from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

type Event = { event: string; data: Record<string, unknown> };

// A stream of GET /api/v1/live read as it comes, with node:http (supertest waits for the end).
class Stream {
  readonly events: Event[] = [];
  ended = false;
  private buffer = '';
  status = 0;
  headers: IncomingMessage['headers'] = {};
  private response: IncomingMessage | null = null;

  static open(app: INestApplication, who: Person | { bearer: string }): Promise<Stream> {
    const stream = new Stream();
    const { port } = app.getHttpServer().address() as AddressInfo;
    return new Promise((resolve, reject) => {
      const sent = httpRequest(
        {
          host: '127.0.0.1',
          port,
          path: '/api/v1/live',
          headers:
            'bearer' in who ? { Authorization: `Bearer ${who.bearer}` } : { Cookie: who.cookie },
        },
        (response) => {
          stream.response = response;
          stream.status = response.statusCode ?? 0;
          stream.headers = response.headers;
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => stream.take(chunk));
          response.on('end', () => (stream.ended = true));
          response.on('close', () => (stream.ended = true));
          resolve(stream);
        },
      );
      sent.on('error', reject);
      sent.end();
    });
  }

  private take(chunk: string): void {
    this.buffer += chunk;
    let at: number;
    while ((at = this.buffer.indexOf('\n\n')) >= 0) {
      const block = this.buffer.slice(0, at);
      this.buffer = this.buffer.slice(at + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) this.events.push({ event, data: JSON.parse(data) });
    }
  }

  nudges(): Event['data'][] {
    return this.events.filter((e) => e.event === 'nudge').map((e) => e.data);
  }

  // Waits until a nudge for `project` arrives (after the `from`-th event), and answers it.
  async next(project: string, from = 0): Promise<Event['data']> {
    let found: Event['data'] | undefined;
    await vi.waitFor(
      () => {
        found = this.events
          .slice(from)
          .find((e) => e.event === 'nudge' && e.data.project === project)?.data;
        if (!found) throw new Error(`No nudge for ${project} yet.`);
      },
      { timeout: 5000, interval: 20 },
    );
    return found as Event['data'];
  }

  // Waits until a nudge names `key`: everything written before it has been heard.
  async heard(key: string): Promise<void> {
    await vi.waitFor(
      () => {
        if (!this.nudges().some((n) => (n.keys as string[] | undefined)?.includes(key)))
          throw new Error(`${key} not heard yet.`);
      },
      { timeout: 5000, interval: 20 },
    );
  }

  close(): void {
    this.response?.destroy();
  }

  // The id `ready` gave this stream: a page names it when it says which issue it shows.
  get id(): string {
    return String(this.events[0]?.data.stream);
  }

  // Waits until a `presence` event names `key` after the `from`-th event.
  async presence(key: string, from: number): Promise<void> {
    await vi.waitFor(
      () => {
        if (!this.events.slice(from).some((e) => e.event === 'presence' && e.data.key === key))
          throw new Error(`No presence for ${key} yet.`);
      },
      { timeout: 5000, interval: 20 },
    );
  }
}

describe('live updates', () => {
  let f: Fleet;
  let anna: Stream;
  const streams: Stream[] = [];
  const open = async (who: Person) => {
    const stream = await Stream.open(f.app, who);
    streams.push(stream);
    await vi.waitFor(() => expect(stream.events[0]?.event).toBe('ready'), { timeout: 5000 });
    return stream;
  };
  // Everything written so far reached `stream`: a write in DPF (which every stream here may read) is heard after it, as NOTIFYs come in commit order.
  let marker = 0;
  const settle = async (stream: Stream) => {
    const from = stream.events.length;
    const { key } = await createDpf(`Marker ${++marker}`);
    const heard = await stream.next('DPF', from);
    expect(heard).toEqual({ project: 'DPF', keys: [key] });
    return stream.events.slice(from).filter((e) => e !== undefined);
  };
  const createDpf = async (title: string) =>
    (await client(f.app, f.anna).post('/projects/DPF/issues', { title }).expect(201)).body as {
      key: string;
      id: string;
    };

  beforeAll(async () => {
    f = await startFleet();
    await client(f.app, f.anna)
      .post('/projects', { key: 'DPF', name: 'Depot floor', template: 'software' })
      .expect(201);
    anna = await open(f.anna);
  });
  afterAll(async () => {
    for (const stream of streams) stream.close();
    await f?.app.close();
  });

  it('pins the search path of its trigger functions', async () => {
    expect(
      await rows(
        sql`select proname, proconfig from pg_proc where proname like 'live\\_%' order by proname`,
      ),
    ).toEqual([
      { proname: 'live_access', proconfig: ['search_path=pg_catalog'] },
      { proname: 'live_issue_event', proconfig: ['search_path=pg_catalog'] },
      { proname: 'live_sprint', proconfig: ['search_path=pg_catalog'] },
    ]);
  });

  it('answers a session with an event stream that starts with ready', () => {
    expect(anna.status).toBe(200);
    expect(anna.headers['content-type']).toBe('text/event-stream; charset=utf-8');
    expect(anna.headers['cache-control']).toBe('no-store, no-transform');
    expect(anna.headers['x-accel-buffering']).toBe('no');
    expect(anna.events[0]).toEqual({ event: 'ready', data: { stream: expect.any(String) } });
  });

  it('refuses a bearer token and no credentials with 401', async () => {
    const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
    const bearer = await Stream.open(f.app, { bearer: token.secret });
    expect(bearer.status).toBe(401);
    const nobody = await Stream.open(f.app, { cookie: '', userId: '' });
    expect(nobody.status).toBe(401);
  });

  it('names a created issue and a board move over REST', async () => {
    let from = anna.events.length;
    const issue = await createIssue(f, { title: 'Arrival window on the stop card' });
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
    from = anna.events.length;
    await moveCard(f, {
      key: issue.key,
      fromStatusId: f.status('To do').id,
      toStatusId: f.status('In progress').id,
    }).expect(200);
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
  });

  it('names a change made over MCP and a comment', async () => {
    const issue = await createIssue(f, { title: 'Depot gate times' });
    const token = await tokenFor(f.app, f.piotr, { scope: 'issues:write' });
    let mcp: Client | null = null;
    try {
      mcp = await mcpClient(f.app, token.secret, 'modern');
      let from = anna.events.length;
      const updated = await callTool(mcp, 'update_issue', {
        key: issue.key,
        version: 1,
        title: 'Depot gate times after the clock change',
      });
      expect(updated.isError).toBe(false);
      expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
      // The board's re-read says who and over what.
      const card = (await board(f, '?scope=open')).cards.find((c) => c.key === issue.key);
      expect(card?.lastChange).toMatchObject({
        actor: { name: 'Piotr' },
        via: 'mcp',
        clientName: 'wilco-e2e',
      });
      from = anna.events.length;
      await client(f.app, f.piotr)
        .post(`/issues/${issue.key}/comments`, { body: 'Checked with the depot.' })
        .expect(201);
      expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
    } finally {
      await mcp?.close();
    }
  });

  it('names each end of a link across two projects only in its own project', async () => {
    const flt = await createIssue(f, { title: 'Export a shift as CSV' });
    const dpf = await createDpf('Shift export format');
    const from = anna.events.length;
    await client(f.app, f.anna)
      .post(`/issues/${flt.key}/links`, { as: 'relates', other: dpf.key })
      .expect(201);
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [flt.key] });
    expect(await anna.next('DPF', from)).toEqual({ project: 'DPF', keys: [dpf.key] });
  });

  it('names an undo, a delete and a restore', async () => {
    const issue = await createIssue(f, { title: 'Sign-in remembers the depot' });
    const moved = await moveCard(f, {
      key: issue.key,
      fromStatusId: f.status('To do').id,
      toStatusId: f.status('In progress').id,
    }).expect(200);
    const ref = moved.headers['x-request-id'] ?? (moved.body as { move?: string }).move;
    expect(typeof ref).toBe('string');
    let from = anna.events.length;
    await client(f.app, f.anna)
      .post('/projects/FLT/undo', { key: issue.key, move: ref })
      .expect(200);
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
    from = anna.events.length;
    await client(f.app, f.anna).delete(`/issues/${issue.key}`).expect(204);
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
    from = anna.events.length;
    await client(f.app, f.anna).post(`/issues/${issue.key}/restore`).expect(200);
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', keys: [issue.key] });
  });

  it('says nothing of a write that rolled back', async () => {
    const issue = await createIssue(f, { title: 'Rolled back' });
    await anna.heard(issue.key);
    const from = anna.events.length;
    const db = createDb<DB>(TEST_MIGRATION_URL);
    try {
      await expect(
        db.transaction().execute(async (trx) => {
          // A copy of the issue's created row, as any write would add one.
          await sql`insert into issue_event (actor_id, actor_kind, client_name, credential_id, credential_kind, field_key, issue_id, kind, meta, new_display, new_value, old_display, old_value, project_id, request_id, source, via, visibility)
            select actor_id, actor_kind, client_name, credential_id, credential_kind, field_key, issue_id, kind, meta, new_display, new_value, old_display, old_value, project_id, uuidv7(), source, via, visibility
            from issue_event where issue_id = ${issue.id}::uuid limit 1`.execute(trx);
          throw new Error('roll back');
        }),
      ).rejects.toThrow('roll back');
    } finally {
      await db.destroy();
    }
    await settle(anna);
    expect(anna.events.slice(from).filter((e) => e.data.project === 'FLT')).toEqual([]);
  });

  it('sends the whole project for a sprint and for a plan of more than 40 issues', async () => {
    const keys: string[] = [];
    for (let i = 0; i < 41; i++) keys.push((await createIssue(f, { title: `Stop ${i}` })).key);
    await anna.heard(keys.at(-1) ?? '');
    let from = anna.events.length;
    await planSprint(f, { startDate: await day(0), weeks: 2 });
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', all: true });
    from = anna.events.length;
    await place(f, { keys, sprint: 1 });
    expect(await anna.next('FLT', from)).toEqual({ project: 'FLT', all: true });
  });

  it('names an issue an import writes', async () => {
    await client(f.app, f.anna)
      .post('/projects', { key: 'IMP', name: 'Imported', template: 'software' })
      .expect(201);
    const project = await one(
      sql<{
        type: string;
        status: string;
      }>`select (select id from issue_type where project_id = p.id order by position limit 1) as type, (select id from status where project_id = p.id order by position limit 1) as status from project p where key = 'IMP'`,
    );
    const db = createDb<DB>(TEST_APP_URL);
    try {
      const writer = new IssueImport(db, new AuditLogService(db));
      const run = await writer.begin({
        projectKey: 'IMP',
        asEmail: 'anna@example.com',
        runId: '019aa0c0-0000-7000-8000-0000000000a9',
        source: 'jira:jira.example.net',
        replay: false,
      });
      const from = anna.events.length;
      await writer.write(
        run,
        {
          externalId: '10001',
          number: 1,
          title: 'Imported one',
          description: '',
          typeId: project.type,
          statusId: project.status,
          resolution: null,
          resolvedAt: null,
          priority: 'medium',
          labels: [],
          size: null,
          reporterId: f.anna.userId,
          assigneeId: null,
          createdAt: '2026-02-23T08:00:00.000Z',
          updatedAt: '2026-02-23T08:00:00.000Z',
        },
        [
          {
            externalId: '10001:created',
            request: '10001:created',
            occurredAt: '2026-02-23T08:00:00.000Z',
            actorId: f.anna.userId,
            kind: 'created',
            field: null,
            oldValue: null,
            newValue: null,
            oldDisplay: null,
            newDisplay: null,
            meta: {},
          },
        ],
      );
      expect(await anna.next('IMP', from)).toEqual({ project: 'IMP', keys: ['IMP-1'] });
      await writer.finish(run, 'success', { issues: 1, events: 1 } as never);
    } finally {
      await db.destroy();
    }
  });

  describe('presence', () => {
    const here = async (app: INestApplication, who: Person, key: string) =>
      (
        (await client(app, who).get(`/live/presence/${key}`).expect(200)).body as {
          people: { name: string }[];
        }
      ).people.map((p) => p.name);
    const show = (app: INestApplication, who: Person, stream: Stream, key: string) =>
      client(app, who).put(`/live/presence/${key}?stream=${stream.id}`).expect(204);
    const leave = (app: INestApplication, who: Person, stream: Stream, key: string) =>
      client(app, who).delete(`/live/presence/${key}?stream=${stream.id}`).expect(204);

    it('lets two people on one issue see each other, never themselves, and lets go when a page leaves or its stream ends; nothing goes to the audit log', async () => {
      const issue = await createIssue(f, { title: 'Arrival window on the driver’s app' });
      const piotr = await open(f.piotr);
      const audited = (await auditRows()).length;
      let from = piotr.events.length;
      await show(f.app, f.anna, anna, issue.key);
      await piotr.presence(issue.key, from);
      expect(await here(f.app, f.piotr, issue.key)).toEqual(['Anna K.']);
      expect(await here(f.app, f.anna, issue.key)).toEqual([]);

      from = anna.events.length;
      await show(f.app, f.piotr, piotr, issue.key);
      await anna.presence(issue.key, from);
      expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']);
      // Said again after a `ready`: the same person, once.
      await show(f.app, f.anna, anna, issue.key);
      expect(await here(f.app, f.piotr, issue.key)).toEqual(['Anna K.']);

      from = anna.events.length;
      await leave(f.app, f.piotr, piotr, issue.key);
      await anna.presence(issue.key, from);
      expect(await here(f.app, f.anna, issue.key)).toEqual([]);

      await show(f.app, f.piotr, piotr, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']));
      from = anna.events.length;
      piotr.close();
      await anna.presence(issue.key, from);
      expect(await here(f.app, f.anna, issue.key)).toEqual([]);
      await leave(f.app, f.anna, anna, issue.key);
      expect((await auditRows()).length).toBe(audited);
    });

    it('lets the old stream’s entry go when the page says the issue on its new stream (review 2026-12-12)', async () => {
      const issue = await createIssue(f, { title: 'Ferry times on the route sheet' });
      const renewed = await open(f.anna);
      await show(f.app, f.anna, anna, issue.key);
      await vi.waitFor(async () =>
        expect(await here(f.app, f.piotr, issue.key)).toEqual(['Anna K.']),
      );
      await client(f.app, f.anna)
        .put(`/live/presence/${issue.key}?stream=${renewed.id}&was=${anna.id}`)
        .expect(204);
      expect(await here(f.app, f.piotr, issue.key)).toEqual(['Anna K.']);
      await leave(f.app, f.anna, renewed, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.piotr, issue.key)).toEqual([]));
      // Someone else's stream id as `was` ends nothing of theirs.
      const piotr = await open(f.piotr);
      await show(f.app, f.piotr, piotr, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']));
      await client(f.app, f.anna)
        .put(`/live/presence/${issue.key}?stream=${renewed.id}&was=${piotr.id}`)
        .expect(204);
      // NOTIFYs arrive in order: once Anna's leaving is heard, so was that "off".
      await leave(f.app, f.anna, renewed, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.piotr, issue.key)).toEqual([]));
      expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']);
      renewed.close();
      piotr.close();
    });

    it('refuses a token, and a key the reader may not read, which is never told nor seen', async () => {
      const issue = await createIssue(f, { title: 'Depot gate opening hours' });
      const token = await tokenFor(f.app, f.anna, { scope: 'issues:read' });
      await request(f.app.getHttpServer())
        .get(`/api/v1/live/presence/${issue.key}`)
        .set('Authorization', `Bearer ${token.secret}`)
        .expect(401);
      await request(f.app.getHttpServer())
        .put(`/api/v1/live/presence/${issue.key}?stream=${anna.id}`)
        .set('Authorization', `Bearer ${token.secret}`)
        .expect(401);
      await request(f.app.getHttpServer())
        .delete(`/api/v1/live/presence/${issue.key}?stream=${anna.id}`)
        .set('Authorization', `Bearer ${token.secret}`)
        .expect(401);

      await client(f.app, f.anna)
        .patch('/projects/FLT', { version: await f.version(), visibility: 'private' })
        .expect(200);
      try {
        const piotr = await open(f.piotr);
        await client(f.app, f.piotr)
          .put(`/live/presence/${issue.key}?stream=${piotr.id}`)
          .expect(404);
        await client(f.app, f.piotr).get(`/live/presence/${issue.key}`).expect(404);
        const from = piotr.events.length;
        await show(f.app, f.anna, anna, issue.key);
        await settle(piotr);
        expect(piotr.events.slice(from).filter((e) => e.event === 'presence')).toEqual([]);
        expect(await here(f.app, f.anna, issue.key)).toEqual([]);
        await leave(f.app, f.anna, anna, issue.key);
      } finally {
        await client(f.app, f.anna)
          .patch('/projects/FLT', { version: await f.version(), visibility: 'organisation' })
          .expect(200);
      }
    });

    it('lets nobody end someone else’s presence with their stream id, and answers 404 to a key that cannot exist (review 2026-12-12)', async () => {
      const issue = await createIssue(f, { title: 'Loading bay rota' });
      const piotr = await open(f.piotr);
      await show(f.app, f.piotr, piotr, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']));
      // Anna names Piotr's stream: nothing of his goes. Then her own PUT, heard after it on the same channel.
      await leave(f.app, f.anna, piotr, issue.key);
      await show(f.app, f.anna, anna, issue.key);
      await vi.waitFor(async () =>
        expect(await here(f.app, f.piotr, issue.key)).toEqual(['Anna K.']),
      );
      expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']);
      await client(f.app, f.anna)
        .delete(`/live/presence/${'X'.repeat(9000)}?stream=${anna.id}`)
        .expect(404);
      await client(f.app, f.anna).delete(`/live/presence/dsp-1?stream=${anna.id}`).expect(404);
      await leave(f.app, f.anna, anna, issue.key);
      await leave(f.app, f.piotr, piotr, issue.key);
    });

    it('lets go of a person whose project becomes private to them', async () => {
      const issue = await createIssue(f, { title: 'Shift handover note' });
      const piotr = await open(f.piotr);
      await show(f.app, f.piotr, piotr, issue.key);
      await vi.waitFor(async () => expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']));
      const from = anna.events.length;
      await client(f.app, f.anna)
        .patch('/projects/FLT', { version: await f.version(), visibility: 'private' })
        .expect(200);
      try {
        await anna.presence(issue.key, from);
        expect(await here(f.app, f.anna, issue.key)).toEqual([]);
        expect(piotr.ended).toBe(false);
      } finally {
        await client(f.app, f.anna)
          .patch('/projects/FLT', { version: await f.version(), visibility: 'organisation' })
          .expect(200);
      }
    });

    it('leaves a disabled person out of the read while the roster still holds them (minors line 123)', async () => {
      const issue = await createIssue(f, { title: 'Yard check rota' });
      const { id: project } = await one(
        sql<{ id: string }>`select id from project where key = 'FLT'`,
      );
      const from = anna.events.length;
      // Another process's entry: no stream here holds it, so disabling Piotr ends nothing of it before it goes stale.
      const entry = {
        stream: '019b4c00-0000-7000-8000-0000000000aa',
        user: f.piotr.userId,
        key: issue.key,
        project,
        since: Date.now(),
        on: true,
      };
      await rows(sql`select pg_notify('wilco_presence', ${JSON.stringify(entry)})`);
      await anna.presence(issue.key, from);
      expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']);
      await rows(sql`update "user" set disabled_at = now() where id = ${f.piotr.userId}`);
      try {
        expect(await here(f.app, f.anna, issue.key)).toEqual([]);
      } finally {
        await rows(sql`update "user" set disabled_at = null where id = ${f.piotr.userId}`);
        await rows(
          sql`select pg_notify('wilco_presence', ${JSON.stringify({ ...entry, on: false })})`,
        );
      }
    });

    it('is shared by two API processes: a stream on one, its PUT and the read on the other', async () => {
      const issue = await createIssue(f, { title: 'Two processes, one roster' });
      const second = await startApp();
      try {
        const piotr = await Stream.open(second, f.piotr);
        streams.push(piotr);
        await vi.waitFor(() => expect(piotr.events[0]?.event).toBe('ready'), { timeout: 5000 });
        // The second process listens once its connection is up; nudges before that are not its.
        await vi.waitFor(
          async () => {
            await createDpf('Second listens');
            expect(piotr.nudges().length).toBeGreaterThan(0);
          },
          { timeout: 5000, interval: 200 },
        );
        const from = anna.events.length;
        await show(f.app, f.piotr, piotr, issue.key);
        await anna.presence(issue.key, from);
        expect(await here(f.app, f.anna, issue.key)).toEqual(['Piotr']);
        expect(await here(second, f.anna, issue.key)).toEqual(['Piotr']);
        const after = anna.events.length;
        piotr.close();
        await anna.presence(issue.key, after);
        expect(await here(f.app, f.anna, issue.key)).toEqual([]);
      } finally {
        await second.close();
      }
    });
  });

  it('stops telling a Member of a project made private while their stream is open (review 2026-12-11)', async () => {
    const piotr = await open(f.piotr);
    const from = piotr.events.length;
    const seen = await createIssue(f, { title: 'Piotr hears this' });
    expect(await piotr.next('FLT', from)).toEqual({ project: 'FLT', keys: [seen.key] });

    await client(f.app, f.anna)
      .patch('/projects/FLT', { version: await f.version(), visibility: 'private' })
      .expect(200);
    const after = piotr.events.length;
    await createIssue(f, { title: 'Hidden from Piotr now' });
    await settle(piotr);
    expect(piotr.events.slice(after).filter((e) => e.data.project === 'FLT')).toEqual([]);
    await client(f.app, f.anna)
      .patch('/projects/FLT', { version: await f.version(), visibility: 'organisation' })
      .expect(200);
  });

  it('tells a Member nothing of a private project until they are bound to it, and nothing after the binding goes', async () => {
    const version = await f.version();
    await client(f.app, f.anna)
      .patch('/projects/FLT', { version, visibility: 'private' })
      .expect(200);
    const piotr = await open(f.piotr);
    const write = (title: string) => createIssue(f, { title });
    await write('Hidden from Piotr');
    expect((await settle(piotr)).filter((e) => e.data.project === 'FLT')).toEqual([]);

    await client(f.app, f.anna)
      .put(`/projects/FLT/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    const from = piotr.events.length;
    const seen = await write('Piotr sees this');
    expect(await piotr.next('FLT', from)).toEqual({ project: 'FLT', keys: [seen.key] });

    await client(f.app, f.anna).delete(`/projects/FLT/members/${f.piotr.userId}`).expect(204);
    const after = piotr.events.length;
    await write('Hidden again');
    await settle(piotr);
    expect(piotr.events.slice(after).filter((e) => e.data.project === 'FLT')).toEqual([]);
  });

  it('ends the stream of a person who is disabled', async () => {
    const ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    const stream = await open(ewa);
    await rows(sql`update "user" set disabled_at = now() where id = ${ewa.userId}::uuid`);
    await vi.waitFor(() => expect(stream.ended).toBe(true), { timeout: 5000 });
  });

  it('tells every stream to read again once it listens again after its connection was cut', async () => {
    const from = anna.events.length;
    await rows(
      sql`select pg_terminate_backend(pid) from pg_stat_activity where application_name = ${LISTENER_NAME} and datname = current_database()`,
      // As the application role: a role may end only its own connections.
      TEST_APP_URL,
    );
    await vi.waitFor(
      () => expect(anna.events.slice(from).map((e) => e.event)).toContain('reread'),
      { timeout: 10_000, interval: 50 },
    );
    // And it hears again.
    await settle(anna);
  });

  it('ends every stream when the app closes', async () => {
    const open = streams.filter((s) => !s.ended && s.status === 200);
    expect(open.length).toBeGreaterThan(0);
    await f.app.close();
    for (const stream of open) await vi.waitFor(() => expect(stream.ended).toBe(true));
  });
});
