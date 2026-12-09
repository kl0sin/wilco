import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mock, test } from 'node:test';
import {
  CUSTOMERS,
  DEPOT,
  DEPOT_STATUSES,
  DEPOT_WORKFLOW,
  DISPATCH,
  DISPATCH_IDEAS,
  DISPATCH_RELEASES,
  FILES,
  FIXTURES,
  POSTERS,
  IDEAS,
  IDEA_CREATION,
  IDEA_MEMBERS,
  IDEA_OPTIONS,
  ORGANISATION_NAME,
  PEOPLE,
  filesOf,
  followsWorkflow,
  nameOrganisation,
  posterOf,
  signIn,
} from './demo-seed.mjs';
import { IDEA_FIELDS, ideas } from '../apps/api/src/projects/templates/ideas.ts';

const SOFTWARE_STATUSES = [
  'To do',
  'Reopened',
  'In progress',
  'Code review',
  'Ready for QA',
  'In QA',
  'Done',
  'Closed',
];

test('followsWorkflow refuses a move the workflow does not offer', () => {
  assert.equal(followsWorkflow([['Doing'], ['Review'], ['Done']], DEPOT_WORKFLOW), true);
  assert.equal(followsWorkflow([['Review']], DEPOT_WORKFLOW), false);
  assert.equal(followsWorkflow([['Doing'], ['Done']], DEPOT_WORKFLOW), false);
});

for (const spec of [DISPATCH, DEPOT]) {
  test(`${spec.key}: every issue fits what the API takes and the project's flow`, () => {
    const statuses = spec === DEPOT ? DEPOT_STATUSES.map(({ name }) => name) : SOFTWARE_STATUSES;
    const titles = spec.issues.map((issue) => issue.title);
    assert.equal(new Set(titles).size, titles.length, 'titles are unique');
    for (const issue of spec.issues) {
      assert.ok(issue.title.length <= 255, issue.title);
      assert.ok(issue.labels.length <= 20 && issue.labels.every((label) => label.length <= 50));
      assert.ok(issue.by in PEOPLE && (issue.assignee == null || issue.assignee in PEOPLE));
      assert.ok(issue.customer === undefined || CUSTOMERS.includes(issue.customer));
      for (const [status, who] of issue.steps ?? []) {
        assert.ok(statuses.includes(status), `${issue.title}: ${status}`);
        assert.ok(who in PEOPLE);
      }
      if (spec === DEPOT)
        assert.ok(followsWorkflow(issue.steps ?? [], DEPOT_WORKFLOW), issue.title);
    }
    // Several faces: nobody reports or holds most of the work.
    for (const role of ['by', 'assignee']) {
      const counts = Object.groupBy(spec.issues, (issue) => issue[role] ?? 'nobody');
      assert.ok(Object.keys(counts).length >= 4, `${role} spread`);
      assert.ok(
        Math.max(...Object.values(counts).map((list) => list.length)) < spec.issues.length / 3,
      );
    }
  });
}

test('DSP: the active sprint shows every status of the workflow', () => {
  const reached = new Set(
    DISPATCH.issues
      .filter((issue) => issue.plan === 'active')
      .map((issue) => issue.steps?.at(-1)?.[0] ?? 'To do'),
  );
  assert.deepEqual([...reached].sort(), [...SOFTWARE_STATUSES].sort());
});

test('DSP: four epics with the prototype’s colours, about twenty issues in them, and an empty one', () => {
  const epics = DISPATCH.issues.filter((issue) => issue.type === 'Epic' && !issue.deleted);
  assert.deepEqual(
    epics.map((epic) => [epic.title, epic.color]),
    [
      ['Depot handover', 'moss'],
      ['Driver app works offline in tunnels and car parks', 'violet'],
      ['Billing export', 'plum'],
      ['Stop sheet redesign', 'indigo'],
    ],
  );
  const titles = new Set(epics.map((epic) => epic.title));
  const children = DISPATCH.issues.filter((issue) => issue.epic !== undefined);
  for (const child of children) {
    assert.ok(titles.has(child.epic), `${child.title}: ${child.epic}`);
    assert.notEqual(child.type, 'Epic', `${child.title}: an epic has no parent`);
  }
  assert.ok(children.length >= 18 && children.length <= 22, `${children.length} children`);
  assert.equal(
    children.filter((child) => child.epic === 'Stop sheet redesign').length,
    0,
    'Stop sheet redesign is empty',
  );
  for (const plan of ['past', 'active', 'next', 'backlog'])
    assert.ok(
      children.some((child) => child.plan === plan),
      `an issue with an epic in ${plan}`,
    );
});

test("DSP's releases: planned issues are live, open Dispatch issues, two of them Done, and 1.2 takes a live epic", () => {
  const { next, later } = DISPATCH_RELEASES;
  const live = DISPATCH.issues.filter((issue) => !issue.deleted);
  const open = (title) => {
    const issue = live.find((each) => each.title === title);
    assert.ok(issue, title);
    assert.notEqual(issue.steps?.at(-1)?.[0], 'Done', title);
    return issue;
  };
  for (const [who, title] of [...next.planned, next.late]) {
    assert.ok(who in DISPATCH.members, who);
    assert.notEqual(open(title).type, 'Epic', title);
  }
  const plannedTitles = next.planned.map(([, title]) => title);
  assert.equal(next.done.length, 2);
  for (const title of next.done) assert.ok(plannedTitles.includes(title), title);
  const epic = later.find((release) => release.epic).epic;
  assert.equal(open(epic).type, 'Epic');
  assert.ok(later.every((release) => release.by in DISPATCH.members));
});

test('DSP: two deleted issues, a bug deleted by Anna and an epic with no issues deleted by Piotr, both by an Admin', () => {
  const deleted = DISPATCH.issues.filter((issue) => issue.deleted);
  assert.deepEqual(
    deleted.map((issue) => [issue.title, issue.type, issue.deleted]),
    [
      ['Route screen forgets the route after a phone call', 'Bug', 'anna'],
      ['Route replay for dispatchers', 'Epic', 'piotr'],
    ],
  );
  // Anna owns the organisation; Piotr administers Dispatch.
  assert.equal(DISPATCH.members.piotr, 'Admin');
  const titles = new Set(deleted.map((issue) => issue.title));
  assert.ok(!DISPATCH.issues.some((issue) => titles.has(issue.epic)), 'no issue in a deleted epic');
});

test('DPF: one epic, of three network issues of Depot floor', () => {
  const epics = DEPOT.issues.filter((issue) => issue.type === 'Epic');
  assert.equal(epics.length, 1);
  const titles = new Set(DEPOT.issues.map((issue) => issue.title));
  assert.equal(epics[0].children.length, 3);
  for (const child of epics[0].children) assert.ok(titles.has(child), child);
});

test('IDEA: the prototype’s twenty-one ideas fit the template and the API, made so the third is IDEA-3', () => {
  assert.equal(IDEAS.length, 21);
  const titles = IDEAS.map((idea) => idea.title);
  assert.equal(new Set(titles).size, titles.length, 'titles are unique');
  const role = (name) => IDEA_FIELDS.find((field) => field.role === name);
  const statuses = ideas.statuses.map((status) => status.name);
  // The template carries no company's words: the seed adds its own areas and segments.
  for (const name of ['area', 'segments']) assert.equal(role(name).options, undefined, name);
  for (const idea of IDEAS) {
    assert.ok(idea.title.length <= 255 && idea.pitch.length <= 280, idea.title);
    assert.ok(idea.by in PEOPLE && (idea.owner === null || idea.owner in PEOPLE), idea.title);
    assert.ok(statuses.includes(idea.stage), `${idea.title}: ${idea.stage}`);
    if (idea.horizon)
      assert.ok(role('horizon').options.some((option) => option.label === idea.horizon));
    if (idea.area) assert.ok(IDEA_OPTIONS.area.includes(idea.area), idea.title);
    for (const scale of ['impact', 'effort'])
      assert.ok(idea[scale] === undefined || (idea[scale] >= 1 && idea[scale] <= 5));
    for (const [who, health, body] of idea.updates ?? []) {
      assert.ok(who in PEOPLE && who !== 'ewa');
      assert.ok(['on_track', 'at_risk', 'off_track'].includes(health));
      assert.ok(body.length <= 2000);
    }
    // A done idea says why, signed by whoever moved it; an open one has no note.
    const done = idea.stage === 'Shipped' || idea.stage === 'Not doing';
    assert.equal(Boolean(idea.done?.[1]), done, idea.title);
  }
  assert.equal(IDEAS.filter((idea) => idea.stage === 'Shipped').length, 2);
  assert.equal(IDEAS.filter((idea) => idea.stage === 'Not doing').length, 1);
  // Every stage and horizon is there, and an idea with no horizon (Not placed).
  for (const stage of statuses)
    assert.ok(
      IDEAS.some((idea) => idea.stage === stage),
      stage,
    );
  for (const horizon of ['Now', 'Next', 'Later', undefined])
    assert.ok(
      IDEAS.some((idea) => idea.horizon === horizon),
      String(horizon),
    );
  assert.equal(IDEAS[IDEA_CREATION[2]].title, 'Drivers can work a whole shift without signal');
  assert.deepEqual(
    [...IDEA_CREATION].sort((a, b) => a - b),
    [...IDEAS.keys()],
  );
});

test('IDEA: the board’s Members own or post something; Ewa N. is in the organisation and off the board', () => {
  assert.ok(!IDEA_MEMBERS.includes('ewa') && 'ewa' in PEOPLE);
  const acting = new Set(
    IDEAS.flatMap((idea) => [idea.owner, ...(idea.updates ?? []).map(([who]) => who)]),
  );
  for (const who of IDEA_MEMBERS) assert.ok(acting.has(who), who);
  assert.ok(!acting.has('ewa'));
});

test('IDEA-3 reads On track › At risk › On track, signed by Jan S.', () => {
  const idea = IDEAS[IDEA_CREATION[2]];
  assert.deepEqual(
    idea.updates.map(([who, health]) => [who, health]),
    [
      ['jan', 'on_track'],
      ['jan', 'at_risk'],
      ['jan', 'on_track'],
    ],
  );
  assert.equal(idea.owner, 'jan');
});

test('IDEA: the delivers links name live work of Dispatch and Depot floor, each work for one idea, in the design’s mix', () => {
  const work = (project, title) =>
    (project === 'DSP' ? DISPATCH : DEPOT).issues.find(
      (issue) => issue.title === title && !issue.deleted,
    );
  const epicOf = (project, issue) =>
    project === 'DSP'
      ? issue.epic
      : DEPOT.issues.find((each) => each.children?.includes(issue.title))?.title;
  const delivering = new Map();
  for (const idea of IDEAS)
    for (const [project, title] of idea.delivery ?? []) {
      const issue = work(project, title);
      assert.ok(issue, `${project}: ${title}`);
      assert.ok(!delivering.has(title), `${title} delivers one idea`);
      delivering.set(title, idea.title);
    }
  // Rule 2 of "The delivers link": no work under an epic that delivers another idea.
  for (const idea of IDEAS)
    for (const [project, title] of idea.delivery ?? []) {
      const epic = epicOf(project, work(project, title));
      if (epic && delivering.has(epic)) assert.equal(delivering.get(epic), idea.title, title);
    }
  const kinds = (idea) =>
    (idea.delivery ?? []).map(([project, title]) => {
      const issue = work(project, title);
      const empty =
        issue.type === 'Epic' &&
        !(project === 'DSP' ? DISPATCH.issues.some((each) => each.epic === title) : issue.children);
      return `${project} ${issue.type === 'Epic' ? (empty ? 'empty epic' : 'epic') : issue.type}`;
    });
  const mixes = IDEAS.map(kinds).map((list) => list.join(' + '));
  assert.ok(mixes.includes('DSP epic + DPF epic'), 'an epic in each project');
  assert.ok(mixes.includes('DSP epic + DSP Bug'), 'an epic and a bug');
  assert.ok(mixes.includes('DPF Request'), 'a single Depot floor issue');
  assert.ok(mixes.includes('DSP empty epic'), 'an epic with no issues yet');
  // "Nothing attached yet": an idea being built with no work.
  assert.ok(IDEAS.some((idea) => idea.stage === 'Being built' && !idea.delivery));
});

test('IDEA: nothing is dated back, so “from … a week ago” never shows on seeded data (the flows that need it set resolved_at back in their own fixture)', () => {
  for (const idea of IDEAS)
    for (const key of Object.keys(idea))
      assert.ok(!/^(at|date|day)$|At$|Date$|Day$|resolved/.test(key), `${idea.title}: ${key}`);
});

test('signIn waits out a 429 for the seconds the answer names, then signs in, saying so', async (t) => {
  const calls = [];
  const said = [];
  t.mock.method(console, 'log', (line) => said.push(line));
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(String(url));
    if (calls.length === 1)
      return new Response('{"message":"Too many requests."}', {
        status: 429,
        headers: { 'x-retry-after': '5' },
      });
    if (String(url).endsWith('/dev/sign-in'))
      return new Response('{}', { headers: { 'set-cookie': 'session_token=s; Path=/' } });
    return Response.json({ user: { id: 'u1' }, organisationRole: 'Member' });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const person = { email: 'olek@example.com', name: 'Olek' };
  const done = signIn(person);
  for (let turn = 0; turn < 50 && said.length === 0; turn++) await flush();
  assert.equal(said.length, 1, 'the wait is said on the output');
  t.mock.timers.tick(4999);
  await flush();
  assert.equal(calls.length, 1, 'not again before the 5 s the answer named');
  t.mock.timers.tick(1);
  await done;
  assert.deepEqual(
    calls.map((url) => new URL(url).pathname),
    ['/api/auth/dev/sign-in', '/api/auth/dev/sign-in', '/api/v1/me'],
  );
  assert.equal(person.id, 'u1');
  assert.match(said[0], /olek@example\.com .*waiting 5 s/);
});

test('signIn stops after its last try still answers 429', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('{}', { status: 429, headers: { 'x-retry-after': '0' } }),
  );
  await assert.rejects(
    signIn({ email: 'anna@example.com', name: 'Anna' }),
    /refused anna@example\.com: 429/,
  );
  assert.equal(globalThis.fetch.mock.callCount(), 4);
});

test("Dispatch's own ideas: three by Jan S. and Piotr, one At risk by Jan, one delivered by a Dispatch issue", () => {
  assert.equal(DISPATCH_IDEAS.length, 3);
  assert.deepEqual([...new Set(DISPATCH_IDEAS.map((idea) => idea.by))].toSorted(), [
    'jan',
    'piotr',
  ]);
  const updates = DISPATCH_IDEAS.flatMap((idea) => idea.updates ?? []);
  assert.deepEqual(
    updates.map(([who, health]) => [who, health]),
    [['jan', 'at_risk']],
  );
  const delivered = DISPATCH_IDEAS.filter((idea) => idea.delivery);
  assert.equal(delivered.length, 1);
  assert.ok(DISPATCH.issues.some((issue) => issue.title === delivered[0].delivery));
  const titles = new Set(IDEAS.map((idea) => idea.title));
  assert.ok(DISPATCH_IDEAS.every((idea) => !titles.has(idea.title)));
});

test('Files: nine on four live issues of Dispatch and Depot floor, each sent by a member of its project, each on disk with a poster for a PDF or a video', () => {
  const projects = { DSP: DISPATCH, DPF: DEPOT };
  for (const item of FILES) {
    const spec = projects[item.project];
    const issue = spec.issues.find((each) => each.title === item.title);
    assert.ok(issue && !issue.deleted, item.title);
    assert.ok(
      !(issue.edits ?? []).some(([, change]) => 'title' in change),
      `${item.title} keeps its title, so the seed finds it`,
    );
    const senders = [
      item.description?.by,
      ...(item.strip ?? []).map(([who]) => who),
      ...(item.comments ?? []).map((comment) => comment.by),
    ].filter(Boolean);
    // A member, or Anna, the organisation's Owner.
    for (const who of senders)
      assert.ok(who === 'anna' || who in spec.members, `${who} on ${item.title}`);
    for (const name of filesOf(item)) {
      assert.ok(existsSync(new URL(name, FIXTURES)), name);
      const poster = posterOf(name);
      if (poster) assert.ok(existsSync(new URL(poster, POSTERS)), poster);
    }
  }
  assert.equal(FILES.flatMap(filesOf).length, 9);
});

test('Files: the four stories the design shows, two pictures in a text, a strip of a PDF and a CSV, a video and a ZIP, a comment with a picture and one with a file, a photo on a fault', () => {
  const [handover, uploads, queue, fault] = FILES;
  assert.ok(DISPATCH.issues.find((issue) => issue.title === handover.title).description);
  assert.deepEqual(handover.description.pictures, ['pad-off-centre.png', 'pad-after-fix.png']);
  assert.deepEqual(
    handover.strip.map(([, name]) => name.split('.').at(-1)),
    ['pdf', 'csv'],
  );
  assert.deepEqual(
    uploads.strip.map(([, name]) => name.split('.').at(-1)),
    ['mp4', 'zip'],
  );
  assert.deepEqual(
    queue.comments.map((comment) => [Boolean(comment.picture), Boolean(comment.file)]),
    [
      [true, false],
      [false, true],
    ],
  );
  assert.equal(fault.project, 'DPF');
  assert.equal(DEPOT.issues.find((issue) => issue.title === fault.title).type, 'Fault');
  assert.deepEqual(fault.strip, [['olek', 'tablet-8in-depot.jpg']]);
});

test('the organisation is named once: an instance still called wilco gets the invented name, any other name stays', async (t) => {
  assert.notEqual(ORGANISATION_NAME, 'wilco');
  assert.ok(ORGANISATION_NAME.length <= 100);
  for (const [name, renamed] of [
    ['wilco', true],
    [ORGANISATION_NAME, false],
    ['Our depot', false],
  ]) {
    const calls = [];
    const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
      calls.push([init?.method ?? 'GET', new URL(String(url)).pathname, init?.body]);
      return Response.json(
        init?.method === 'PATCH' ? { name: ORGANISATION_NAME, version: 8 } : { name, version: 7 },
      );
    });
    assert.equal(await nameOrganisation({ cookie: 'session_token=s' }), renamed);
    assert.deepEqual(
      calls,
      renamed
        ? [
            ['GET', '/api/v1/organisation', undefined],
            [
              'PATCH',
              '/api/v1/organisation',
              JSON.stringify({ version: 7, name: ORGANISATION_NAME }),
            ],
          ]
        : [['GET', '/api/v1/organisation', undefined]],
    );
    fetch.mock.restore();
  }
});
