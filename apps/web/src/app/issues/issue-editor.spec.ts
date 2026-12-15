import { TestBed } from '@angular/core/testing';
import type { Comment } from '@wilco/contracts';
import { provideRouter } from '@angular/router';
import { callsBut, fakeServer, type Reply } from '../api/testing';
import { keepDraft, keepOnlyDraftsOf, readDraft } from '../session/drafts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { IssueEditor } from './issue-editor';
import { IssueStore } from './issue.store';
import { FLEET, fleetIssue, status } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const refused = (code: string, extra: object = {}): Reply => {
  const status = code === 'version_conflict' ? 409 : 422;
  return { status, body: { statusCode: status, code, message: 'Refused.', ...extra } };
};
const CLOSED = { ok: true, closed: true };
const always = () => true;

async function setup(
  routes: Record<string, Reply | readonly Reply[]> = {},
  { issue = fleetIssue(), mayUpdate = always } = {},
) {
  const server = fakeServer({
    'GET /issues/FLT-449': ok(issue),
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/activity': ok({ items: [], nextCursor: null }),
    'GET /issues/FLT-449/links': ok({ items: [] }),
    'GET /projects/FLT/people': ok([]),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      IssueStore,
      IssueEditor,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      {
        provide: ToastService,
        useFactory: () => {
          throw new Error('The editor asked for the toast service.');
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const editor = TestBed.inject(IssueEditor);
  await editor.open('FLT-449', mayUpdate);
  const writes = () => callsBut(server.calls, 'seen').filter((call) => call.method !== 'GET');
  return { editor, store: TestBed.inject(IssueStore), writes, server };
}

/** Holds the next read of the history until the returned release: a save's answer is in, its history re-read is not. */
function holdHistory(server: ReturnType<typeof fakeServer>): () => void {
  let release = () => undefined as void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let holding = true;
  vi.mocked(fetch).mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (holding && url.endsWith('/activity')) {
      holding = false;
      const answer = server.fetch(input, init); // counted now, answered on release
      await held;
      return answer;
    }
    return server.fetch(input, init);
  });
  return release;
}

describe('IssueEditor', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('saves the title once for Enter then blur', async () => {
    const { editor, writes } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'New' })),
    });
    editor.editTitle('Sign-in loop with single sign-on');
    expect(await Promise.all([editor.saveTitle('New'), editor.saveTitle('New')])).toEqual([
      { ok: true },
      null,
    ]);
    expect([writes().length, editor.editingTitle()]).toEqual([1, false]);
    expect(await editor.saveTitle('Again')).toBeNull(); // not editing any more
  });

  it('answers closed and sends nothing for an unchanged or blank title', async () => {
    const { editor, writes } = await setup();
    for (const typed of ['   ', 'Sign-in loop with single sign-on', '\u0000']) {
      editor.editTitle('Sign-in loop with single sign-on');
      expect(await editor.saveTitle(typed)).toEqual(CLOSED);
      expect(editor.editingTitle()).toBe(false);
    }
    expect(writes()).toEqual([]);
  });

  it('keeps the title draft open after a conflict', async () => {
    const { editor } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(fleetIssue({ version: 5 }))],
      'PATCH /issues/FLT-449': refused('version_conflict', { version: 5 }),
    });
    editor.editTitle('Sign-in loop with single sign-on');
    expect(await editor.saveTitle('Mine')).toEqual({ ok: false, reason: 'conflict' });
    expect(editor.editingTitle()).toBe(true);
  });

  it('sends the version the title field opened on until a note says who changed it, then the note’s (live updates design, "Conflicts")', async () => {
    const piotr = { person: { id: 'p', name: 'Piotr', image: null }, client: null };
    const theirs = fleetIssue({ title: 'Theirs', version: 4 });
    const { editor, store, writes } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(theirs), ok(theirs)],
      'PATCH /issues/FLT-449': [
        refused('version_conflict', { version: 4 }),
        ok(fleetIssue({ title: 'Mine', version: 5 })),
      ],
    });
    const opened = store.issue()?.version;
    editor.editTitle('Sign-in loop with single sign-on');
    // A live read brings their title in unseen: Save still sends the version the field opened on, and meets the conflict.
    await store.live();
    expect(store.issue()?.version).toBe(4);
    expect(await editor.saveTitle('Mine')).toEqual({ ok: false, reason: 'conflict' });
    // The note: the field now stands on their version, and a Save made knowingly puts Mine in its place.
    editor.heard('title', theirs, piotr);
    expect(editor.titleNote()).toEqual(piotr);
    expect(await editor.saveTitle('Mine')).toEqual({ ok: true });
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([opened, 4]);
    expect(editor.titleNote()).toBeNull();
  });

  it('sends the version a custom field opened on when the rail names one (review 2026-12-11)', async () => {
    const { editor, store, writes } = await setup({
      'PATCH /issues/FLT-449': [refused('version_conflict', { version: 4 })],
    });
    const opened = store.issue()!.version;
    await editor.pick({ customValues: { estimate: 9 }, version: opened - 1 });
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([
      opened - 1,
    ]);
  });

  it('sends the version the Labels field opened on when a live read brought other labels in meanwhile, so the save meets the conflict instead of replacing them (review 2026-12-11)', async () => {
    const theirs = fleetIssue({ labels: ['theirs'], version: 4 });
    const { editor, store, writes } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(theirs), ok(theirs)],
      'PATCH /issues/FLT-449': [
        refused('version_conflict', { version: 4 }),
        ok(fleetIssue({ labels: ['mine'], version: 5 })),
      ],
    });
    const opened = store.issue()?.version;
    editor.editLabels();
    editor.typeLabels('mine');
    await store.live();
    expect(store.issue()?.labels).toEqual(['theirs']);
    expect(await editor.saveLabels()).toEqual({ ok: false, reason: 'conflict' });
    // The conflict was said: the next Save is the person's choice, on the version they now see.
    expect(await editor.saveLabels()).toEqual({ ok: true });
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([opened, 4]);
  });

  it('pins the labels at the first keystroke: a live read into an untouched Labels field is what the person types over, and saves without a conflict', async () => {
    const theirs = fleetIssue({ labels: ['theirs'], version: 4 });
    const { editor, store, writes } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(theirs)],
      'PATCH /issues/FLT-449': ok(fleetIssue({ labels: ['theirs', 'mine'], version: 5 })),
    });
    editor.editLabels();
    await store.live();
    editor.typeLabels('theirs, mine');
    expect(await editor.saveLabels()).toEqual({ ok: true });
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([4]);
  });

  it('notes a change only on a field that is open, and moves the description’s draft onto it', async () => {
    const piotr = { person: { id: 'p', name: 'Piotr', image: null }, client: null };
    const theirs = fleetIssue({ description: 'Theirs', version: 4 });
    const { editor } = await setup();
    editor.heard('title', theirs, piotr);
    expect(editor.titleNote()).toBeNull();
    editor.editDescription('');
    editor.typeDescription('Mine');
    editor.heard('description', theirs, piotr);
    expect(editor.descriptionNote()).toEqual(piotr);
    expect(JSON.parse(readDraft(ANNA.user.id, 'FLT-449')!)).toMatchObject({
      markdown: 'Mine',
      baseline: 'Theirs',
      version: 4,
    });
    editor.closeDescription();
    expect(editor.descriptionNote()).toBeNull();
  });

  it('keeps the labels draft until it is saved, and answers invalid for 21 labels or one of 51 characters without sending', async () => {
    const { editor, writes } = await setup({
      'PATCH /issues/FLT-449': ['offline', ok(fleetIssue({ version: 4, labels: ['auth'] }))],
    });
    for (const typed of [
      Array.from({ length: 21 }, (_, i) => `l${i}`).join(', '),
      'x'.repeat(51),
    ]) {
      editor.typeLabels(typed);
      expect(await editor.saveLabels()).toBe('invalid');
      expect([editor.labelsDraft(), editor.labelsError()]).toEqual([
        typed,
        'Up to 20 labels, each at most 50 characters.',
      ]);
    }
    expect(writes()).toEqual([]);
    editor.typeLabels('auth');
    expect(editor.labelsError()).toBe('');
    expect(await editor.saveLabels()).toEqual({ ok: false, reason: 'not_saved' });
    expect(editor.labelsDraft()).toBe('auth');
    expect(await editor.saveLabels()).toEqual({ ok: true });
    expect(editor.labelsDraft()).toBeNull();
    expect(await editor.saveLabels()).toBeNull(); // nothing typed
  });

  it('sends no labels change when the list is the same after trimming and de-duplicating', async () => {
    const { editor, writes } = await setup(
      {},
      { issue: fleetIssue({ labels: ['auth', 'tablet'] }) },
    );
    editor.typeLabels(' auth, tablet,auth , ,');
    expect(await editor.saveLabels()).toEqual(CLOSED);
    expect([editor.labelsDraft(), writes()]).toEqual([null, []]);
  });

  it('keeps and drops the stored description draft, with the description and version it was written against', async () => {
    const { editor } = await setup();
    editor.editDescription('');
    editor.typeDescription('Half a thought');
    expect([editor.descriptionDraft(), JSON.parse(readDraft(ANNA.user.id, 'FLT-449')!)]).toEqual([
      'Half a thought',
      { markdown: 'Half a thought', baseline: '', version: 3 },
    ]);
    editor.closeDescription();
    expect([editor.editingDescription(), readDraft(ANNA.user.id, 'FLT-449')]).toEqual([
      false,
      null,
    ]);
  });

  it('keeps nothing the closing editor writes once more after a save or a cancel', async () => {
    const { editor } = await setup();
    editor.editDescription('');
    editor.typeDescription('Half');
    editor.closeDescription();
    editor.typeDescription('Half a thought');
    expect([editor.descriptionDraft(), readDraft(ANNA.user.id, 'FLT-449')]).toEqual(['Half', null]);
  });

  it('reopens a stored draft on open only for its person, a ready issue and a person who may update', async () => {
    keepDraft(ANNA.user.id, 'FLT-449', 'Left here');
    const { editor } = await setup();
    expect([editor.editingDescription(), editor.descriptionDraft()]).toEqual([true, 'Left here']);
    await editor.open('FLT-449', () => false);
    expect(editor.editingDescription()).toBe(false);
    sessionStorage.clear();
    keepDraft(PIOTR.user.id, 'FLT-449', 'Not Anna’s');
    await editor.open('FLT-449', always);
    expect(editor.editingDescription()).toBe(false);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    keepDraft(ANNA.user.id, 'FLT-449', 'Left here');
    const missing = await setup({
      'GET /issues/FLT-449': {
        status: 404,
        body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
      },
    });
    expect(missing.editor.editingDescription()).toBe(false);
  });

  it('sends a draft written against a description that changed since with its own version, so it meets the conflict instead of overwriting', async () => {
    keepDraft(
      ANNA.user.id,
      'FLT-449',
      JSON.stringify({ markdown: 'Mine', baseline: 'As it was', version: 2 }),
    );
    const now = fleetIssue({ description: 'Changed by Piotr', version: 3 });
    const { editor, writes } = await setup(
      {
        'PATCH /issues/FLT-449': [
          refused('version_conflict', { version: 3 }),
          ok(fleetIssue({ description: 'Mine', version: 4 })),
        ],
      },
      { issue: now },
    );
    expect([editor.editingDescription(), editor.descriptionDraft()]).toEqual([true, 'Mine']);
    expect(await editor.saveDescription()).toEqual({ ok: false, reason: 'conflict' });
    // Still open with what was typed, and now kept against what is there: the next Save is the person's choice.
    expect([
      editor.editingDescription(),
      editor.descriptionDraft(),
      JSON.parse(readDraft(ANNA.user.id, 'FLT-449')!),
    ]).toEqual([true, 'Mine', { markdown: 'Mine', baseline: 'Changed by Piotr', version: 3 }]);
    expect((await editor.saveDescription())?.ok).toBe(true);
    expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([2, 3]);
  });

  it('sends a draft kept by an older page as plain text with the version shown', async () => {
    keepDraft(ANNA.user.id, 'FLT-449', 'Left here');
    const { editor, writes } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ description: 'Left here', version: 4 })),
    });
    expect(editor.descriptionDraft()).toBe('Left here');
    expect((await editor.saveDescription())?.ok).toBe(true);
    expect(writes().map((call) => call.body)).toEqual([{ version: 3, description: 'Left here' }]);
  });

  it('says a stored draft was restored until the description is closed or opened again', async () => {
    keepDraft(ANNA.user.id, 'FLT-449', 'Left here');
    const { editor } = await setup();
    expect(editor.restoredDescription()).toBe(true);
    editor.typeDescription('Left here, and more');
    expect(editor.restoredDescription()).toBe(true);
    editor.closeDescription();
    expect(editor.restoredDescription()).toBe(false);
    editor.editDescription('Fresh');
    expect(editor.restoredDescription()).toBe(false);
    keepDraft(ANNA.user.id, 'FLT-449', 'Left again');
    await editor.open('FLT-449', always);
    editor.hideDescription();
    expect(editor.restoredDescription()).toBe(false);
  });

  describe('Escape keeps the draft (issue preview design, "Drafts")', () => {
    const kept = () => JSON.parse(readDraft(ANNA.user.id, 'FLT-449') ?? 'null');

    it('closes the editor on Escape and keeps the draft marked closed; a reload leaves the editor shut and says it is kept', async () => {
      const { editor } = await setup();
      editor.editDescription('');
      editor.typeDescription('Half a thought');
      expect(editor.keepDescription()).toBe(true);
      // What the closing editor writes once more keeps nothing over it.
      editor.typeDescription('Half a thought, and more');
      expect([editor.editingDescription(), editor.descriptionKept(), kept()]).toEqual([
        false,
        true,
        { markdown: 'Half a thought', baseline: '', version: 3, closed: true },
      ]);
      await editor.open('FLT-449', always);
      expect([editor.editingDescription(), editor.descriptionKept()]).toEqual([false, true]);
    });

    it('brings a closed draft back on Edit, with the version it was written against, said restored once, and no longer closed', async () => {
      keepDraft(
        ANNA.user.id,
        'FLT-449',
        JSON.stringify({ markdown: 'Mine', baseline: 'As it was', version: 2, closed: true }),
      );
      const { editor, writes } = await setup({
        'PATCH /issues/FLT-449': refused('version_conflict', { version: 3 }),
      });
      editor.editDescription('Sign-in loop');
      expect([
        editor.editingDescription(),
        editor.descriptionDraft(),
        editor.restoredDescription(),
        editor.descriptionKept(),
        kept(),
      ]).toEqual([
        true,
        'Mine',
        true,
        false,
        { markdown: 'Mine', baseline: 'As it was', version: 2 },
      ]);
      await editor.saveDescription();
      expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([2]);
      // Opened, not closed by Escape: a reload reopens it by itself, as a draft left open does.
      await editor.open('FLT-449', always);
      expect([editor.editingDescription(), editor.restoredDescription()]).toEqual([true, true]);
    });

    it('throws the draft away on Cancel after an Escape and an Edit, and on Cancel straight away', async () => {
      const { editor } = await setup();
      editor.editDescription('');
      editor.typeDescription('Half');
      editor.keepDescription();
      editor.editDescription('');
      editor.closeDescription();
      expect([kept(), editor.descriptionKept()]).toEqual([null, false]);
      editor.editDescription('');
      editor.typeDescription('Again');
      editor.closeDescription();
      expect([kept(), editor.descriptionKept()]).toEqual([null, false]);
    });

    it('keeps nothing on Escape when the text is the description as it is', async () => {
      const { editor } = await setup({}, { issue: fleetIssue({ description: 'As it is' }) });
      editor.editDescription('As it is');
      editor.typeDescription('As it is, almost');
      editor.typeDescription('As it is');
      expect([editor.keepDescription(), editor.editingDescription(), kept()]).toEqual([
        false,
        false,
        null,
      ]);
      expect(editor.descriptionKept()).toBe(false);
    });

    it('reopens a draft left open, and an older one with no closed mark, by itself as before', async () => {
      keepDraft(
        ANNA.user.id,
        'FLT-449',
        JSON.stringify({ markdown: 'Left open', baseline: '', version: 3 }),
      );
      const { editor } = await setup();
      expect([
        editor.editingDescription(),
        editor.descriptionDraft(),
        editor.descriptionKept(),
      ]).toEqual([true, 'Left open', false]);
    });

    it('keeps nothing and breaks nothing when session storage throws', async () => {
      const { editor } = await setup();
      vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
        throw new DOMException('Blocked', 'SecurityError');
      });
      editor.editDescription('');
      editor.typeDescription('Half');
      expect([
        editor.keepDescription(),
        editor.editingDescription(),
        editor.descriptionKept(),
      ]).toEqual([false, false, false]);
      editor.editDescription('');
      expect([editor.descriptionDraft(), editor.restoredDescription()]).toEqual(['', false]);
    });
  });

  it('moves once for two presses', async () => {
    const closed = status('Closed');
    const { editor, writes } = await setup({
      'POST /issues/FLT-449/transition': ok(fleetIssue({ version: 4, status: closed })),
    });
    editor.startMove(closed);
    const extra = { resolution: 'Duplicate' };
    expect(await Promise.all([editor.move(closed, extra), editor.move(closed, extra)])).toEqual([
      { outcome: { ok: true }, closed: true },
      null,
    ]);
    expect([writes().length, editor.moving(), editor.panels()]).toEqual([1, null, []]);
  });

  it('closes only its own move panel, also when the move is no longer reachable', async () => {
    const [done, closed] = [status('Done'), status('Closed')];
    const { editor } = await setup({
      'GET /issues/FLT-449': [ok(fleetIssue()), ok(fleetIssue({ version: 5, status: done }))],
      'POST /issues/FLT-449/transition': [
        ok(fleetIssue({ version: 4, status: done })),
        refused('transition_not_allowed'),
      ],
    });
    editor.startMove(done);
    const moving = editor.move(done, {});
    editor.startMove(closed); // another panel opened while the first move was on its way
    expect(await moving).toEqual({ outcome: { ok: true }, closed: false });
    expect(editor.moving()).toBe(closed);
    editor.startMove(done);
    expect(await editor.move(done, {})).toEqual({
      outcome: { ok: false, reason: 'gone' },
      closed: true,
    });
    expect(editor.moving()).toBeNull();
  });

  it('ignores every answer of a visit that ended', async () => {
    const { editor } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'New' })),
    });
    editor.editTitle('Sign-in loop with single sign-on');
    const title = editor.saveTitle('New');
    const priority = editor.pick({ priority: 'high' });
    const reopening = editor.open('FLT-449', always);
    editor.editTitle('Typed on the next visit');
    expect(await Promise.all([title, priority])).toEqual([
      { ok: false, reason: 'dropped' },
      { ok: false, reason: 'dropped' },
    ]);
    await reopening;
    expect([editor.editingTitle(), editor.titleDraft()]).toEqual([true, 'Typed on the next visit']);
  });

  it('closes the title when its save answers, before the history is read again, so a second Enter saves', async () => {
    const { editor, server, writes } = await setup({
      'PATCH /issues/FLT-449': [
        ok(fleetIssue({ version: 4, title: 'New' })),
        ok(fleetIssue({ version: 5, title: 'Newer' })),
      ],
    });
    const release = holdHistory(server);
    editor.editTitle('Sign-in loop with single sign-on');
    expect(await editor.saveTitle('New')).toEqual({ ok: true }); // the history re-read is still held
    expect(editor.editingTitle()).toBe(false);
    editor.editTitle('New');
    const again = editor.saveTitle('Newer');
    release();
    expect(await again).toEqual({ ok: true });
    expect([writes().length, editor.editingTitle()]).toEqual([2, false]);
  });

  it("keeps the next visit's title draft when the last visit's history answers late", async () => {
    const { editor, server } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'New' })),
    });
    const release = holdHistory(server);
    editor.editTitle('Sign-in loop with single sign-on');
    expect(await editor.saveTitle('New')).toEqual({ ok: true });
    await editor.open('FLT-449', always);
    editor.editTitle('Typed on the next visit');
    release();
    await TestBed.inject(IssueStore).drain();
    expect([editor.editingTitle(), editor.titleDraft()]).toEqual([true, 'Typed on the next visit']);
  });

  it('drops a picked value that saved when the next visit began while its history was read again', async () => {
    const { editor, server } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, priority: 'high' })),
    });
    const history = () => server.calls.filter((call) => call.path.endsWith('/activity')).length;
    const before = history();
    const release = holdHistory(server);
    const picking = editor.pick({ priority: 'high' });
    await vi.waitFor(() => expect(history()).toBe(before + 1)); // the PATCH answered, the history re-read is held
    await editor.open('FLT-449', always);
    release();
    expect(await picking).toEqual({ ok: false, reason: 'dropped' });
  });

  it('sends nothing when a picked value is unchanged', async () => {
    const { editor, writes } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, priority: 'high' })),
    });
    for (const change of [
      { priority: 'medium' },
      { assigneeId: null },
      { typeId: fleetIssue().type.id },
      { size: null },
    ] as const) {
      expect(await editor.pick(change)).toEqual(CLOSED);
    }
    expect(writes()).toEqual([]);
    expect(await editor.pick({ priority: 'high' })).toEqual({ ok: true });
    expect(writes()).toHaveLength(1);
  });

  it('sends nothing for the sprint the issue is in, and plans any other', async () => {
    const { editor, writes } = await setup(
      {
        'GET /projects/FLT/sprints': ok({ today: '2026-11-21', sprints: [], lastEnded: null }),
        'POST /projects/FLT/order': ok({
          issues: [{ key: 'FLT-449', sprint: null, parent: null }],
        }),
      },
      { issue: fleetIssue({ sprint: { number: 15, name: 'Sprint 15' } }) },
    );
    expect([await editor.plan(15), writes(), await editor.plan(null), writes().length]).toEqual([
      CLOSED,
      [],
      { ok: true },
      1,
    ]);
  });
  it('says a draft is open while any of the four is', async () => {
    const { editor } = await setup();
    const open = () => editor.draftOpen();
    expect(open()).toBe(false);
    editor.editTitle('A');
    expect(open()).toBe(true);
    editor.closeTitle();
    editor.typeLabels('auth');
    expect(open()).toBe(true);
    editor.cancelLabels();
    editor.editDescription('');
    expect(open()).toBe(true);
    editor.closeDescription();
    editor.startMove(status('Done'));
    expect(open()).toBe(true);
    editor.closeMove();
    expect(open()).toBe(false);
  });

  describe('the comment drafts', () => {
    const COMMENT: Comment = {
      id: '019aa0c0-0000-7000-8000-000000000901',
      issueKey: 'FLT-449',
      author: { id: ANNA.user.id, name: 'Anna K.', image: null },
      occurredAt: '2026-11-24T10:12:00.000Z',
      via: 'web',
      clientName: null,
      body: 'Checked the depot.',
      version: 3,
      editedAt: null,
      deleted: null,
      health: null,
    };
    const ONE = `/comments/${COMMENT.id}`;
    const stream = ok({ items: [{ ...COMMENT, type: 'comment' }], nextCursor: null });
    const ADDED = { ...COMMENT, id: '019aa0c0-0000-7000-8000-000000000902', body: 'Mine' };
    const composer = () => JSON.parse(readDraft(ANNA.user.id, 'FLT-449#comment') ?? 'null');
    const edit = () => JSON.parse(readDraft(ANNA.user.id, 'FLT-449#comment-edit') ?? 'null');
    const keptEdits = () => JSON.parse(readDraft(ANNA.user.id, 'FLT-449#comment-kept') ?? 'null');
    const OTHER = { ...COMMENT, id: '019aa0c0-0000-7000-8000-000000000903', body: 'Another' };
    const comments = (setupWrites: () => { method: string; body: unknown }[]) =>
      setupWrites().map((call) => [call.method, call.body]);
    const withComment = (routes: Record<string, Reply | readonly Reply[]> = {}) =>
      setup({ 'GET /issues/FLT-449/activity': stream, ...routes });
    const conflict = {
      status: 409,
      body: { statusCode: 409, code: 'version_conflict', message: 'x' },
    };
    const refusal = (status: number, code: string): Reply => ({
      status,
      body: { statusCode: status, code, message: 'Refused.' },
    });

    it('keeps the composer and the edit under their own keys, apart from the description', async () => {
      const { editor } = await withComment();
      editor.openComposer();
      editor.typeComment('Half a comment');
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot twice.');
      expect([
        composer(),
        edit(),
        readDraft(ANNA.user.id, 'FLT-449'),
        editor.composerRestored(),
        editor.editRestored(),
      ]).toEqual([
        { markdown: 'Half a comment', id: expect.stringMatching(/^[0-9a-f-]{8}-[0-9a-f]{4}-7/) },
        { id: COMMENT.id, markdown: 'Checked the depot twice.', version: 3 },
        null,
        false,
        false,
      ]);
    });

    it('keeps nothing the closing editor writes once more, and Cancel drops the drafts', async () => {
      const { editor } = await withComment();
      editor.openComposer();
      editor.typeComment('Half');
      editor.closeComposer();
      editor.typeComment('Half a thought');
      editor.openEdit(COMMENT);
      editor.typeEdit('Changed');
      editor.closeEdit();
      editor.typeEdit('Changed again');
      expect([
        composer(),
        edit(),
        editor.composerOpen(),
        editor.composerDraft(),
        editor.editing(),
      ]).toEqual([null, null, false, '', null]);
    });

    it('closes the composer and the edit keeping their drafts, for a person who lost the right to save them (plan Task 3.8)', async () => {
      const { editor, store } = await withComment();
      editor.openComposer();
      editor.typeComment('Half a comment');
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot twice.');
      const holdComment = vi.spyOn(store, 'holdComment');
      editor.closeComposer(true);
      editor.closeEdit(true);
      editor.typeComment('Written as it closed');
      expect([
        composer()?.markdown,
        edit(),
        editor.composerOpen(),
        editor.editing(),
        holdComment.mock.calls,
      ]).toEqual([
        'Half a comment',
        { id: COMMENT.id, markdown: 'Checked the depot twice.', version: 3 },
        false,
        null,
        [[null]],
      ]);
    });

    it('closes the composer and the edit on Escape keeping their drafts marked closed, and a reload opens neither', async () => {
      const { editor, store } = await withComment();
      editor.openComposer();
      editor.typeComment('Half a comment');
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot twice.');
      const holdComment = vi.spyOn(store, 'holdComment');
      expect([editor.keepComposer(), editor.keepEdit()]).toEqual([true, true]);
      editor.typeComment('Written as it closed');
      editor.typeEdit('Written as it closed');
      expect([
        composer(),
        edit(),
        keptEdits(),
        editor.composerOpen(),
        editor.editing(),
        editor.composerKept(),
        editor.editKept(),
        holdComment.mock.calls,
      ]).toEqual([
        { markdown: 'Half a comment', id: expect.any(String), closed: true },
        null,
        { [COMMENT.id]: { markdown: 'Checked the depot twice.', version: 3 } },
        false,
        null,
        true,
        [COMMENT.id],
        [[null]],
      ]);
      await editor.open('FLT-449', always);
      expect([
        editor.composerOpen(),
        editor.editing(),
        editor.composerKept(),
        editor.editKept(),
      ]).toEqual([false, null, true, [COMMENT.id]]);
    });

    it('brings a closed composer draft back with its id, and a closed edit draft back on Edit of its comment only', async () => {
      const { editor } = await withComment();
      editor.openComposer();
      editor.typeComment('Half a comment');
      const id = composer().id;
      editor.keepComposer();
      editor.openComposer();
      expect([
        editor.composerDraft(),
        editor.composerRestored(),
        editor.composerKept(),
        composer(),
      ]).toEqual(['Half a comment', true, false, { markdown: 'Half a comment', id }]);
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot twice.');
      editor.keepEdit();
      editor.openEdit(COMMENT);
      expect([
        editor.editDraft(),
        editor.editRestored(),
        editor.editKept(),
        edit(),
        keptEdits(),
      ]).toEqual([
        'Checked the depot twice.',
        true,
        [],
        { id: COMMENT.id, markdown: 'Checked the depot twice.', version: 3 },
        null,
      ]);
      editor.keepEdit();
      // Another comment's Edit starts from its own text, and the first comment's draft stays kept with its line.
      editor.openEdit(OTHER);
      expect([editor.editDraft(), editor.editRestored(), editor.editKept()]).toEqual([
        'Another',
        false,
        [COMMENT.id],
      ]);
    });

    it('throws a closed comment draft away on Cancel after it came back, and keeps nothing on Escape for a blank composer or an unchanged edit', async () => {
      const { editor } = await withComment();
      editor.openComposer();
      editor.typeComment('Half');
      editor.keepComposer();
      editor.openComposer();
      editor.closeComposer();
      editor.openEdit(COMMENT);
      editor.typeEdit('Changed');
      editor.keepEdit();
      editor.openEdit(COMMENT);
      editor.closeEdit();
      expect([composer(), edit(), keptEdits(), editor.composerKept(), editor.editKept()]).toEqual([
        null,
        null,
        null,
        false,
        [],
      ]);
      editor.openComposer();
      editor.typeComment('  ');
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot.');
      expect([editor.keepComposer(), editor.keepEdit(), composer(), edit(), keptEdits()]).toEqual([
        false,
        false,
        null,
        null,
        null,
      ]);
      expect([editor.composerOpen(), editor.editing()]).toEqual([false, null]);
    });

    it('drops a draft Escape kept while its send or save was on its way, once that send or save worked', async () => {
      const { editor } = await withComment({
        'POST /issues/FLT-449/comments': ok(ADDED),
        [`PATCH ${ONE}`]: ok({ ...COMMENT, body: 'Mine', version: 4 }),
      });
      editor.openComposer();
      editor.typeComment('Mine');
      const sending = editor.sendComment();
      editor.keepComposer();
      expect(editor.composerKept()).toBe(true);
      expect((await sending).ok).toBe(true);
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      const saving = editor.saveEdit();
      editor.keepEdit();
      expect((await saving).ok).toBe(true);
      expect([composer(), edit(), keptEdits(), editor.composerKept(), editor.editKept()]).toEqual([
        null,
        null,
        null,
        false,
        [],
      ]);
    });

    it("keeps one comment's closed edit draft while another comment's edit opens, is typed in, cancelled and kept itself (review 1, finding 1)", async () => {
      const { editor } = await withComment();
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot twice.');
      expect(editor.keepEdit()).toBe(true);
      editor.openEdit(OTHER);
      editor.typeEdit('Another, changed');
      expect(editor.editKept()).toEqual([COMMENT.id]);
      editor.closeEdit();
      const first = { [COMMENT.id]: { markdown: 'Checked the depot twice.', version: 3 } };
      expect([keptEdits(), edit(), editor.editKept()]).toEqual([first, null, [COMMENT.id]]);
      editor.openEdit(OTHER);
      editor.typeEdit('Another, kept');
      expect(editor.keepEdit()).toBe(true);
      const both = { ...first, [OTHER.id]: { markdown: 'Another, kept', version: 3 } };
      expect([keptEdits(), editor.editKept()]).toEqual([both, [COMMENT.id, OTHER.id]]);
      await editor.open('FLT-449', always);
      expect([editor.editing(), editor.editKept()]).toEqual([null, [COMMENT.id, OTHER.id]]);
      editor.openEdit(COMMENT);
      expect([editor.editDraft(), editor.editRestored(), editor.editKept()]).toEqual([
        'Checked the depot twice.',
        true,
        [OTHER.id],
      ]);
    });

    it("drops only its own draft when a save Escape kept answers while another comment's edit is open", async () => {
      const { editor } = await withComment({
        [`PATCH ${ONE}`]: ok({ ...COMMENT, body: 'Mine', version: 4 }),
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      const saving = editor.saveEdit();
      editor.keepEdit();
      editor.openEdit(OTHER);
      editor.typeEdit('Other');
      expect((await saving).ok).toBe(true);
      expect([
        editor.editing()?.id,
        editor.editDraft(),
        edit(),
        keptEdits(),
        editor.editKept(),
      ]).toEqual([OTHER.id, 'Other', { id: OTHER.id, markdown: 'Other', version: 3 }, null, []]);
    });

    it('reopens a kept composer draft with its id, so a send after a lost answer repeats it', async () => {
      const id = '019aa0c0-0000-7000-8000-000000000999';
      keepDraft(ANNA.user.id, 'FLT-449#comment', JSON.stringify({ markdown: 'Kept', id }));
      const { editor, writes } = await withComment({
        'POST /issues/FLT-449/comments': ['offline', ok({ ...ADDED, id, body: 'Kept' })],
      });
      expect([editor.composerOpen(), editor.composerDraft(), editor.composerRestored()]).toEqual([
        true,
        'Kept',
        true,
      ]);
      expect(await editor.sendComment()).toEqual({ ok: false, reason: 'not_saved' });
      expect([editor.composerDraft(), composer()]).toEqual(['Kept', { markdown: 'Kept', id }]);
      expect((await editor.sendComment()).ok).toBe(true);
      expect([
        comments(writes),
        editor.composerOpen(),
        editor.composerDraft(),
        editor.composerRestored(),
        composer(),
      ]).toEqual([
        [
          ['POST', { id, body: 'Kept' }],
          ['POST', { id, body: 'Kept' }],
        ],
        false,
        '',
        false,
        null,
      ]);
    });

    it('reopens a kept composer draft also for a person who may not update, for the page to show read-only', async () => {
      keepDraft(ANNA.user.id, 'FLT-449#comment', JSON.stringify({ markdown: 'Kept', id: 'x' }));
      const { editor } = await setup({}, { mayUpdate: () => false });
      expect([editor.composerOpen(), editor.composerDraft()]).toEqual([true, 'Kept']);
    });

    it('sends once for two presses, and removes NUL before it sends', async () => {
      const { editor, writes } = await withComment({
        'POST /issues/FLT-449/comments': ok(ADDED),
      });
      editor.openComposer();
      editor.typeComment('Mi\u0000ne');
      const [first, second] = await Promise.all([editor.sendComment(), editor.sendComment()]);
      expect([
        first.ok,
        second,
        writes().map((call) => (call.body as { body: string }).body),
      ]).toEqual([true, { ok: false, reason: 'dropped' }, ['Mine']]);
    });

    it('keeps the text after id_conflict and gives the draft a new id at once', async () => {
      const { editor, writes } = await withComment({
        'POST /issues/FLT-449/comments': [refusal(409, 'id_conflict'), ok(ADDED)],
      });
      editor.openComposer();
      editor.typeComment('Mine');
      const before = composer().id;
      expect(await editor.sendComment()).toEqual({ ok: false, reason: 'id_conflict' });
      const after = composer();
      expect([after.markdown, after.id === before, editor.composerDraft()]).toEqual([
        'Mine',
        false,
        'Mine',
      ]);
      await editor.sendComment();
      expect(writes().map((call) => (call.body as { id: string }).id)).toEqual([before, after.id]);
    });

    it.each([
      [refusal(403, 'forbidden'), 'forbidden'],
      [refusal(409, 'project_archived'), 'archived'],
      [refusal(404, 'issue_not_found'), 'gone'],
      [{ status: 413, body: '' }, 'too_large'],
      ['offline', 'not_saved'],
    ] as const)('keeps the composer text and its draft after %o (%s)', async (reply, reason) => {
      const { editor } = await withComment({ 'POST /issues/FLT-449/comments': reply });
      editor.openComposer();
      editor.typeComment('Mine');
      expect(await editor.sendComment()).toEqual({ ok: false, reason });
      expect([editor.composerOpen(), editor.composerDraft(), composer()?.markdown]).toEqual([
        true,
        'Mine',
        'Mine',
      ]);
    });

    it.each([
      [refusal(403, 'forbidden'), 'forbidden'],
      [refusal(409, 'project_archived'), 'archived'],
      [refusal(404, 'comment_not_found'), 'gone'],
      [refusal(409, 'comment_deleted'), 'deleted'],
      [{ status: 413, body: '' }, 'too_large'],
      ['offline', 'not_saved'],
    ] as const)('keeps the edit text and its draft after %o (%s)', async (reply, reason) => {
      const { editor } = await withComment({ [`PATCH ${ONE}`]: reply });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      expect(await editor.saveEdit()).toEqual({ ok: false, reason });
      expect([editor.editing()?.id, editor.editDraft(), edit()?.markdown]).toEqual([
        COMMENT.id,
        'Mine',
        'Mine',
      ]);
    });

    it('saves an edit with its version, removes NUL, closes and drops the draft', async () => {
      const saved = { ...COMMENT, body: 'Mine', version: 4 };
      const { editor, writes, store } = await withComment({ [`PATCH ${ONE}`]: ok(saved) });
      editor.openEdit(COMMENT);
      expect(editor.editDraft()).toBe('Checked the depot.');
      editor.typeEdit('Mi\u0000ne');
      expect(await editor.saveEdit()).toEqual({ ok: true, comment: saved });
      expect([comments(writes), editor.editing(), edit(), store.activity()]).toEqual([
        [['PATCH', { body: 'Mine', version: 3 }]],
        null,
        null,
        [{ ...saved, type: 'comment' }],
      ]);
    });

    it('closes an edit whose body is unchanged without sending', async () => {
      const { editor, writes } = await withComment();
      editor.openEdit(COMMENT);
      editor.typeEdit('Checked the depot.');
      expect([await editor.saveEdit(), writes(), editor.editing()]).toEqual([
        { ok: true, comment: null },
        [],
        null,
      ]);
    });

    it('keeps the text after a conflict and stands the draft against the version read back', async () => {
      const newer = { ...COMMENT, body: 'Changed in another tab.', version: 5 };
      const { editor, writes } = await withComment({
        [`PATCH ${ONE}`]: [conflict, ok({ ...newer, body: 'Mine', version: 6 })],
        [`GET ${ONE}`]: ok(newer),
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      expect(await editor.saveEdit()).toEqual({ ok: false, reason: 'conflict' });
      expect([editor.editDraft(), editor.editing(), edit()]).toEqual([
        'Mine',
        { id: COMMENT.id, version: 5 },
        { id: COMMENT.id, markdown: 'Mine', version: 5 },
      ]);
      await editor.saveEdit();
      expect(writes().map((call) => (call.body as { version: number }).version)).toEqual([3, 5]);
    });

    it('reads first on the next Save after a conflict whose read failed, and sends nothing if that fails too', async () => {
      const newer = { ...COMMENT, version: 5 };
      const { editor, writes, server } = await withComment({
        [`PATCH ${ONE}`]: [conflict, ok({ ...newer, body: 'Mine', version: 6 })],
        [`GET ${ONE}`]: ['offline', 'offline', ok(newer)],
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      expect(await editor.saveEdit()).toEqual({ ok: false, reason: 'conflict' });
      expect(editor.editNeedsRead()).toBe(true);
      expect(await editor.saveEdit()).toEqual({ ok: false, reason: 'not_saved' });
      expect([writes().length, editor.editDraft(), editor.editNeedsRead()]).toEqual([
        1,
        'Mine',
        true,
      ]);
      expect((await editor.saveEdit()).ok).toBe(true);
      expect([
        writes().map((call) => (call.body as { version: number }).version),
        server.calls.filter((call) => call.path === ONE && call.method === 'GET').length,
        editor.editNeedsRead(),
      ]).toEqual([[3, 5], 3, false]);
    });

    it('answers deleted or gone when the read after a conflict finds the comment deleted or not there', async () => {
      const deleted = {
        ...COMMENT,
        body: '',
        deleted: { at: COMMENT.occurredAt, by: COMMENT.author, via: 'web', clientName: null },
      };
      const { editor } = await withComment({
        [`PATCH ${ONE}`]: conflict,
        [`GET ${ONE}`]: [ok(deleted), refusal(404, 'comment_not_found')],
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      expect(await editor.saveEdit()).toEqual({ ok: false, reason: 'deleted' });
      expect(await editor.saveEdit()).toEqual({ ok: false, reason: 'gone' });
      expect([editor.editDraft(), edit()?.markdown]).toEqual(['Mine', 'Mine']);
    });

    it('sends a draft kept against version 2 with 2 while the comment is at 3, and gives the kept draft back', async () => {
      const kept = { id: COMMENT.id, markdown: 'Written at 2', version: 2 };
      keepDraft(ANNA.user.id, 'FLT-449#comment-edit', JSON.stringify(kept));
      const { editor, writes } = await withComment({ [`PATCH ${ONE}`]: conflict });
      expect(editor.keptEdit()).toEqual(kept);
      editor.openEdit(COMMENT, kept);
      expect([editor.editDraft(), editor.editRestored()]).toEqual(['Written at 2', true]);
      await editor.saveEdit();
      expect(writes().map((call) => call.body)).toEqual([{ body: 'Written at 2', version: 2 }]);
    });

    it('holds the edited row in the store until the edit closes', async () => {
      const { editor, store } = await withComment({
        [`PATCH ${ONE}`]: refusal(404, 'comment_not_found'),
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      await editor.saveEdit();
      expect(store.activity().length).toBe(1);
      editor.closeEdit();
      expect(store.activity()).toEqual([]);
    });

    it('starts each visit with no composer and no edit, and answers dropped for a send of a visit that ended', async () => {
      const { editor } = await withComment({ 'POST /issues/FLT-449/comments': ok(ADDED) });
      editor.openComposer();
      editor.typeComment('Mine');
      editor.openEdit(COMMENT);
      const sending = editor.sendComment();
      sessionStorage.clear();
      await editor.open('FLT-449', always);
      expect(await sending).toEqual({ ok: false, reason: 'dropped' });
      expect([
        editor.composerOpen(),
        editor.composerDraft(),
        editor.sending(),
        editor.editing(),
        editor.editDraft(),
      ]).toEqual([false, '', false, null, '']);
    });

    /** Holds the next request whose method is `method` (and path `path`, if given) until the spec releases it. */
    const holdNext = (server: { fetch: typeof fetch }, method: string, path?: string) => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      let holding = true;
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (
          holding &&
          (init?.method ?? 'GET') === method &&
          (path === undefined || url.endsWith(path))
        ) {
          holding = false;
          const answer = server.fetch(input, init);
          await gate;
          return answer;
        }
        return server.fetch(input, init);
      });
      return release;
    };

    it('leaves a composer opened again alone when the answer of a send made before its Cancel arrives', async () => {
      const { editor, server } = await withComment({ 'POST /issues/FLT-449/comments': ok(ADDED) });
      const release = holdNext(server, 'POST');
      editor.openComposer();
      editor.typeComment('First');
      const sending = editor.sendComment();
      editor.closeComposer();
      editor.openComposer();
      editor.typeComment('Second');
      release();
      expect((await sending).ok).toBe(true);
      expect([editor.composerOpen(), editor.composerDraft(), composer()?.markdown]).toEqual([
        true,
        'Second',
        'Second',
      ]);
    });

    it('leaves a composer opened again alone when an id_conflict made before its Cancel arrives', async () => {
      const { editor, server } = await withComment({
        'POST /issues/FLT-449/comments': refusal(409, 'id_conflict'),
      });
      const release = holdNext(server, 'POST');
      editor.openComposer();
      editor.typeComment('First');
      const sending = editor.sendComment();
      editor.closeComposer();
      release();
      await sending;
      expect([editor.composerOpen(), composer()]).toEqual([false, null]);
    });

    it('leaves an edit opened again alone when the answer of a save made before its Cancel arrives', async () => {
      const { editor, server } = await withComment({
        [`PATCH ${ONE}`]: ok({ ...COMMENT, body: 'First', version: 4 }),
      });
      const release = holdNext(server, 'PATCH');
      editor.openEdit(COMMENT);
      editor.typeEdit('First');
      const saving = editor.saveEdit();
      editor.closeEdit();
      editor.openEdit(COMMENT);
      editor.typeEdit('Second');
      release();
      expect((await saving).ok).toBe(true);
      expect([editor.editing()?.id, editor.editDraft(), edit()?.markdown]).toEqual([
        COMMENT.id,
        'Second',
        'Second',
      ]);
    });

    it('writes nothing back and sends nothing when the edit closed while its comment was read again', async () => {
      const newer = { ...COMMENT, version: 5 };
      const { editor, server, writes } = await withComment({
        [`PATCH ${ONE}`]: conflict,
        [`GET ${ONE}`]: ['offline', ok(newer)],
      });
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      await editor.saveEdit(); // the conflict's read fails: the next Save reads first
      const release = holdNext(server, 'GET', ONE);
      const saving = editor.saveEdit();
      editor.closeEdit();
      release();
      expect(await saving).toEqual({ ok: false, reason: 'dropped' });
      expect([writes().length, editor.editing(), edit()]).toEqual([1, null, null]);
    });

    it('does not reopen a composer whose kept draft is blank', async () => {
      keepDraft(ANNA.user.id, 'FLT-449#comment', JSON.stringify({ markdown: ' \n', id: 'x' }));
      const { editor } = await withComment();
      expect(editor.composerOpen()).toBe(false);
    });

    it('drops both kept drafts when another person signs in', async () => {
      const { editor } = await withComment();
      editor.openComposer();
      editor.typeComment('Mine');
      editor.openEdit(COMMENT);
      editor.typeEdit('Mine');
      keepOnlyDraftsOf(PIOTR.user.id);
      expect([composer(), edit()]).toEqual([null, null]);
    });
  });
});
