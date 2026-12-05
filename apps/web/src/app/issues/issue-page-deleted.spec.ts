import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { DeletedIssue, Me, ProjectDetail } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { CommandRegistry } from '../commands/command-registry';
import { readRecentIssues, rememberIssue } from '../commands/recent-issues';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { IssuePage } from './issue-page';
import { IssueStore } from './issue.store';
import { FLEET, fleetIssue } from './testing';
import { CODE_PROJECT, DSP_224_CODE } from '../code/testing';
import { setRoute } from '../../route-testing';

// The deleted issue's own page, for Admins (deleted issues design, "The web: a deleted issue's page, for Admins"; plan task 2.5).
const ok = (body: unknown): Reply => ({ status: 200, body });
const NOT_FOUND: Reply = {
  status: 404,
  body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
};
const refused = (status: number, code: string): Reply => ({
  status,
  body: { statusCode: status, code, message: code },
});
// Local times: the day a time falls on is the viewer's.
const CLOCK = new Date(2026, 10, 27, 14, 0);
const ANNA_REF = { id: ANNA.user.id, name: 'Anna K.', image: null };
const LIVE = fleetIssue({
  key: 'FLT-221',
  title: 'Route screen forgets the route after a phone call',
  description: 'After a call the route screen shows the depot.',
});
const deletedIssue = (rest: Partial<DeletedIssue> = {}): DeletedIssue => ({
  ...LIVE,
  deleted: { at: new Date(2026, 10, 27, 12, 0).toISOString(), by: ANNA_REF },
  restorable: true,
  ...rest,
});
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const as = (role: ProjectDetail['role'], rest: Partial<ProjectDetail> = {}): ProjectDetail => ({
  ...FLEET,
  role,
  ...rest,
});

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me; held?: Record<string, Promise<void>>; wait?: boolean } = {},
) {
  const server = fakeServer({
    'GET /issues/FLT-221': NOT_FOUND,
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-221/deleted': ok(deletedIssue()),
    'GET /issues/FLT-221/activity': ok({ items: [], nextCursor: null }),
    'GET /issues/FLT-221/links': ok({ items: [] }),
    ...routes,
  });
  const holding = new Map(Object.entries(options.held ?? {}));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const key = `${(init?.method ?? 'GET').toUpperCase()} ${String(input).replace('/api/v1', '')}`;
    const wait = holding.get(key);
    holding.delete(key);
    await wait;
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
      { provide: NOW, useValue: () => CLOCK },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key: 'FLT-221' });
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };
  if (options.wait === false) fixture.detectChanges();
  else await settle();
  const banner = () => el.querySelector('app-banner.deleted');
  const sent = () => server.calls.map((call) => `${call.method} ${call.path}`);
  const restore = () => banner()?.querySelector<HTMLButtonElement>('button[data-restore]') ?? null;
  const hold = (key: string, until: Promise<void>) => holding.set(key, until);
  return { fixture, el, server, settle, banner, sent, restore, hold };
}

describe('IssuePage, a deleted issue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('shows an Admin the issue read-only under the banner with Restore, after the 404 and the project, and nothing else', async () => {
    const { el, banner, sent, restore } = await render({});
    expect(tidy(banner()?.querySelector('p')?.textContent)).toBe(
      'FLT-221 was deleted by Anna K. 2 hours ago. Only Admins see this page.',
    );
    expect(banner()?.querySelector('app-icon')).not.toBeNull();
    expect([tidy(restore()?.textContent), restore()?.classList.contains('wl-btn--ink')]).toEqual([
      'Restore',
      true,
    ]);
    // The banner stands above the key line, as the archived banner does.
    const heading = el.querySelector('.heading');
    expect(heading?.firstElementChild?.matches('app-banner.deleted')).toBe(true);
    expect(tidy(el.querySelector('app-issue-key')?.textContent)).toBe('FLT-221');
    expect(tidy(el.querySelector('h1')?.textContent)).toBe(
      'Route screen forgets the route after a phone call',
    );
    expect(el.querySelector('app-description-card')?.textContent).toContain(
      'After a call the route screen shows the depot.',
    );
    expect(el.querySelector('app-details-rail')).not.toBeNull();
    // No Links, no Activity, no composer.
    expect(el.querySelector('app-links-section')).toBeNull();
    expect(el.querySelector('app-activity-section')).toBeNull();
    // Nothing that changes the issue: no Send to, no pickers, no Edit, no copy line; the one button on the page is Restore.
    const buttons = [...el.querySelectorAll('button')].filter(
      (button) => !button.closest('app-banner'),
    );
    expect(buttons.map((button) => tidy(button.textContent))).toEqual([]);
    expect(el.querySelector('[role="combobox"], [aria-haspopup="listbox"]')).toBeNull();
    // The project's code settings are asked for beside the issue (code-and-releases design, "The issue page"); the issue's own code never.
    expect(sent()).toEqual([
      'GET /projects/FLT/code',
      'GET /issues/FLT-221',
      'GET /projects/FLT',
      'GET /issues/FLT-221/deleted',
    ]);
  });

  it.each(['Member', 'Viewer'] as const)(
    'shows a %s today’s “Issue not found”, with exactly the requests of a key never used',
    async (role) => {
      const { el, sent } = await render({ 'GET /projects/FLT': ok(as(role)) }, { me: PIOTR });
      expect(tidy(el.querySelector('h1')?.textContent)).toBe('Issue not found');
      expect(el.querySelector('app-banner.deleted')).toBeNull();
      expect(sent()).toEqual([
        'GET /projects/FLT/code',
        'GET /issues/FLT-221',
        'GET /projects/FLT',
      ]);
    },
  );

  it('draws no epic section for a deleted epic, and asks for nothing of it (plan call 9)', async () => {
    const epicType = FLEET.types.find((each) => each.level === 'epic');
    const { el, sent } = await render({
      'GET /issues/FLT-221/deleted': ok(
        deletedIssue({ type: epicType!, epicColor: 'violet', children: null }),
      ),
    });
    expect(el.querySelector('app-banner.deleted')).not.toBeNull();
    expect(el.querySelector('app-epic-section, .epic-room')).toBeNull();
    // The project's code settings are asked for beside the issue (code-and-releases design, "The issue page"); the issue's own code never.
    expect(sent()).toEqual([
      'GET /projects/FLT/code',
      'GET /issues/FLT-221',
      'GET /projects/FLT',
      'GET /issues/FLT-221/deleted',
    ]);
  });

  it('draws no Code section and no Copy branch name on a deleted issue, and never asks for its code', async () => {
    const { el, sent } = await render({
      'GET /projects/FLT/code': ok(CODE_PROJECT),
      'GET /issues/FLT-221/code': ok(DSP_224_CODE),
    });
    expect(el.querySelector('app-banner.deleted')).not.toBeNull();
    expect(el.querySelector('app-code-section, .code-room')).toBeNull();
    expect(el.textContent).not.toContain('Copy branch name');
    expect(sent()).not.toContain('GET /issues/FLT-221/code');
  });

  it('shows an Admin “Issue not found” when the deleted read answers 404 too', async () => {
    const { el } = await render({ 'GET /issues/FLT-221/deleted': NOT_FOUND });
    expect(tidy(el.querySelector('h1')?.textContent)).toBe('Issue not found');
  });

  it('shows the page’s skeleton through both reads, never “Issue not found” first', async () => {
    let open: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (open = resolve));
    const { el, fixture, settle } = await render(
      {},
      { held: { 'GET /issues/FLT-221/deleted': held }, wait: false },
    );
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('app-page-state[kind="loading"]')).not.toBeNull();
    });
    expect(el.querySelector('app-page-state[kind="loading"]')).not.toBeNull();
    expect(el.textContent).not.toContain('Issue not found');
    open();
    await settle();
    expect(el.querySelector('app-banner.deleted')).not.toBeNull();
  });

  it.each([
    [
      new Date(2026, 10, 26, 9, 0),
      'FLT-221 was deleted by Anna K. yesterday. Only Admins see this page.',
    ],
    [
      new Date(2026, 10, 3, 9, 0),
      'FLT-221 was deleted by Anna K. on 3 Nov. Only Admins see this page.',
    ],
  ])('words a deletion at %s in the banner as “%s”', async (at, words) => {
    const { banner } = await render({
      'GET /issues/FLT-221/deleted': ok(
        deletedIssue({ deleted: { at: at.toISOString(), by: ANNA_REF } }),
      ),
    });
    expect(tidy(banner()?.querySelector('p')?.textContent)).toBe(words);
  });

  it('says why it cannot be restored and offers no Restore; in an archived project, no Restore under the archived banner', async () => {
    const retired = await render({
      'GET /issues/FLT-221/deleted': ok(deletedIssue({ restorable: false })),
    });
    expect(tidy(retired.banner()?.querySelector('p')?.textContent)).toBe(
      'FLT-221 was deleted by Anna K. 2 hours ago. Only Admins see this page. It cannot be restored: its status or type was retired after it was deleted.',
    );
    expect(retired.restore()).toBeNull();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const archived = await render({
      'GET /projects/FLT': ok(as('Admin', { archivedAt: '2026-11-20T09:00:00.000Z' })),
    });
    const banners = [...archived.el.querySelectorAll('.heading app-banner')];
    expect(banners.map((each) => each.className.includes('deleted'))).toEqual([false, true]);
    expect(archived.restore()).toBeNull();
  });

  it('is never ready: no Recent, no command menu verbs, no L key, and the store says deleted', async () => {
    const { el, fixture, settle } = await render({});
    const store = fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueStore);
    expect(store.state()).toBe('deleted');
    expect(readRecentIssues(ANNA.user.id)).toEqual([]);
    expect(TestBed.inject(CommandRegistry).page()?.().verbs ?? []).toEqual([]);
    // No "More for FLT-221" on the key line (deleted issues plan task 3.1): an Admin's deleted page offers no Delete.
    expect(el.querySelector('app-issue-header .keyline button')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true }));
    await settle();
    expect(el.querySelector('app-link-picker')).toBeNull();
  });

  it('restores from the banner: the live page with the h1 focused, the toast with Undo; the deleted page stays up until the live one is read', async () => {
    let open: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (open = resolve));
    const { el, fixture, banner, restore, settle, sent } = await render(
      {
        'GET /issues/FLT-221': [NOT_FOUND, ok(LIVE)],
        'POST /issues/FLT-221/restore': ok(LIVE),
      },
      { held: { 'POST /issues/FLT-221/restore': held } },
    );
    restore()?.focus();
    restore()?.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(restore()?.getAttribute('aria-busy')).toBe('true');
    });
    open();
    await vi.waitFor(() => expect(el.querySelector('app-links-section')).not.toBeNull());
    await settle();
    expect(banner()).toBeNull();
    expect(el.querySelector('app-page-state[kind="loading"]')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('h1'));
    const toast = TestBed.inject(ToastService).current();
    expect([toast?.text, toast?.tone, toast?.action?.label]).toEqual([
      'FLT-221 restored.',
      'done',
      'Undo',
    ]);
    expect(sent()).toContain('POST /issues/FLT-221/restore');
  });

  it('moves focus from Restore to the h1 as soon as the restore answers, before the live page is read, so it never falls to the body', async () => {
    let open: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (open = resolve));
    const { el, banner, restore, settle, hold } = await render({
      'GET /issues/FLT-221': [NOT_FOUND, ok(LIVE)],
      'POST /issues/FLT-221/restore': ok(LIVE),
    });
    hold('GET /issues/FLT-221', held);
    const h1 = el.querySelector('h1');
    restore()?.focus();
    restore()?.click();
    // The live page's read is held: the banner and its Restore are still drawn, focus is already on the same h1.
    await vi.waitFor(() => expect(document.activeElement).toBe(h1));
    expect(banner()).not.toBeNull();
    open();
    await vi.waitFor(() => expect(banner()).toBeNull());
    await settle();
    expect(el.querySelector('h1')).toBe(h1);
    expect(document.activeElement).toBe(h1);
  });

  it('Undo of the banner’s restore deletes it again, takes it out of Recent and shows the deleted page with “deleted.”', async () => {
    const { el, restore, settle, sent } = await render({
      'GET /issues/FLT-221': [NOT_FOUND, ok(LIVE), NOT_FOUND],
      'POST /issues/FLT-221/restore': ok(LIVE),
      'DELETE /issues/FLT-221': { status: 204 },
    });
    restore()?.click();
    await vi.waitFor(() => expect(el.querySelector('app-links-section')).not.toBeNull());
    await settle();
    expect(readRecentIssues(ANNA.user.id).map((each) => each.key)).toEqual(['FLT-221']);
    const toasts = TestBed.inject(ToastService);
    toasts.current()?.action?.run();
    await vi.waitFor(() => expect(el.querySelector('app-banner.deleted')).not.toBeNull());
    await settle();
    expect(sent().filter((each) => each.startsWith('DELETE'))).toEqual(['DELETE /issues/FLT-221']);
    expect(readRecentIssues(ANNA.user.id)).toEqual([]);
    expect([toasts.current()?.text, toasts.current()?.action]).toEqual([
      'FLT-221 deleted.',
      undefined,
    ]);
  });

  it('reads the project again when the restore is refused for the role: the banner loses Restore, the refusal said', async () => {
    rememberIssue(ANNA.user.id, { key: 'FLT-1', title: 'x', status: LIVE.status });
    const { restore, settle } = await render({
      'GET /projects/FLT': [ok(FLEET), ok(as('Member'))],
      'POST /issues/FLT-221/restore': refused(403, 'forbidden'),
    });
    restore()?.click();
    await vi.waitFor(() => expect(restore()).toBeNull());
    await settle();
    expect(TestBed.inject(ToastService).current()?.text).toBe(
      'You can no longer change issues in this project.',
    );
  });

  it('never sends the deleted read on a project it can no longer read: a restore answered 404 shows the missing page, led to all projects', async () => {
    const { el, restore, settle, sent } = await render({
      'GET /projects/FLT': [ok(FLEET), NOT_FOUND],
      'POST /issues/FLT-221/restore': NOT_FOUND,
    });
    restore()?.click();
    await vi.waitFor(() =>
      expect(tidy(el.querySelector('h1')?.textContent)).toBe('Issue not found'),
    );
    await settle();
    expect(sent().filter((each) => each.endsWith('/deleted'))).toEqual([
      'GET /issues/FLT-221/deleted',
    ]);
    expect(tidy(el.querySelector('app-page-state a')?.textContent)).toBe('All projects');
  });

  it('shows the failed state when the deleted read fails, and Try again reads both again', async () => {
    const { el, banner, settle } = await render({
      'GET /issues/FLT-221/deleted': ['offline', ok(deletedIssue())],
    });
    expect(el.textContent).toContain('The issue could not be loaded.');
    [...el.querySelectorAll('button')].find((b) => tidy(b.textContent) === 'Try again')?.click();
    await vi.waitFor(() => expect(banner()).not.toBeNull());
    await settle();
  });
});
