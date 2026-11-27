import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DeletedIssueItem, DeletedIssueList } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { fleetIssue } from '../issues/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { reordering } from '../ui/atoms/reorder-motion';
import { NOW } from '../ui/format/now';
import { DeletedSection } from './deleted-section';
import { SettingsStore } from './settings.store';
import { FLEET_SETTINGS, PIOTR_REF, answered, deletedItem, refused, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const LIST = 'GET /projects/FLT/deleted-issues';
// Local times: the day a time falls on is the viewer's.
const CLOCK = new Date(2026, 10, 27, 14, 0);
const hoursAgo = (hours: number) => new Date(CLOCK.getTime() - hours * 3_600_000).toISOString();
const TYPED = { prototype: { types: null } };

const ROUTE = deletedItem(221, 'Route screen forgets the route after a phone call', {
  at: hoursAgo(2),
});
const OFFLINE = deletedItem(180, 'Driver app works offline in tunnels and car parks', {
  at: hoursAgo(20),
  by: PIOTR_REF,
});
const SCANNER = deletedItem(97, 'Depot floor scanner times out', {
  at: new Date(2026, 10, 3, 9, 0).toISOString(),
  restorable: false,
});
const page = (items: DeletedIssueItem[], nextCursor: string | null = null): DeletedIssueList => ({
  items,
  nextCursor,
});
const FIRST = page([ROUTE, OFFLINE, SCANNER]);

/** An answer the spec lets through when it chooses. */
function gated(reply: Reply): { reply: () => Promise<Reply>; open: () => void } {
  let open: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => (open = resolve));
  return { reply: async () => (await wait, reply), open };
}

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { gates?: Record<string, () => Promise<Reply>> } = {},
) {
  const server = fakeServer({ 'GET /projects/FLT/settings': ok(FLEET_SETTINGS), ...routes });
  const gates = options.gates ?? {};
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input).replace('/api/v1', '');
    const gate = gates[`${(init?.method ?? 'GET').toUpperCase()} ${url}`];
    if (gate) {
      const reply = await gate();
      const once = fakeServer({ [`${(init?.method ?? 'GET').toUpperCase()} ${url}`]: reply });
      server.calls.push({
        method: (init?.method ?? 'GET').toUpperCase(),
        path: url,
        body: undefined,
      });
      return once.fetch(input, init);
    }
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: NOW, useValue: () => CLOCK },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toasts = TestBed.inject(ToastService);
  const fixture = TestBed.createComponent(DeletedSection);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  await settle();
  const rows = () => [...el.querySelectorAll<HTMLLIElement>('li.wl-row')];
  const keys = () => rows().map((row) => text(row.querySelector('app-issue-key.key')));
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => (node.getAttribute('aria-label') ?? text(node)) === name,
    );
  const sent = (method: string) =>
    server.calls.filter((call) => call.method === method).map((call) => call.path);
  return { fixture, el, server, store, toasts, settle, rows, keys, button, sent };
}

describe('DeletedSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    document.body.replaceChildren();
  });

  it('lists the deleted issues newest first under its heading and lead, in one card, with no number anywhere', async () => {
    const { el, keys, rows, sent } = await render({ [LIST]: ok(FIRST) });
    expect(text(el.querySelector('h2'))).toBe('Deleted issues');
    expect(text(el.querySelector('.lead'))).toBe('Issues deleted in Fleet, the most recent first.');
    expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-97']);
    expect(el.querySelectorAll('.wl-card').length).toBe(1);
    expect(el.querySelector('.wl-card ul.wl-list')?.getAttribute('aria-label')).toBe(
      'Deleted issues',
    );
    expect(rows()[1]?.querySelector('time')?.textContent?.trim()).toBe('20 hours ago');
    expect(text(rows()[2]?.querySelector('.cannot'))).toBe('Cannot be restored');
    expect(sent('GET')).toContain('/projects/FLT/deleted-issues');
    // No count: every digit on screen is in a key or a time.
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('app-issue-key, time, .tw\\:sr-only').forEach((node) => node.remove());
    expect(clone.textContent ?? '').not.toMatch(/\d/);
  });

  it.each(['Member', 'Viewer'] as const)(
    'shows a %s the heading and one line, and asks for nothing',
    async (role) => {
      const { el, sent } = await render({
        'GET /projects/FLT/settings': ok(settingsAs(role)),
        [LIST]: ok(FIRST),
      });
      expect(text(el.querySelector('h2'))).toBe('Deleted issues');
      expect(text(el.querySelector('p'))).toBe('Deleted issues are shown to the project’s Admins.');
      expect(el.querySelector('ul')).toBeNull();
      expect(sent('GET').filter((path) => path.includes('deleted-issues'))).toEqual([]);
    },
  );

  it('shows four skeleton rows while the first page is on its way, then the rows', async () => {
    const answer = gated(ok(FIRST));
    const { el, settle, keys } = await render({}, { gates: { [LIST]: answer.reply } });
    expect(text(el.querySelector('[role="status"]'))).toBe('Loading the deleted issues…');
    expect(el.querySelectorAll('[aria-hidden="true"] .wl-row').length).toBe(4);
    answer.open();
    await settle();
    expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-97']);
  });

  it('shows the framed failure with Try again when the first page fails, and the rows after it', async () => {
    const { el, settle, keys, button } = await render({ [LIST]: ['offline', ok(FIRST)] });
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'The deleted issues could not be loaded.',
    );
    button('Try again')?.click();
    await settle();
    await vi.waitFor(() => expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-97']));
  });

  it('shows the app’s empty state, with no card, when nothing was deleted', async () => {
    const { el } = await render({ [LIST]: ok(page([])) });
    const empty = el.querySelector('app-empty-state');
    // As Fields' empty state: one sentence, no heading of its own.
    expect(empty?.querySelector('h2')).toBeNull();
    expect(text(empty?.querySelector('p'))).toBe('Nothing has been deleted in Fleet.');
    expect(empty?.querySelector('app-icon[art]')).not.toBeNull();
    expect(el.querySelector('.wl-card')).toBeNull();
  });

  it('draws no Restore in an archived project', async () => {
    const { el, rows } = await render({
      'GET /projects/FLT/settings': ok(
        answered(FLEET_SETTINGS, { archivedAt: '2026-11-20T09:00:00.000Z' }),
      ),
      [LIST]: ok(FIRST),
    });
    expect(rows().length).toBe(3);
    expect(el.querySelector('li button')).toBeNull();
  });

  describe('Show more', () => {
    const NEXT = `${LIST}?cursor=page-2`;
    const LATER = deletedItem(60, 'Stop list keeps a cancelled stop', { at: hoursAgo(300) });

    it('brings the next page under the rows, focus on the first that arrived, and goes with the last page', async () => {
      const { el, keys, button, settle } = await render({
        [LIST]: ok(page([ROUTE, OFFLINE], 'page-2')),
        [NEXT]: ok(page([LATER])),
      });
      expect(text(el.querySelector('.foot button'))).toBe('Show more');
      button('Show more')?.click();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-60']));
      await settle();
      expect(el.querySelector('.foot')).toBeNull();
      expect(document.activeElement).toBe(el.querySelectorAll('li a.wl-row-link')[2]);
    });

    it('says a later page that failed in a toast, keeps Show more, and takes the toast away when a later try loads', async () => {
      const { keys, button, toasts, settle } = await render({
        [LIST]: ok(page([ROUTE, OFFLINE], 'page-2')),
        [NEXT]: ['offline', ok(page([LATER]))],
      });
      button('Show more')?.click();
      await vi.waitFor(() =>
        expect(toasts.current()).toMatchObject({
          text: 'More deleted issues could not be loaded. Try again.',
          tone: 'failure',
        }),
      );
      await settle();
      expect(keys()).toEqual(['FLT-221', 'FLT-180']);
      button('Show more')?.click();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-60']));
      expect(toasts.current()).toBeNull();
    });
  });

  describe('Restore from a row', () => {
    const RESTORE = 'POST /issues/FLT-221/restore';

    /** A browser with typed view transitions: records the lists each reorder slides. */
    function slides(): string[][] {
      const seen: string[][] = [];
      vi.stubGlobal('ViewTransition', TYPED);
      Object.assign(document, {
        startViewTransition: ({ update, types }: { update: () => void; types: string[] }) => {
          seen.push([...types, ...reordering()]);
          update();
          return { finished: Promise.resolve() };
        },
      });
      return seen;
    }

    it('is busy while it runs, others usable; restored, the row leaves inside the reorder motion, focus on the next Restore, the toast with Undo', async () => {
      const seen = slides();
      const answer = gated({ status: 200, body: restoredIssue('FLT-221') });
      const { el, keys, button, toasts, settle } = await render(
        { [LIST]: ok(FIRST) },
        { gates: { [RESTORE]: answer.reply } },
      );
      button('Restore FLT-221')?.focus();
      button('Restore FLT-221')?.click();
      await settle();
      expect(button('Restore FLT-221')?.getAttribute('aria-busy')).toBe('true');
      expect(button('Restore FLT-180')?.hasAttribute('aria-disabled')).toBe(false);
      // No row ever leaves with animate.leave: the reorder's pictures carry it.
      expect(el.querySelector('[animate\\.leave]')).toBeNull();
      answer.open();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-180', 'FLT-97']));
      await settle();
      expect(seen).toEqual([['reorder', 'deleted-issues']]);
      expect(document.activeElement).toBe(button('Restore FLT-180'));
      expect(toasts.current()).toMatchObject({ text: 'FLT-221 restored.', tone: 'done' });
      expect(toasts.current()?.action?.label).toBe('Undo');
    });

    it('puts focus on the previous row’s Restore after the last row, and on the heading after the only one', async () => {
      const { el, button, settle, keys } = await render({
        [LIST]: ok(page([OFFLINE, ROUTE])),
        [RESTORE]: { status: 200, body: restoredIssue('FLT-221') },
        'POST /issues/FLT-180/restore': { status: 200, body: restoredIssue('FLT-180') },
      });
      button('Restore FLT-221')?.focus();
      button('Restore FLT-221')?.click();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-180']));
      await settle();
      expect(document.activeElement).toBe(button('Restore FLT-180'));
      button('Restore FLT-180')?.click();
      await vi.waitFor(() => expect(el.querySelector('app-empty-state')).not.toBeNull());
      await settle();
      expect(document.activeElement).toBe(el.querySelector('h2'));
    });

    it('Undo deletes it again: the row back where it was, inert until the answer, then deleted by you just now', async () => {
      const seen = slides();
      const again = gated({ status: 204 });
      const { rows, keys, button, toasts, settle, sent } = await render(
        { [LIST]: ok(FIRST), [RESTORE]: { status: 200, body: restoredIssue('FLT-221') } },
        { gates: { 'DELETE /issues/FLT-221': again.reply } },
      );
      button('Restore FLT-221')?.click();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-180', 'FLT-97']));
      toasts.current()?.action?.run();
      await settle();
      expect(keys()).toEqual(['FLT-221', 'FLT-180', 'FLT-97']);
      expect(rows()[0]?.hasAttribute('inert')).toBe(true);
      // A second press sends nothing more.
      toasts.current()?.action?.run();
      // The toast's Undo goes with its answer, and focus with it.
      (document.activeElement as HTMLElement | null)?.blur();
      again.open();
      await vi.waitFor(() => expect(rows()[0]?.hasAttribute('inert')).toBe(false));
      await settle();
      expect(sent('DELETE')).toEqual(['/issues/FLT-221']);
      expect(seen.map((each) => each.join(' '))).toEqual([
        'reorder deleted-issues',
        'reorder deleted-issues',
      ]);
      const link = rows()[0]?.querySelector('a');
      const said = document.getElementById(link?.getAttribute('aria-describedby') ?? '');
      expect(text(said)).toBe('Deleted by Anna K. just now.');
      expect(toasts.current()).toMatchObject({ text: 'FLT-221 deleted.', tone: 'done' });
      expect(toasts.current()?.action).toBeUndefined();
      expect(document.activeElement).toBe(button('Restore FLT-221'));
    });

    it('takes the row away again when its Undo is refused, and says so with no Undo', async () => {
      const { keys, button, toasts, settle } = await render({
        [LIST]: ok(FIRST),
        [RESTORE]: { status: 200, body: restoredIssue('FLT-221') },
        'DELETE /issues/FLT-221': refused(500, 'internal'),
      });
      button('Restore FLT-221')?.click();
      await vi.waitFor(() => expect(keys()).toEqual(['FLT-180', 'FLT-97']));
      toasts.current()?.action?.run();
      await vi.waitFor(() =>
        expect(toasts.current()?.text).toBe('FLT-221 was not deleted again. Open it to delete it.'),
      );
      await settle();
      expect(keys()).toEqual(['FLT-180', 'FLT-97']);
      expect(toasts.current()?.action).toBeUndefined();
    });

    it.each([
      [
        refused(409, 'restore_retired'),
        'FLT-221 cannot be restored: its status or type was retired after it was deleted.',
        ['FLT-221', 'FLT-180', 'FLT-97'],
        true,
      ],
      [
        refused(404, 'issue_not_found'),
        'FLT-221 is no longer there.',
        ['FLT-180', 'FLT-97'],
        false,
      ],
      [
        refused(500, 'internal'),
        'FLT-221 was not restored. Try again from Settings, Deleted issues.',
        ['FLT-221', 'FLT-180', 'FLT-97'],
        false,
      ],
    ])(
      'says a refused restore (%j) and keeps or takes the row',
      async (reply, words, left, cannot) => {
        const { rows, keys, button, toasts, settle } = await render({
          [LIST]: ok(FIRST),
          [RESTORE]: reply,
        });
        button('Restore FLT-221')?.focus();
        button('Restore FLT-221')?.click();
        await vi.waitFor(() => expect(toasts.current()?.text).toBe(words));
        await settle();
        expect(keys()).toEqual(left);
        expect(toasts.current()?.action).toBeUndefined();
        if (cannot) expect(text(rows()[0]?.querySelector('.cannot'))).toBe('Cannot be restored');
        expect(document.activeElement).not.toBe(document.body);
      },
    );

    it('reads the project again when the person is no longer an Admin: the one line, the refusal, focus on the heading', async () => {
      const { el, store, toasts, button, settle } = await render({
        'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(settingsAs('Member'))],
        [LIST]: ok(FIRST),
        [RESTORE]: refused(403, 'forbidden'),
      });
      button('Restore FLT-221')?.focus();
      button('Restore FLT-221')?.click();
      await vi.waitFor(() => expect(store.project()?.role).toBe('Member'));
      await settle();
      expect(text(el.querySelector('p'))).toBe('Deleted issues are shown to the project’s Admins.');
      expect(el.querySelector('ul')).toBeNull();
      expect(toasts.current()?.text).toBe('You can no longer change issues in this project.');
      expect(document.activeElement).toBe(el.querySelector('h2'));
    });

    it('reads the project again when a later page answers 404', async () => {
      const { el, store, toasts, button, settle } = await render({
        'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(settingsAs('Member'))],
        [LIST]: ok(page([ROUTE], 'page-2')),
        [`${LIST}?cursor=page-2`]: refused(404, 'project_not_found'),
      });
      button('Show more')?.focus();
      button('Show more')?.click();
      await vi.waitFor(() => expect(store.project()?.role).toBe('Member'));
      await settle();
      expect(text(el.querySelector('p'))).toBe('Deleted issues are shown to the project’s Admins.');
      expect(toasts.current()?.text).toBe('You can no longer change issues in this project.');
      expect(document.activeElement).toBe(el.querySelector('h2'));
    });
  });
});

/** The issue a restore answers: only its key matters here. */
const restoredIssue = (key: string) => fleetIssue({ key });
