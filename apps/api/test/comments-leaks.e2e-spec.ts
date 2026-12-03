import { Logger } from '@nestjs/common';
import type { HttpException } from '@nestjs/common';
import { commentSchema } from '@wilco/contracts';
import { type Kysely, sql } from 'kysely';
import type request from 'supertest';
import { type CallerBinding, defineAbilityFor } from '../src/access/ability.js';
import type { Access } from '../src/access/access.js';
import { KYSELY } from '../src/db/db.module.js';
import type { DB } from '../src/db/db.types.js';
import { CommentService } from '../src/issues/comment.service.js';
import { IssueService } from '../src/issues/issue.service.js';
import { signInAs } from './support/auth.js';
import { one, rows } from './support/db.js';
import { type Fleet, ownerAccess, startFleet, uuidv7 } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { putIdea, startBoard } from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Nobody who cannot read an issue learns that a comment exists, and no body survives anywhere but the comment's row (comments plan, task 1.7, "Leaks", and its MCP and brief cases from task 1.8).
describe('comment leaks', () => {
  let f: Fleet;
  let jan: Person;
  let hidden: string; // a comment of DPF-1, a private project Piotr is not in
  let ofDeleted: string; // a comment of DSP-2, an issue deleted since
  const as = (who: Person) => client(f.app, who);
  const COMMENT_NOT_FOUND = {
    statusCode: 404,
    code: 'comment_not_found',
    message: 'Comment not found',
  };
  // What a client can compare: the status, the body as sent, and the headers that are not per request.
  const seen = (response: request.Response) => ({
    status: response.status,
    text: response.text,
    type: response.headers['content-type'],
    cache: response.headers['cache-control'],
    length: response.headers['content-length'],
  });
  const refusal = async (work: Promise<unknown>) => {
    const error = (await work.then(
      () => {
        throw new Error('Not refused.');
      },
      (thrown: unknown) => thrown,
    )) as HttpException;
    return [error.getStatus(), error.getResponse()];
  };
  const configVersion = async (key: string) =>
    (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body.project
      .configVersion as number;

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    await as(f.anna)
      .post('/projects', { key: 'DSP', name: 'Dispatch', template: 'simple' })
      .expect(201);
    await as(f.anna)
      .post('/projects', {
        key: 'DPF',
        name: 'Depot floor',
        template: 'simple',
        visibility: 'private',
      })
      .expect(201);
    await as(f.anna)
      .post('/projects/DSP/issues', { title: 'Route sheet prints twice' })
      .expect(201);
    await as(f.anna).post('/projects/DSP/issues', { title: 'Old route sheet' }).expect(201);
    await as(f.anna).post('/projects/DPF/issues', { title: 'Scanner drops reads' }).expect(201);
    // Jan reads Depot floor as a Viewer; Piotr is not in it.
    await as(f.anna).put(`/projects/DPF/members/${jan.userId}`, { role: 'Viewer' }).expect(200);
    hidden = (
      await as(f.anna).post('/issues/DPF-1/comments', { body: 'Inside Depot floor' }).expect(201)
    ).body.id;
    ofDeleted = (
      await as(f.anna).post('/issues/DSP-2/comments', { body: 'On an old sheet' }).expect(201)
    ).body.id;
    await rows(
      sql`update issue set deleted_at = now(), deleted_by = ${f.anna.userId}::uuid where id = (select issue_id from issue_comment where id = ${ofDeleted}::uuid)`,
    );
  });

  it('answers an outsider the same 404 for a hidden comment as for a made-up and a malformed id, on every route', async () => {
    const madeUp = await uuidv7();
    const ids = [hidden, madeUp, 'not-a-comment', hidden.replace(/-/g, '')];
    for (const [name, send] of [
      ['GET', (id: string) => as(f.piotr).get(`/comments/${id}`)],
      [
        'PATCH',
        (id: string) => as(f.piotr).patch(`/comments/${id}`, { body: 'Mine now', version: 1 }),
      ],
      ['DELETE', (id: string) => as(f.piotr).delete(`/comments/${id}`)],
      ['through', (id: string) => as(f.piotr).get(`/issues/DSP-1/activity?through=${id}`)],
    ] as const) {
      const answers = [];
      for (const id of ids) answers.push(seen(await send(id)));
      expect(answers[0], name).toMatchObject({
        status: 404,
        text: JSON.stringify(COMMENT_NOT_FOUND),
      });
      for (const answer of answers.slice(1)) expect(answer, name).toEqual(answers[0]);
    }
    const missingIssue = seen(await as(f.piotr).get('/issues/DPF-9/activity'));
    expect(seen(await as(f.piotr).get('/issues/DPF-1/activity'))).toEqual(missingIssue);
    expect(missingIssue.status).toBe(404);
    // Nothing hidden is recorded as refused.
    expect(
      await rows(
        sql`select 1 from audit_log where actor_id = ${f.piotr.userId}::uuid and action like 'comment%'`,
      ),
    ).toEqual([]);
  });

  it('answers a comment of a deleted issue with 404 to everyone, an Owner included, on GET, PATCH and DELETE, and an add to it as a missing issue', async () => {
    for (const who of [f.anna, f.piotr, jan]) {
      await as(who).get(`/comments/${ofDeleted}`).expect(404, COMMENT_NOT_FOUND);
      await as(who)
        .patch(`/comments/${ofDeleted}`, { body: 'Still?', version: 1 })
        .expect(404, COMMENT_NOT_FOUND);
      await as(who).delete(`/comments/${ofDeleted}`).expect(404, COMMENT_NOT_FOUND);
      const missing = await as(who).post('/issues/DSP-9/comments', { body: 'Late note' });
      expect(missing.status).toBe(404);
      expect(seen(await as(who).post('/issues/DSP-2/comments', { body: 'Late note' }))).toEqual(
        seen(missing),
      );
    }
    expect(await rows(sql`select 1 from issue_comment where body = 'Late note'`)).toEqual([]);
    expect(
      (
        await one(
          sql<{ body: string }>`select body from issue_comment where id = ${ofDeleted}::uuid`,
        )
      ).body,
    ).toBe('On an old sheet');
  });

  it('ends an edit or a delete of a hidden comment where a made-up id ends, before any transaction', async () => {
    const transaction = vi.spyOn(f.app.get<Kysely<DB>>(KYSELY), 'transaction');
    try {
      for (const id of [hidden, await uuidv7()]) {
        await as(f.piotr)
          .patch(`/comments/${id}`, { body: 'Mine now', version: 1 })
          .expect(404, COMMENT_NOT_FOUND);
        await as(f.piotr).delete(`/comments/${id}`).expect(404, COMMENT_NOT_FOUND);
      }
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }
  });

  it('answers a token limited to another project 404 from the service for all of them', async () => {
    const owner = await ownerAccess(f.anna.userId);
    const dsp = (await one(sql<{ id: string }>`select id from project where key = 'DSP'`)).id;
    const caller = {
      ...owner.caller,
      via: 'mcp' as const,
      credential: {
        kind: 'token' as const,
        id: await uuidv7(),
        scope: 'issues:write' as const,
        projectIds: [dsp],
      },
    };
    const limited: Access = {
      caller,
      bindings: owner.bindings,
      ability: defineAbilityFor(caller, owner.bindings),
    };
    const comments = f.app.get(CommentService);
    expect(
      await refusal(f.app.get(IssueService).activity(limited, 'DPF-1', { pageSize: 50 })),
    ).toEqual([404, { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' }]);
    expect(
      await refusal(
        f.app.get(IssueService).activity(limited, 'DSP-1', { through: hidden, pageSize: 50 }),
      ),
    ).toEqual([404, COMMENT_NOT_FOUND]);
    expect(await refusal(comments.add(limited, 'DPF-1', { body: 'x' }))).toEqual([
      404,
      { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
    ]);
    for (const work of [
      () => comments.get(limited, hidden),
      () => comments.edit(limited, hidden, { body: 'x', version: 1 }),
      () => comments.remove(limited, hidden),
    ])
      expect(await refusal(work())).toEqual([404, COMMENT_NOT_FOUND]);
  });

  // Status updates (Ideas plan, task 1.6): a token limited away from the board learns of an update what it learns of a made-up one, on the post, the read, the edit by the update's rule and the delete.
  it('answers a token limited away from the Ideas board 404 for an idea’s update, its updates and a post, as for made-up ones', async () => {
    await startBoard(f);
    const idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    const update = (
      await as(f.anna)
        .post(`/issues/${idea.key}/updates`, { health: 'at_risk', body: 'Photos pile up.' })
        .expect(201)
    ).body.id as string;
    const owner = await ownerAccess(f.anna.userId);
    const dsp = (await one(sql<{ id: string }>`select id from project where key = 'DSP'`)).id;
    const caller = {
      ...owner.caller,
      via: 'mcp' as const,
      credential: {
        kind: 'token' as const,
        id: await uuidv7(),
        scope: 'issues:write' as const,
        projectIds: [dsp],
      },
    };
    const limited: Access = {
      caller,
      bindings: owner.bindings,
      ability: defineAbilityFor(caller, owner.bindings),
    };
    const comments = f.app.get(CommentService);
    const ISSUE_NOT_FOUND = {
      statusCode: 404,
      code: 'issue_not_found',
      message: 'Issue not found',
    };
    for (const key of [idea.key, 'IDEA-9999']) {
      expect(
        await refusal(comments.postUpdate(limited, key, { health: 'on_track', body: '' })),
      ).toEqual([404, ISSUE_NOT_FOUND]);
      expect(await refusal(f.app.get(IssueService).updates(limited, key, { limit: 20 }))).toEqual([
        404,
        ISSUE_NOT_FOUND,
      ]);
    }
    for (const id of [update, await uuidv7()])
      for (const work of [
        () => comments.get(limited, id),
        () => comments.edit(limited, id, { body: '', version: 1 }),
        () => comments.remove(limited, id),
      ])
        expect(await refusal(work())).toEqual([404, COMMENT_NOT_FOUND]);
    expect(
      await one(
        sql<{
          body: string;
          deleted_at: Date | null;
        }>`select body, deleted_at from issue_comment where id = ${update}::uuid`,
      ),
    ).toEqual({ body: 'Photos pile up.', deleted_at: null });
  });

  it("answers an outsider's token and a token limited to another project alike over MCP, for a hidden, made-up, malformed id and a deleted issue's", async () => {
    const dsp = (await one(sql<{ id: string }>`select id from project where key = 'DSP'`)).id;
    const tokens = [
      await tokenFor(f.app, f.piotr, { scope: 'issues:write' }),
      await tokenFor(f.app, f.anna, { scope: 'issues:write', projectIds: [dsp] }),
    ];
    const NOT_FOUND = {
      isError: true,
      text: 'Comment not found. Check the id, or call list_comments.',
      structured: { error: { code: 'comment_not_found', message: 'Comment not found' } },
    };
    const ids = [hidden, ofDeleted, await uuidv7(), 'not-a-comment', hidden.replace(/-/g, '')];
    for (const token of tokens) {
      const mcp = await mcpClient(f.app, token.secret, 'modern');
      try {
        for (const id of ids) {
          expect(await callTool(mcp, 'get_comment', { id }), id).toEqual(NOT_FOUND);
          expect(await callTool(mcp, 'get_comment', { id, bodyCursor: '1.MTAwMDA' }), id).toEqual(
            NOT_FOUND,
          );
          expect(
            await callTool(mcp, 'edit_comment', { id, body: 'Mine now', version: 1 }),
            id,
          ).toEqual(NOT_FOUND);
          expect(await callTool(mcp, 'delete_comment', { id }), id).toEqual(NOT_FOUND);
        }
        const missing = await callTool(mcp, 'list_comments', { key: 'DPF-9' });
        expect(missing).toMatchObject({
          isError: true,
          structured: { error: { code: 'issue_not_found' } },
        });
        expect(await callTool(mcp, 'list_comments', { key: 'DPF-1' })).toEqual(missing);
        expect(await callTool(mcp, 'add_comment', { key: 'DPF-1', body: 'x' })).toEqual(
          await callTool(mcp, 'add_comment', { key: 'DPF-9', body: 'x' }),
        );
      } finally {
        await mcp.close();
      }
    }
    expect(
      (await one(sql<{ body: string }>`select body from issue_comment where id = ${hidden}::uuid`))
        .body,
    ).toBe('Inside Depot floor');
    expect(
      await rows(
        sql`select 1 from audit_log where actor_id in (${f.piotr.userId}::uuid, ${f.anna.userId}::uuid) and action like 'comment%'`,
      ),
    ).toEqual([]);
  });

  it('refuses with each layer of get alone, with the one 404 body (decision 26)', async () => {
    const owner = await ownerAccess(f.anna.userId);
    const org = (await one(sql<{ id: string }>`select id from organisation`)).id;
    const outsider: CallerBinding[] = [{ scopeType: 'organisation', scopeId: org, role: 'Member' }];
    const comments = f.app.get(CommentService);
    // Only the SQL refuses: an Owner's ability, a Member's bindings.
    const sqlOnly: Access = { ...owner, bindings: outsider };
    // Only the ability refuses: an Owner's bindings, a Member's ability.
    const abilityOnly: Access = { ...owner, ability: defineAbilityFor(owner.caller, outsider) };
    for (const access of [sqlOnly, abilityOnly])
      expect(await refusal(comments.get(access, hidden))).toEqual([404, COMMENT_NOT_FOUND]);
    expect((await comments.get(owner, hidden)).body).toBe('Inside Depot floor');
  });

  describe('where a body may never be', () => {
    const MARKER = 'zyxwvmarker';
    const captured: unknown[][] = [];
    const answers: string[] = [];
    let spies: { mock: { calls: unknown[][] }; mockRestore(): void }[] = [];
    const send = async (test: request.Test) => {
      const response = await test;
      answers.push(response.text);
      return response;
    };
    const holding = async () => ({
      events: (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from issue_event e where e::text like ${`%${MARKER}%`}`,
        )
      ).n,
      audit: (
        await one(
          sql<{
            n: number;
          }>`select count(*)::int as n from audit_log a where a::text like ${`%${MARKER}%`}`,
        )
      ).n,
    });
    beforeAll(() => {
      spies = [
        vi.spyOn(Logger.prototype, 'log'),
        vi.spyOn(Logger.prototype, 'warn'),
        vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
        vi.spyOn(process.stdout, 'write'),
        vi.spyOn(process.stderr, 'write'),
      ];
    });
    afterAll(() => {
      for (const spy of spies) {
        captured.push(...spy.mock.calls);
        spy.mockRestore();
      }
      expect(
        captured.filter((call) =>
          JSON.stringify(call, (_k, v: unknown) =>
            v instanceof Uint8Array ? Buffer.from(v).toString() : v,
          ).includes(MARKER),
        ),
      ).toEqual([]);
    });

    it('keeps the marker out of logs, answers, events and the audit log through every command and refusal', async () => {
      const piotr = as(f.piotr);
      // The commands (their own answers carry the body, as they must; every other answer is kept).
      const id = await uuidv7();
      const comment = commentSchema.parse(
        (await piotr.post('/issues/DSP-1/comments', { id, body: `Note ${MARKER} one` }).expect(201))
          .body,
      );
      await piotr
        .patch(`/comments/${comment.id}`, { body: `Note ${MARKER} two`, version: 1 })
        .expect(200);
      // The refusals: a Viewer (403, recorded), an outsider (404), a body too long (422), a stale version, an id used, an archived project (409).
      await send(
        as(jan)
          .post('/issues/DPF-1/comments', { body: `Viewer ${MARKER}` })
          .expect(403),
      );
      await send(
        as(jan)
          .patch(`/comments/${hidden}`, { body: `Viewer ${MARKER}`, version: 1 })
          .expect(403),
      );
      await send(piotr.post('/issues/DPF-1/comments', { body: `Outsider ${MARKER}` }).expect(404));
      await send(
        piotr.patch(`/comments/${hidden}`, { body: `Outsider ${MARKER}`, version: 1 }).expect(404),
      );
      await send(
        piotr
          .post('/issues/DSP-1/comments', { body: `${MARKER}${'x'.repeat(50_000)}` })
          .expect(422),
      );
      await send(
        piotr.patch(`/comments/${comment.id}`, { body: `Stale ${MARKER}`, version: 1 }).expect(409),
      );
      await send(piotr.post('/issues/DSP-1/comments', { id, body: `Other ${MARKER}` }).expect(409));
      await as(f.anna)
        .post('/projects/DSP/archive', { version: await configVersion('DSP') })
        .expect(200);
      try {
        await send(
          piotr.post('/issues/DSP-1/comments', { body: `Archived ${MARKER}` }).expect(409),
        );
        await send(
          piotr
            .patch(`/comments/${comment.id}`, { body: `Archived ${MARKER}`, version: 2 })
            .expect(409),
        );
      } finally {
        await as(f.anna)
          .post('/projects/DSP/unarchive', { version: await configVersion('DSP') })
          .expect(200);
      }
      // The delete, then every read of it.
      await send(piotr.delete(`/comments/${comment.id}`).expect(204));
      await send(as(jan).get(`/comments/${comment.id}`).expect(200));
      await send(as(jan).get('/issues/DSP-1/activity').expect(200));
      await send(as(jan).get('/issues/DSP-1/activity?show=changes').expect(200));
      await send(as(jan).get(`/issues/DSP-1/activity?through=${comment.id}`).expect(200));

      expect(answers.filter((text) => text.includes(MARKER))).toEqual([]);
      expect(await holding()).toEqual({ events: 0, audit: 0 });
      expect(
        await one(
          sql<{
            body: string;
            deleted_by: string;
          }>`select body, deleted_by from issue_comment where id = ${comment.id}::uuid`,
        ),
      ).toEqual({ body: '', deleted_by: f.piotr.userId });
      expect(
        (
          await one(
            sql<{
              n: number;
            }>`select count(*)::int as n from audit_log where actor_id = ${jan.userId}::uuid and action in ('comment_added', 'comment_edited')`,
          )
        ).n,
      ).toBe(2);
    });

    it('keeps the marker out of MCP answers through every command and refusal, and out of the list, the comment and the brief after a delete', async () => {
      const mcp = await mcpClient(
        f.app,
        (await tokenFor(f.app, f.piotr, { scope: 'issues:write' })).secret,
        'modern',
      );
      const viewer = await mcpClient(
        f.app,
        (await tokenFor(f.app, jan, { scope: 'issues:write' })).secret,
        'legacy',
      );
      const tool = async (on: typeof mcp, name: string, args: Record<string, unknown>) => {
        const result = await callTool(on, name, args);
        answers.push(JSON.stringify(result));
        return result;
      };
      try {
        const id = await uuidv7();
        // The commands: their own answers carry the body, as they must, and are not kept.
        const added = await callTool(mcp, 'add_comment', {
          key: 'DSP-1',
          id,
          body: `Tool ${MARKER} one`,
        });
        expect(added.isError).toBe(false);
        await callTool(mcp, 'edit_comment', { id, body: `Tool ${MARKER} two`, version: 1 });
        // The refusals.
        const codes = [
          await tool(viewer, 'add_comment', { key: 'DPF-1', body: `Viewer ${MARKER}` }),
          await tool(viewer, 'edit_comment', { id: hidden, body: `Viewer ${MARKER}`, version: 1 }),
          await tool(mcp, 'add_comment', { key: 'DPF-1', body: `Outsider ${MARKER}` }),
          await tool(mcp, 'edit_comment', { id: hidden, body: `Outsider ${MARKER}`, version: 1 }),
          await tool(mcp, 'add_comment', { key: 'DSP-1', body: `${MARKER}${'x'.repeat(50_000)}` }),
          await tool(mcp, 'edit_comment', { id, body: `Stale ${MARKER}`, version: 1 }),
          await tool(mcp, 'add_comment', { key: 'DSP-1', id, body: `Other ${MARKER}` }),
        ].map((result) => [
          result.isError,
          (result.structured as { error?: { code: string } } | undefined)?.error?.code,
        ]);
        await as(f.anna)
          .post('/projects/DSP/archive', { version: await configVersion('DSP') })
          .expect(200);
        try {
          codes.push(
            [await tool(mcp, 'add_comment', { key: 'DSP-1', body: `Archived ${MARKER}` })].map(
              (result) => [
                result.isError,
                (result.structured as { error?: { code: string } } | undefined)?.error?.code,
              ],
            )[0]!,
          );
        } finally {
          await as(f.anna)
            .post('/projects/DSP/unarchive', { version: await configVersion('DSP') })
            .expect(200);
        }
        expect(codes.map(([isError, code]) => `${isError} ${code}`)).toEqual([
          'true forbidden',
          'true forbidden',
          'true issue_not_found',
          'true comment_not_found',
          'true undefined', // the SDK refuses a body over 50,000 characters before the tool runs, naming the field only
          'true version_conflict',
          'true id_conflict',
          'true project_archived',
        ]);
        // The delete, then every read of it.
        await tool(mcp, 'delete_comment', { id });
        await tool(mcp, 'list_comments', { key: 'DSP-1' });
        await tool(mcp, 'get_comment', { id });
        const { contents } = await mcp.readResource({ uri: 'wilco://issues/DSP-1/brief' });
        answers.push(JSON.stringify(contents));
        expect(answers.filter((text) => text.includes(MARKER))).toEqual([]);
        expect(await holding()).toEqual({ events: 0, audit: 0 });
        expect(
          (await one(sql<{ body: string }>`select body from issue_comment where id = ${id}::uuid`))
            .body,
        ).toBe('');
      } finally {
        await mcp.close();
        await viewer.close();
      }
    });

    it('answers the generic 500 when the database refuses a body, logs no body and writes nothing', async () => {
      const before = await one(
        sql<{
          comments: number;
          events: number;
        }>`select (select count(*)::int from issue_comment) as comments, (select count(*)::int from issue_event) as events`,
      );
      await rows(
        sql.raw(
          `alter table issue_comment add constraint probe check (body not like '%${MARKER}%') not valid`,
        ),
      );
      try {
        const response = await send(
          as(f.piotr).post('/issues/DSP-1/comments', { body: `Probe ${MARKER}` }),
        );
        expect(response.status).toBe(500);
        expect(response.body).toEqual({
          statusCode: 500,
          code: 'internal_server_error',
          message: 'Internal server error',
        });
      } finally {
        await rows(sql`alter table issue_comment drop constraint probe`);
      }
      const error = spies[2]!;
      expect(error.mock.calls.length).toBeGreaterThan(0);
      expect(JSON.stringify(error.mock.calls)).toContain('probe');
      expect(JSON.stringify(error.mock.calls)).not.toContain(MARKER);
      expect(
        await one(
          sql<{
            comments: number;
            events: number;
          }>`select (select count(*)::int from issue_comment) as comments, (select count(*)::int from issue_event) as events`,
        ),
      ).toEqual(before);
      expect(answers.filter((text) => text.includes(MARKER))).toEqual([]);
    });
  });
});
