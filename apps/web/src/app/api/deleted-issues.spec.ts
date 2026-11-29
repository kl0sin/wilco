import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SAVE_MESSAGES } from '../issues/save-messages';
import { fleetIssue } from '../issues/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { DeletedIssues } from './deleted-issues';
import { fakeServer, type Reply } from './testing';

const refused = (status: number, code: string): Reply => ({
  status,
  body: { statusCode: status, code, message: code },
});
const PAGE = {
  items: [
    {
      id: '019aa0c0-0000-7000-8000-000000001221',
      key: 'FLT-221',
      title: 'Route screen forgets the route after a phone call',
      type: {
        id: '019aa0c0-0000-7000-8000-000000000302',
        name: 'Bug',
        icon: 'bug',
        level: 'standard',
      },
      epicColor: null,
      deleted: {
        at: '2026-11-27T10:00:00.000Z',
        by: { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
      },
      restorable: true,
    },
  ],
  nextCursor: 'next-page',
};

function setup(routes: Record<string, Reply | readonly Reply[]>) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionStore, useValue: { refresh: () => Promise.resolve() } },
    ],
  });
  return { service: TestBed.inject(DeletedIssues), calls: server.calls };
}

describe('DeletedIssues', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a page of the project’s deleted issues, passing the cursor on', async () => {
    const { service, calls } = setup({
      'GET /projects/FLT/deleted-issues': { status: 200, body: PAGE },
      'GET /projects/FLT/deleted-issues?cursor=a%2Fb': {
        status: 200,
        body: { ...PAGE, nextCursor: null },
      },
    });
    expect(await service.list('FLT')).toEqual({ ok: true, page: PAGE });
    expect(await service.list('FLT', 'a/b')).toEqual({
      ok: true,
      page: { ...PAGE, nextCursor: null },
    });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      'GET /projects/FLT/deleted-issues',
      'GET /projects/FLT/deleted-issues?cursor=a%2Fb',
    ]);
  });

  it('says a list that is not there for this person (404) apart from one that failed', async () => {
    const { service } = setup({
      'GET /projects/FLT/deleted-issues': [refused(404, 'project_not_found'), 'offline'],
    });
    expect(await service.list('FLT')).toEqual({ ok: false, reason: 'gone' });
    expect(await service.list('FLT')).toEqual({ ok: false, reason: 'failed' });
  });

  it.each([
    [{ status: 200, body: fleetIssue({ key: 'FLT-221' }) }, { ok: true }],
    [refused(403, 'forbidden'), { ok: false, reason: 'forbidden' }],
    [refused(404, 'issue_not_found'), { ok: false, reason: 'gone' }],
    [refused(409, 'project_archived'), { ok: false, reason: 'archived' }],
    [refused(409, 'restore_retired'), { ok: false, reason: 'retired' }],
    [refused(500, 'internal'), { ok: false, reason: 'failed' }],
    ['offline' as const, { ok: false, reason: 'failed' }],
  ])('maps a restore’s answer %j to its outcome', async (reply, outcome) => {
    const { service, calls } = setup({ 'POST /issues/FLT-221/restore': reply });
    expect(await service.restore('FLT-221')).toMatchObject(outcome);
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/issues/FLT-221/restore' });
  });

  it.each([
    [{ status: 204 }, { ok: true }],
    [refused(403, 'forbidden'), { ok: false, reason: 'forbidden' }],
    [refused(404, 'issue_not_found'), { ok: false, reason: 'gone' }],
    [refused(409, 'project_archived'), { ok: false, reason: 'archived' }],
    ['offline' as const, { ok: false, reason: 'failed' }],
  ])('maps a second delete’s answer %j to its outcome', async (reply, outcome) => {
    const { service, calls } = setup({ 'DELETE /issues/FLT-221': reply });
    expect(await service.deleteAgain('FLT-221')).toEqual(outcome);
    expect(calls[0]).toMatchObject({ method: 'DELETE', path: '/issues/FLT-221' });
  });

  it('words each refusal as the design writes it, the role and archive texts as every refused change of an issue', () => {
    const { service } = setup({});
    const restore = (reason: Parameters<DeletedIssues['refusalText']>[1]) =>
      service.refusalText('FLT-221', reason, 'restore');
    expect(restore('forbidden')).toBe('You can no longer change issues in this project.');
    expect(restore('forbidden')).toBe(SAVE_MESSAGES.forbidden);
    expect(restore('archived')).toBe('This project is archived.');
    expect(restore('archived')).toBe(SAVE_MESSAGES.archived);
    expect(restore('retired')).toBe(
      'FLT-221 cannot be restored: its status or type was retired after it was deleted.',
    );
    expect(restore('gone')).toBe('FLT-221 is no longer there.');
    expect(restore('failed')).toBe(
      'FLT-221 was not restored. Try again from Settings, Deleted issues.',
    );
    const again = (reason: Parameters<DeletedIssues['refusalText']>[1]) =>
      service.refusalText('FLT-221', reason, 'delete');
    expect(again('forbidden')).toBe(SAVE_MESSAGES.forbidden);
    expect(again('archived')).toBe(SAVE_MESSAGES.archived);
    expect(again('gone')).toBe('FLT-221 is no longer there.');
    expect(again('failed')).toBe('FLT-221 was not deleted again. Open it to delete it.');
  });

  // Deleted issues plan task 3.3: the delete toast's Undo, which outlives the issue page.
  describe('undoDelete', () => {
    /** Signed in as Anna on the issue list the delete opened, with the restore held until `release`. */
    async function onTheList(reply: Reply) {
      let release = () => undefined as void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const server = fakeServer({ 'POST /issues/FLT-449/restore': reply });
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input).endsWith('/restore')) await held;
        return server.fetch(input, init);
      });
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            { path: 'projects/:key', children: [] },
            { path: 'projects/:key/board', children: [] },
            { path: 'issues/:key', children: [] },
          ]),
          { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
        ],
      });
      await TestBed.inject(SessionStore).load();
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/projects/FLT');
      const toasts = TestBed.inject(ToastService);
      const service = TestBed.inject(DeletedIssues);
      const toast = () => {
        const current = toasts.current();
        return current && [current.text, current.tone, current.link, current.action?.label];
      };
      return { service, router, toast, release, calls: server.calls };
    }
    const RESTORED = { status: 200, body: fleetIssue() };

    it('says "Restoring FLT-449…" with no action while it runs, so a second press sends nothing', async () => {
      const { service, toast, release, calls } = await onTheList(RESTORED);
      const undo = service.undoDelete('FLT-449', '/projects/FLT');
      expect(toast()).toEqual(['Restoring FLT-449…', 'done', undefined, undefined]);
      void service.undoDelete('FLT-449', '/projects/FLT');
      release();
      await undo;
      expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
    });

    it('restored on the page it was shown on: opens the issue, then "FLT-449 restored." with no Undo', async () => {
      const { service, router, toast, release } = await onTheList(RESTORED);
      const undo = service.undoDelete('FLT-449', '/projects/FLT');
      release();
      await undo;
      expect(router.url).toBe('/issues/FLT-449');
      expect(toast()).toEqual(['FLT-449 restored.', 'done', undefined, undefined]);
    });

    // Issue preview design, "Full editing in a frame": a delete from a frame reopens the frame on the restored issue.
    it('restored with a reopen from a frame: the frame opens again in place of the page, then "FLT-449 restored."', async () => {
      const { service, router, toast, release } = await onTheList(RESTORED);
      const reopened: string[] = [];
      const undo = service.undoDelete('FLT-449', '/projects/FLT', async () => {
        await router.navigateByUrl('/projects/FLT?peek=FLT-449');
        reopened.push(router.url);
      });
      release();
      await undo;
      expect([reopened, router.url, toast()]).toEqual([
        ['/projects/FLT?peek=FLT-449'],
        '/projects/FLT?peek=FLT-449',
        ['FLT-449 restored.', 'done', undefined, undefined],
      ]);
    });

    it('restored after the person went elsewhere: they stay, and the toast offers Open', async () => {
      const { service, router, toast, release } = await onTheList(RESTORED);
      const undo = service.undoDelete('FLT-449', '/projects/FLT');
      await router.navigateByUrl('/projects/FLT/board');
      release();
      await undo;
      expect(router.url).toBe('/projects/FLT/board');
      expect(toast()).toEqual(['FLT-449 restored.', 'done', ['/issues', 'FLT-449'], undefined]);
    });

    it.each([
      [refused(403, 'forbidden'), 'You can no longer change issues in this project.'],
      [refused(409, 'project_archived'), 'This project is archived.'],
      [
        refused(409, 'restore_retired'),
        'FLT-449 cannot be restored: its status or type was retired after it was deleted.',
      ],
      [refused(404, 'issue_not_found'), 'FLT-449 is no longer there.'],
      ['offline' as const, 'FLT-449 was not restored. Try again from Settings, Deleted issues.'],
    ])('refused (%j): says why and stays on the list', async (reply, said) => {
      const { service, router, toast, release } = await onTheList(reply);
      const undo = service.undoDelete('FLT-449', '/projects/FLT');
      release();
      await undo;
      expect(router.url).toBe('/projects/FLT');
      expect(toast()).toEqual([said, 'failure', undefined, undefined]);
    });
  });
});
