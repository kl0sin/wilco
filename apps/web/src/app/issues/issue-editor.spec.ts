import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { keepDraft, readDraft } from '../session/drafts';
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
  const writes = () => server.calls.filter((call) => call.method !== 'GET');
  return { editor, store: TestBed.inject(IssueStore), writes, server };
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

  it('drops a save that worked when the next visit began while its history was read again', async () => {
    const { editor, server } = await setup({
      'PATCH /issues/FLT-449': ok(fleetIssue({ version: 4, title: 'New' })),
    });
    let release = () => undefined as void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const history = () => server.calls.filter((call) => call.path.endsWith('/activity')).length;
    const before = history();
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
    editor.editTitle('Sign-in loop with single sign-on');
    const saving = editor.saveTitle('New');
    await vi.waitFor(() => expect(history()).toBe(before + 1)); // the PATCH answered, the history re-read is held
    await editor.open('FLT-449', always);
    editor.editTitle('Typed on the next visit');
    release();
    expect(await saving).toEqual({ ok: false, reason: 'dropped' });
    expect([editor.editingTitle(), editor.titleDraft()]).toEqual([true, 'Typed on the next visit']);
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
          issues: [{ key: 'FLT-449', sprint: null }],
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
});
