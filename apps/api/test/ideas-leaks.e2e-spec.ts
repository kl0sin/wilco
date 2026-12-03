import type { Client } from '@modelcontextprotocol/client';
import {
  getIssueOutput,
  type Issue,
  ideasPlacesSchema,
  issueListItemSchema,
  issueSchema,
  meSchema,
  projectDetailSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { signInAs } from './support/auth.js';
import { rows } from './support/db.js';
import { type Fleet, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import {
  deliveryIssue,
  putIdea,
  startBoard,
  startDelivery,
  startIdeasOf,
} from './support/ideas.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// The transparency exception, exactly (Ideas design; plan task 1.7, merge bar line 2). Dispatch (DSP) is private to Anna K. and Tom R.; Depot floor (DPF) is read by everyone. IDEA-1 is delivered by a hidden Dispatch epic of 13 issues (7 done), a hidden Dispatch task, and a visible Depot floor epic of 2 issues (1 done). Piotr is on the board, Jan S. is not; neither reads Dispatch. A reader without Dispatch learns the share, the hidden epic's title and that other hidden work exists, nothing more, by REST and by MCP.

/** Every place in `value` (a key or a value, at any depth) that holds one of `strings` or equals one of `numbers`, with its path. */
export function leaksIn(
  value: unknown,
  strings: readonly string[],
  numbers: readonly number[],
  path = '$',
): string[] {
  if (typeof value === 'string')
    return strings.filter((s) => value.includes(s)).map((s) => `${path} holds ${s}`);
  if (typeof value === 'number') return numbers.includes(value) ? [`${path} is ${value}`] : [];
  if (Array.isArray(value))
    return value.flatMap((item, i) => leaksIn(item, strings, numbers, `${path}[${i}]`));
  if (value !== null && typeof value === 'object')
    return Object.entries(value).flatMap(([key, item]) => [
      ...strings.filter((s) => key.includes(s)).map((s) => `${path} has the key ${s}`),
      ...leaksIn(item, strings, numbers, `${path}.${key}`),
    ]);
  return [];
}

describe('the transparency exception', () => {
  let f: Fleet;
  let jan: Person;
  let tom: Person;
  let idea: Issue;
  let visibleEpic: Issue;
  let visibleChildren: Issue[];
  let visibleLinkId: string;
  const hidden = { strings: [] as string[], numbers: [6, 7, 8, 13, 14, 15, 16] };
  const as = (who: Person) => client(f.app, who);
  const HIDDEN_EPIC = 'Handheld scanners keep scanning without network';
  const statusId = async (key: string, name: string) => {
    const project = projectDetailSchema.parse((await as(f.anna).get(`/projects/${key}`)).body);
    return project.statuses.find((s) => s.name === name)?.id ?? '';
  };
  const done = async (issue: Issue, status: string) => {
    const now = issueSchema.parse((await as(f.anna).get(`/issues/${issue.key}`)).body);
    await as(f.anna)
      .post(`/issues/${issue.key}/transition`, {
        version: now.version,
        toStatusId: await statusId(issue.projectKey, status),
      })
      .expect(200);
  };
  const attach = async (work: Issue) =>
    (
      (
        await as(f.anna)
          .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
          .expect(201)
      ).body as { id: string }
    ).id;
  const expectNoLeak = (answer: unknown) =>
    expect(leaksIn(answer, hidden.strings, hidden.numbers)).toEqual([]);

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await startBoard(f);
    await as(f.anna)
      .put(`/projects/IDEA/members/${f.piotr.userId}`, { role: 'Member' })
      .expect(200);
    await startDelivery(f, 'DSP', 'Dispatch', 'private');
    await as(f.anna).put(`/projects/DSP/members/${tom.userId}`, { role: 'Member' }).expect(200);
    await startDelivery(f, 'DPF', 'Depot floor');
    // Dispatch's statuses get names no other project has, so a status name in an answer can only be Dispatch's.
    const dsp = projectDetailSchema.parse((await as(f.anna).get('/projects/DSP')).body);
    let version = dsp.configVersion;
    for (const [from, to] of [
      ['To do', 'Waiting at the hub'],
      ['Done', 'Signed off by dispatch'],
    ] as const) {
      const status = dsp.statuses.find((s) => s.name === from);
      const answer = await as(f.anna)
        .patch(`/projects/DSP/statuses/${status?.id}`, { version, name: to })
        .expect(200);
      version = (answer.body as { project: { configVersion: number } }).project.configVersion;
    }

    idea = await putIdea(f, 'Drivers can work a whole shift without signal');
    const epic = await deliveryIssue(f, 'DSP', HIDDEN_EPIC, { epic: true });
    const children: Issue[] = [];
    for (let n = 1; n <= 13; n++)
      children.push(await deliveryIssue(f, 'DSP', `Tunnel sync step ${n}`, { parent: epic.id }));
    for (const child of children.slice(0, 7)) await done(child, 'Signed off by dispatch');
    const task = await deliveryIssue(f, 'DSP', 'Driver rota export');
    await as(f.anna)
      .patch(`/issues/${task.key}`, { version: task.version, assigneeId: tom.userId })
      .expect(200);
    visibleEpic = await deliveryIssue(f, 'DPF', 'Dock doors report their state', { epic: true });
    visibleChildren = [
      await deliveryIssue(f, 'DPF', 'Door sensor on dock 4', { parent: visibleEpic.id }),
      await deliveryIssue(f, 'DPF', 'Door sensor on dock 5', { parent: visibleEpic.id }),
    ];
    await done(visibleChildren[0] as Issue, 'Done');
    const hiddenLinks = [await attach(epic), await attach(task)];
    visibleLinkId = await attach(visibleEpic);

    // Two board fields set up elsewhere: Dock zone in Depot floor only, Route band in Dispatch and Depot floor. A reader without Dispatch may learn Depot floor's name for the first, and no name for the second.
    for (const [name, keys] of [
      ['Dock zone', ['DPF']],
      ['Route band', ['DSP', 'DPF']],
    ] as const) {
      const field = (
        await as(f.anna)
          .post('/ideas/fields', {
            name,
            type: 'select',
            options: [{ label: 'One', color: 'st-todo' }],
          })
          .expect(201)
      ).body as { id: string };
      for (const key of keys) {
        const settings = (await as(f.anna).get(`/projects/${key}/settings`).expect(200)).body;
        await as(f.anna)
          .put(`/projects/${key}/fields/${field.id}`, {
            version: settings.project.configVersion as number,
            enabled: true,
            required: false,
            typeIds: null,
          })
          .expect(200);
      }
    }

    // Everything of Dispatch a reader must not learn: its key and name, its statuses, every hidden issue's key, title and id, its assignee, the hidden links and the project's id.
    const ids = await rows(
      sql<{ id: string }>`
        select id from project where key = 'DSP'
        union all select s.id from status s join project p on p.id = s.project_id where p.key = 'DSP'
        union all select i.id from issue i join project p on p.id = i.project_id where p.key = 'DSP'`,
    );
    hidden.strings = [
      'DSP',
      'Dispatch',
      'Waiting at the hub',
      'Signed off by dispatch',
      'Tunnel sync step',
      'Driver rota export',
      'Tom R.',
      tom.userId,
      ...hiddenLinks,
      ...ids.map((row) => row.id),
    ];
  });
  afterAll(() => f?.app.close());

  it('the walk finds a planted leak of each kind', () => {
    const planted = {
      items: [{ key: 'DSP-3' }, { title: 'Tunnel sync step 2' }, { todo: 13 }],
      [tom.userId]: true,
    };
    expect(leaksIn(planted, hidden.strings, hidden.numbers)).toEqual([
      '$.items[0].key holds DSP',
      '$.items[1].title holds Tunnel sync step',
      '$.items[2].todo is 13',
      '$ has the key ' + tom.userId,
    ]);
  });

  for (const reader of ['piotr', 'jan'] as const) {
    it(`gives ${reader === 'piotr' ? 'Piotr, on the board,' : 'Jan S., off the board,'} the share over the whole set, the hidden epic's title and that other work exists, and nothing else`, async () => {
      const who = reader === 'piotr' ? f.piotr : jan;
      const state = (await as(who).get(`/ideas/${idea.key}`).expect(200)).body;
      // The whole answer on this fixed fixture: 16 issues, 8 done; the visible epic as the list reads it.
      const visible = issueListItemSchema.parse(
        (await as(who).get(`/issues/${visibleEpic.key}`).expect(200)).body,
      );
      expect(state).toEqual({
        latestUpdate: null,
        doneWords: null,
        delivery: { attached: true, empty: false, done: 50, inProgress: 0, doneWeekAgo: 0 },
        items: [
          {
            visible: true,
            level: 'epic',
            issue: visible,
            project: { key: 'DPF', name: 'Depot floor' },
            children: { todo: 1, inProgress: 0, done: 1 },
            linkId: visibleLinkId,
          },
          { visible: false, level: 'epic', title: HIDDEN_EPIC },
        ],
        otherHiddenWork: true,
      });
      expectNoLeak(state);
      const board = (await as(who).get('/ideas').expect(200)).body as {
        items: { key: string }[];
      };
      expectNoLeak(board);
      expect(board.items.find((row) => row.key === idea.key)).toMatchObject({
        delivery: { attached: true, empty: false, done: 50, inProgress: 0, doneWeekAgo: 0 },
      });
      // Nowhere else: the idea's links, its Activity and its own answer keep the links' rule.
      const links = (await as(who).get(`/issues/${idea.key}/links`).expect(200)).body as {
        items: { issue: { key: string } }[];
      };
      expect(links.items.map((l) => l.issue.key)).toEqual([visibleEpic.key]);
      expectNoLeak(links);
      expectNoLeak((await as(who).get(`/issues/${idea.key}/activity`).expect(200)).body);
      expectNoLeak((await as(who).get(`/issues/${idea.key}`).expect(200)).body);
      expect(leaksIn(state, [HIDDEN_EPIC], [])).toEqual(['$.items[1].title holds ' + HIDDEN_EPIC]);
    });
  }

  it('names the projects a shared field is set up in only to a reader who reads every one of them', async () => {
    const sharedOf = async (who: Person) =>
      Object.fromEntries(
        (
          (await as(who).get('/ideas').expect(200)).body as {
            fields: { name: string; shared: boolean; sharedWith: string[] }[];
          }
        ).fields
          .filter((field) => field.shared)
          .map((field) => [field.name, field.sharedWith]),
      );
    for (const who of [f.piotr, jan]) {
      const shared = await sharedOf(who);
      expect(shared).toEqual({ 'Dock zone': ['Depot floor'], 'Route band': [] });
      expectNoLeak(shared);
    }
    expect(await sharedOf(tom)).toEqual({
      'Dock zone': ['Depot floor'],
      'Route band': ['Depot floor', 'Dispatch'],
    });
  });

  it('names on the board only the people its rows’ person fields hold who read the board, never its whole people', async () => {
    // Sponsor, a person field added from the board: the idea's is Piotr; another idea's is Olek B., disabled since, who reads nothing now.
    const sponsor = (
      (await as(f.anna).post('/ideas/fields', { name: 'Sponsor', type: 'user' }).expect(201))
        .body as { id: string }
    ).id;
    const olek = await signInAs(f.app, 'olek@example.com', 'Olek B.');
    const other = await putIdea(f, 'Weekly delivery summary for each customer');
    for (const [issue, who] of [
      [idea, f.piotr],
      [other, olek],
    ] as const) {
      const now = issueSchema.parse((await as(f.anna).get(`/issues/${issue.key}`)).body);
      await as(f.anna)
        .patch(`/issues/${issue.key}`, {
          version: now.version,
          customValues: { [sponsor]: who.userId },
        })
        .expect(200);
    }
    await rows(sql`update "user" set disabled_at = now() where id = ${olek.userId}::uuid`);
    for (const who of [f.piotr, jan]) {
      const board = (await as(who).get('/ideas').expect(200)).body as { people: unknown };
      expect(board.people).toEqual([{ id: f.piotr.userId, name: 'Piotr', image: null }]);
      expectNoLeak(board);
      expect(leaksIn(board, ['Olek B.'], [])).toEqual([]);
    }
  });

  it('gives Tom R., who reads Dispatch, the hidden epic as a visible row and no other hidden work', async () => {
    const state = (await as(tom).get(`/ideas/${idea.key}`).expect(200)).body as {
      items: { visible: boolean; issue?: { title: string } }[];
      otherHiddenWork: boolean;
    };
    expect(state.items.map((item) => [item.visible, item.issue?.title])).toEqual([
      [true, HIDDEN_EPIC],
      [true, 'Driver rota export'],
      [true, 'Dock doors report their state'],
    ]);
    expect(state.otherHiddenWork).toBe(false);
  });

  describe('over MCP, for a token limited away from Dispatch', () => {
    let mcp: Client;
    beforeAll(async () => {
      const ids = await rows(
        sql<{ id: string }>`select id from project where key in ('IDEA', 'DPF') order by key`,
      );
      const token = await tokenFor(f.app, f.anna, { projectIds: ids.map((row) => row.id) });
      mcp = await mcpClient(f.app, token.secret, 'modern');
    });
    afterAll(() => mcp?.close());

    it('get_issue on the idea says the share, the hidden epic’s title and the other work, and nothing more', async () => {
      const answer = await callTool(mcp, 'get_issue', { key: idea.key });
      expect(answer.isError).toBe(false);
      expect(answer.text).toContain('Delivery: 50% done');
      expect(answer.text).toContain(`An epic you cannot open: ${HIDDEN_EPIC}`);
      expect(answer.text).toContain('and other work you cannot open');
      expect(answer.text).toContain(
        `${visibleEpic.key} Dock doors report their state (epic, 50% done)`,
      );
      expect(leaksIn(answer.text, hidden.strings, [])).toEqual([]);
      expectNoLeak(answer.structured);
      expect(answer.structured?.['idea']).toEqual(
        getIssueOutput.shape.idea.parse((await as(f.piotr).get(`/ideas/${idea.key}`)).body),
      );
    });

    it('list_ideas says the share and nothing of Dispatch', async () => {
      const answer = await callTool(mcp, 'list_ideas', {});
      expect(answer.isError).toBe(false);
      expect(answer.text).toContain(`${idea.key} ${idea.title}: No update yet, 50% done`);
      expect(leaksIn(answer.text, hidden.strings, [])).toEqual([]);
      expectNoLeak(answer.structured);
    });
  });
});

describe('the delivers refusals name the other idea only to its readers', () => {
  let f: Fleet;
  let tom: Person;
  const as = (who: Person) => client(f.app, who);
  const HIDDEN = ['Dispatch drivers swap rounds in the app', 'Dispatch hears of a late van first'];
  let hiddenIds: string[];
  let target: Issue;
  let work: Issue;
  let child: Issue;
  let hidden: Issue[];

  beforeAll(async () => {
    f = await startFleet();
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await startBoard(f);
    await as(f.anna).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' }).expect(200);
    await startDelivery(f, 'DSP', 'Dispatch', 'private');
    await startDelivery(f, 'DPF', 'Depot floor');
    hidden = [await deliveryIssue(f, 'DSP', HIDDEN[0]!), await deliveryIssue(f, 'DSP', HIDDEN[1]!)];
    // Until a project holds its own Ideas (delivery 1), an idea a person cannot open beside one they can exists only when planted: Dispatch, private to Anna, becomes a second Ideas board as the migration role.
    await rows(sql`drop index project_one_ideas`);
    await rows(sql`update project set kind = 'ideas' where key = 'DSP'`);
    hiddenIds = [
      ...(await rows(sql<{ id: string }>`select id from project where key = 'DSP'`)).map(
        (r) => r.id,
      ),
      ...hidden.map((idea) => idea.id),
    ];
    target = await putIdea(f, 'Depot floor counts pallets at the door');
    work = await deliveryIssue(f, 'DPF', 'Pallet counter at dock 2');
    const epic = await deliveryIssue(f, 'DPF', 'Dock counters', { epic: true });
    child = await deliveryIssue(f, 'DPF', 'Counter on dock 3', { parent: epic.id });
    for (const [idea, from] of [
      [hidden[0]!, work],
      [hidden[1]!, epic],
    ] as const)
      await as(f.anna)
        .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: from.key })
        .expect(201);
  });
  afterAll(() => f?.app.close());

  const attach = (who: Person, issue: Issue) =>
    as(who).post(`/issues/${target.key}/links`, { as: 'delivered_by', other: issue.key });
  const expectNoLeak = (answer: unknown) =>
    expect(leaksIn(answer, ['DSP', 'Dispatch', ...HIDDEN, ...hiddenIds], [])).toEqual([]);

  it('refuses Tom R., who cannot open the other idea, with 409 delivers_another and nothing of it', async () => {
    const answer = await attach(tom, work).expect(409);
    expect(answer.body).toEqual({
      statusCode: 409,
      code: 'delivers_another',
      message: 'This work already delivers another idea.',
    });
    expectNoLeak(answer.body);
  });

  it('refuses Tom R. with 422 epic_delivers and nothing of the epic’s idea', async () => {
    const answer = await attach(tom, child).expect(422);
    expect(answer.body).toEqual({
      statusCode: 422,
      code: 'validation_failed',
      message: 'Some fields are not valid.',
      fields: { other: 'epic_delivers' },
    });
    expectNoLeak(answer.body);
  });

  it('still names the other idea to Anna K., who reads it', async () => {
    await attach(f.anna, work)
      .expect(409)
      .expect((answer) =>
        expect(answer.body.idea).toEqual({ key: hidden[0]!.key, title: HIDDEN[0] }),
      );
    await attach(f.anna, child)
      .expect(422)
      .expect((answer) =>
        expect(answer.body.idea).toEqual({ key: hidden[1]!.key, title: HIDDEN[1] }),
      );
  });
});

// A private project's own Ideas answers exactly as a missing one to everyone who cannot read the project (Ideas per project design, "The access rule"; plan invariant 2): every route under /projects/:key/ideas and the Ideas' own key, its ideas, its members, the start route, MCP's list_ideas, and the delivers refusals. Dispatch (DSP) is private to Anna K. and Jan S. (bound Member); Ewa N. holds no binding; Tom R. administers Depot floor (DPF) alone.
describe('a private project’s own Ideas', () => {
  let f: Fleet;
  let jan: Person;
  let ewa: Person;
  let tom: Person;
  let idea: Issue;
  let fieldId: string;
  const as = (who: Person) => client(f.app, who);
  const hidden: string[] = ['DSP', 'Dispatch', 'Drivers swap rounds in the app'];
  const expectNoLeak = (answer: unknown) => expect(leaksIn(answer, hidden, [])).toEqual([]);
  // Each route as Ewa on the hidden key and on a key that does not exist: the same status and body.
  const ROUTES = (
    key: string,
    ideaKey: string,
  ): [string, (who: Person) => ReturnType<ReturnType<typeof client>['get']>][] => [
    ['GET ideas', (who) => as(who).get(`/projects/${key}/ideas`)],
    [
      'PUT view',
      (who) =>
        as(who).put(`/projects/${key}/ideas/view`, { columns: [], group: 'stage', sort: 'rank' }),
    ],
    ['DELETE view', (who) => as(who).delete(`/projects/${key}/ideas/view`)],
    [
      'PUT default',
      (who) =>
        as(who).put(`/projects/${key}/ideas/view/default`, {
          columns: [],
          group: 'stage',
          sort: 'rank',
        }),
    ],
    [
      'POST fields',
      (who) => as(who).post(`/projects/${key}/ideas/fields`, { name: 'Desk', type: 'text' }),
    ],
    [
      'PATCH field',
      (who) =>
        as(who).patch(`/projects/${key}/ideas/fields/${fieldId}`, { version: 1, name: 'Desk' }),
    ],
    ['POST start', (who) => as(who).post(`/projects/${key}/ideas`)],
    ['GET project', (who) => as(who).get(`/projects/${key}`)],
    [
      'PATCH project',
      (who) => as(who).patch(`/projects/${key}`, { version: 1, name: 'Elsewhere' }),
    ],
    ['POST unarchive', (who) => as(who).post(`/projects/${key}/unarchive`, { version: 1 })],
    ['GET members', (who) => as(who).get(`/projects/${key}/members`)],
    [
      'PUT member',
      (who) => as(who).put(`/projects/${key}/members/${who.userId}`, { role: 'Member' }),
    ],
    ['DELETE member', (who) => as(who).delete(`/projects/${key}/members/${jan.userId}`)],
    ['GET issue', (who) => as(who).get(`/issues/${ideaKey}`)],
    ['GET idea', (who) => as(who).get(`/ideas/${ideaKey}`)],
    // The views of the project and its Ideas, one list (plan task 2.5).
    ['GET views', (who) => as(who).get(`/projects/${key}/views`)],
    [
      'POST view',
      (who) =>
        as(who).post(`/projects/${key}/views`, {
          page: 'ideas',
          name: 'Desk',
          query: 'stage=Exploring',
        }),
    ],
  ];

  beforeAll(async () => {
    f = await startFleet();
    jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
    ewa = await signInAs(f.app, 'ewa@example.com', 'Ewa N.');
    tom = await signInAs(f.app, 'tom@example.com', 'Tom R.');
    await startBoard(f);
    await as(f.anna).put(`/projects/IDEA/members/${tom.userId}`, { role: 'Member' }).expect(200);
    await startDelivery(f, 'DSP', 'Dispatch', 'private');
    await as(f.anna).put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await startIdeasOf(f, 'DSP');
    await startDelivery(f, 'DPF', 'Depot floor');
    await as(f.anna).put(`/projects/DPF/members/${tom.userId}`, { role: 'Admin' }).expect(200);
    idea = issueSchema.parse(
      (await as(jan).post('/projects/DSPI/issues', { title: hidden[2] }).expect(201)).body,
    );
    fieldId = (
      (
        await as(jan)
          .post('/projects/DSP/ideas/fields', { name: 'Dispatch desk', type: 'text' })
          .expect(201)
      ).body as { id: string }
    ).id;
    const ids = await rows(
      sql<{
        id: string;
      }>`select id from project where key in ('DSP', 'DSPI') union all select ${idea.id}::uuid`,
    );
    hidden.push(...ids.map((row) => row.id));
  });
  afterAll(() => f?.app.close());

  for (const [key, missing] of [
    ['DSP', 'NOPE'],
    ['DSPI', 'NOPEI'],
  ] as const)
    it(`answers Ewa N. on ${key} as on a key that does not exist`, async () => {
      const real = ROUTES(key, idea.key);
      const none = ROUTES(missing, `${missing}-1`);
      for (const [i, [name, send]] of real.entries()) {
        const got = await send(ewa);
        const expected = await none[i]![1](ewa);
        expect([name, got.status, got.body]).toEqual([name, expected.status, expected.body]);
        expectNoLeak(got.body);
      }
    });

  it('serves Jan S., who reads Dispatch, the same routes', async () => {
    await as(jan).get('/projects/DSP/ideas').expect(200);
    await as(jan).get(`/ideas/${idea.key}`).expect(200);
    await as(jan).get('/projects/DSPI/members').expect(200);
  });

  it('leaves nothing of it in what Ewa N. lists', async () => {
    for (const path of ['/projects', '/ideas', '/ideas/places', '/me', '/issues?text=Drivers'])
      expectNoLeak((await as(ewa).get(path)).body);
  });

  it('lists it among the places of Jan S., who reads Dispatch, and nowhere in Ewa N.’s or Tom R.’s, who administers Depot floor (plan task 3.1)', async () => {
    const places = async (who: Person) =>
      ideasPlacesSchema.parse((await as(who).get('/ideas/places').expect(200)).body);
    expect((await places(jan)).places.map((place) => [place.key, place.name])).toEqual([
      ['IDEA', 'Ideas'],
      ['DSPI', 'Dispatch'],
    ]);
    for (const who of [ewa, tom]) {
      const seen = await places(who);
      expect(seen.places.map((place) => place.key)).toEqual(['IDEA']);
      expectNoLeak(seen);
    }
    expect((await places(tom)).startable).toEqual([{ key: 'DPF', name: 'Depot floor' }]);
    expect((await places(ewa)).startable).toEqual([]);
  });

  it('names it in the session of Jan S., who reads Dispatch, and not in Ewa N.’s (plan task 2.1)', async () => {
    const places = async (who: Person) =>
      meSchema.parse((await as(who).get('/me').expect(200)).body).ideasBoards.map((b) => b.key);
    expect(await places(jan)).toEqual(['IDEA', 'DSPI']);
    expect(await places(ewa)).toEqual(['IDEA']);
  });

  it('is gone for Jan S. at the next read once his binding on Dispatch is removed, and back when it is given again', async () => {
    await as(f.anna).delete(`/projects/DSP/members/${jan.userId}`).expect(204);
    for (const path of ['/projects/DSP/ideas', '/projects/DSPI/ideas'])
      await as(jan).get(path).expect(404).expect({
        statusCode: 404,
        code: 'project_not_found',
        message: 'Project not found',
      });
    await as(jan).get(`/issues/${idea.key}`).expect(404);
    await as(f.anna).put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' }).expect(200);
    await as(jan).get('/projects/DSPI/ideas').expect(200);
  });

  it('is gone for Ewa N. in the same commit that makes an open Dispatch private', async () => {
    const version = async () =>
      (
        (await as(f.anna).get('/projects/DSP/settings').expect(200)).body as {
          project: { configVersion: number };
        }
      ).project.configVersion;
    await as(f.anna)
      .patch('/projects/DSP', { version: await version(), visibility: 'organisation' })
      .expect(200);
    await as(ewa).get('/projects/DSPI/ideas').expect(200);
    await as(f.anna)
      .patch('/projects/DSP', { version: await version(), visibility: 'private' })
      .expect(200);
    await as(ewa).get('/projects/DSPI/ideas').expect(404);
    await as(ewa).get(`/ideas/${idea.key}`).expect(404);
  });

  it('refuses Tom R. a delivers link without naming the hidden idea it already delivers', async () => {
    const work = await deliveryIssue(f, 'DPF', 'Van rota board at the gate');
    await as(f.anna)
      .post(`/issues/${idea.key}/links`, { as: 'delivered_by', other: work.key })
      .expect(201);
    const target = await putIdea(f, 'Depot floor counts vans at the gate');
    const answer = await as(tom)
      .post(`/issues/${target.key}/links`, { as: 'delivered_by', other: work.key })
      .expect(409);
    expect(answer.body).toEqual({
      statusCode: 409,
      code: 'delivers_another',
      message: 'This work already delivers another idea.',
    });
    expectNoLeak(answer.body);
  });

  it('pins the one known signal: a project Admin starting Ideas learns that a key exists, never its project', async () => {
    // DPFI is private to Anna K.; Tom R. cannot read it.
    await startDelivery(f, 'DPFI', 'Depot floor inbound', 'private');
    const answer = await as(tom).post('/projects/DPF/ideas').expect(201);
    expect(answer.body).toEqual({ key: 'DPFI2', version: expect.any(Number) });
    expect(leaksIn(answer.body, ['Depot floor inbound'], [])).toEqual([]);
  });

  describe('over MCP', () => {
    let mcp: Client;
    beforeAll(async () => {
      const token = await tokenFor(f.app, ewa);
      mcp = await mcpClient(f.app, token.secret, 'modern');
    });
    afterAll(() => mcp?.close());

    it('answers list_ideas on Dispatch as on a project that does not exist, and lists nothing of it', async () => {
      for (const key of ['DSP', 'DSPI']) {
        const got = await callTool(mcp, 'list_ideas', { project: key });
        const none = await callTool(mcp, 'list_ideas', { project: 'NOPE' });
        expect(got).toEqual(none);
        expect(got.isError).toBe(true);
      }
      const projects = await callTool(mcp, 'list_projects', {});
      expect(leaksIn(projects.text, hidden, [])).toEqual([]);
    });
  });
});

// A private project starting its Ideas changes nothing another board answers (Ideas per project design, "Fields": a project's Ideas shares only the organisation's Ideas' fields), with and without the organisation's board. Dispatch (DSP) is open, Jan S. its Member; Secret yard (SEC) is private to Anna K.
for (const withBoard of [false, true])
  describe(`a private project starting Ideas, ${withBoard ? 'beside' : 'without'} the organisation’s board`, () => {
    let f: Fleet;
    let jan: Person;
    const as = (who: Person) => client(f.app, who);
    type Fields = { id: string; name: string; role: string | null; version: number }[];
    const fieldsOf = async (who: Person) =>
      ((await as(who).get('/projects/DSP/ideas').expect(200)).body as { fields: Fields }).fields;
    const SHARED_ORG = {
      statusCode: 409,
      code: 'field_shared',
      message: 'The organisation’s ideas use this field too; change it there.',
    };

    beforeAll(async () => {
      f = await startFleet();
      jan = await signInAs(f.app, 'jan@example.com', 'Jan S.');
      if (withBoard) await startBoard(f);
      await startDelivery(f, 'DSP', 'Dispatch');
      await as(f.anna).put(`/projects/DSP/members/${jan.userId}`, { role: 'Member' }).expect(200);
      await startIdeasOf(f, 'DSP');
    });
    afterAll(() => f?.app.close());

    it('leaves Jan S.’s board, its shared flags and its rename as they were', async () => {
      const before = await fieldsOf(jan);
      await startDelivery(f, 'SEC', 'Secret yard', 'private');
      await startIdeasOf(f, 'SEC');
      const after = await fieldsOf(jan);
      expect(after).toEqual(before);
      expect(leaksIn(after, ['SEC', 'Secret yard'], [])).toEqual([]);
      const horizon = after.find((field) => field.role === 'horizon');
      if (!horizon) throw new Error('No Horizon on DSPI');
      const rename = await as(jan).patch(`/projects/DSP/ideas/fields/${horizon.id}`, {
        version: horizon.version,
        name: 'When',
      });
      if (withBoard) expect(rename.body).toEqual(SHARED_ORG);
      else expect(rename.status).toBe(200);
    });

    if (withBoard)
      it('tells only a reader of the organisation’s board, once private, that it uses a field', async () => {
        const version = (
          (await as(f.anna).get('/projects/IDEA/settings').expect(200)).body as {
            project: { configVersion: number };
          }
        ).project.configVersion;
        await as(f.anna).patch('/projects/IDEA', { version, visibility: 'private' }).expect(200);
        const impact = (await fieldsOf(jan)).find((field) => field.role === 'impact');
        if (!impact) throw new Error('No Impact on DSPI');
        const rename = (who: Person) =>
          as(who).patch(`/projects/DSP/ideas/fields/${impact.id}`, {
            version: impact.version,
            name: 'Reach',
          });
        expect((await rename(jan)).body).toEqual({
          statusCode: 409,
          code: 'field_shared',
          message:
            'This field is shown in another project: an Admin changes it in the organisation’s settings.',
        });
        expect((await rename(f.anna)).body).toEqual(SHARED_ORG);
      });
  });
