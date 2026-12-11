import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import type { Me, WilcoVersion } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { WilcoVersionStore } from '../session/wilco-version';
import { ANNA, PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import { OrgVersionSection, checkedWords } from './org-version-section';

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const ADMIN: Me = { ...ANNA, organisationRole: 'Admin' };
/** Thursday 10 December 2026, 15:00 on the viewer's clock; checked at 09:12 the same day. */
const NOON = new Date(2026, 11, 10, 15, 0);
const CHECKED = new Date(2026, 11, 10, 9, 12).toISOString();
const RELEASES = 'https://github.com/kl0sin/wilco/releases/tag';

function version(overrides: Partial<WilcoVersion> = {}): WilcoVersion {
  return { current: '0.1.1', checkedAt: CHECKED, newest: null, ...overrides };
}
const patch = version({
  newest: {
    version: '0.1.2',
    url: `${RELEASES}/v0.1.2`,
    publishedAt: '2026-12-09T08:00:00Z',
    kind: 'patch',
  },
});
const minor = version({
  newest: {
    version: '0.2.0',
    url: `${RELEASES}/v0.2.0`,
    publishedAt: '2026-12-09T08:00:00Z',
    kind: 'minor',
  },
});

async function render(
  reply: Reply | readonly Reply[],
  options: { me?: Me; fragment?: string | null; appAsked?: boolean } = {},
) {
  const server = fakeServer({ 'GET /organisation/version': reply });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => NOON },
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
      { provide: ActivatedRoute, useValue: { fragment: of(options.fragment ?? null) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  // The app asks as it opens (the sidebar's line injects the store): its ask is out before the section is built.
  if (options.appAsked) {
    TestBed.inject(WilcoVersionStore);
    TestBed.tick();
  }
  const fixture = TestBed.createComponent(OrgVersionSection);
  document.body.append(fixture.nativeElement as HTMLElement);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  };
  await settle();
  const asked = () => server.calls.filter((call) => call.path === '/organisation/version').length;
  /** What the section says, heading by heading and paragraph by paragraph, under its own heading. */
  const lines = () => [...el.querySelectorAll('h3, p')].map(words);
  const links = () =>
    [...el.querySelectorAll('a')].map((a) => [words(a), a.getAttribute('href'), a.target]);
  return { fixture, el, settle, asked, lines, links };
}

describe('OrgVersionSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.querySelectorAll('app-org-version-section').forEach((node) => node.remove());
  });

  it('a patch: what is out with What changed, the running version and the check, then the two commands with Back up first and the pinned tag to change', async () => {
    const { el, lines, links } = await render({ status: 200, body: patch });
    expect(words(el.querySelector('h2'))).toBe('wilco version');
    expect(el.querySelector('section')?.id).toBe('version');
    expect(lines()).toEqual([
      'wilco 0.1.2 is out.',
      'This is 0.1.1. Checked today at 09:12',
      'To update, run these in the install’s folder.Back up first (opens in a new tab)',
      // An install pinned to a full version gets nothing from a pull until the tag names the new one.
      'If WILCO_IMAGE in .env names a full version such as 0.1.1, change it to 0.1.2 first.',
    ]);
    expect(links()).toEqual([
      ['What changed (opens in a new tab)', `${RELEASES}/v0.1.2`, '_blank'],
      [
        'Back up first (opens in a new tab)',
        'https://kl0sin.github.io/wilco/docs/self-host/backups-and-upgrades.html',
        '_blank',
      ],
    ]);
    const block = el.querySelector('app-code-block [role="region"]');
    expect(block?.getAttribute('aria-label')).toBe('Update commands');
    expect(block?.querySelector('pre')?.textContent).toBe(
      'docker compose pull\ndocker compose up -d --wait',
    );
  });

  it('a new minor: Read what to do first, and the tag to change from the running line to the new one, no commands', async () => {
    const { el, lines, links } = await render({ status: 200, body: minor });
    expect(links()).toEqual([
      ['Read what to do first (opens in a new tab)', `${RELEASES}/v0.2.0`, '_blank'],
    ]);
    expect(lines()).toEqual([
      'wilco 0.2.0 is out.',
      'This is 0.1.1. Checked today at 09:12',
      'Change the image tag in .env from 0.1 to 0.2, then pull and start.',
    ]);
    expect(el.querySelector('app-code-block')).toBeNull();
  });

  it('an install pinned to a full version: a patch says the tag to change first, then Back up first and the commands; a minor the tag with whole versions', async () => {
    const pinnedPatch = await render({ status: 200, body: { ...patch, pinned: true } });
    expect(pinnedPatch.lines()).toEqual([
      'wilco 0.1.2 is out.',
      'This is 0.1.1. Checked today at 09:12',
      'Change the image tag in .env from 0.1.1 to 0.1.2 first.',
      'To update, run these in the install’s folder.Back up first (opens in a new tab)',
    ]);
    expect(pinnedPatch.links().map(([words]) => words)).toEqual([
      'What changed (opens in a new tab)',
      'Back up first (opens in a new tab)',
    ]);
    expect(pinnedPatch.el.querySelector('app-code-block pre')?.textContent).toBe(
      'docker compose pull\ndocker compose up -d --wait',
    );
    pinnedPatch.el.remove();
    TestBed.resetTestingModule();
    const pinnedMinor = await render({ status: 200, body: { ...minor, pinned: true } });
    expect(pinnedMinor.lines().at(-1)).toBe(
      'Change the image tag in .env from 0.1.1 to 0.2.0, then pull and start.',
    );
  });

  it('an install known not to be pinned: a patch has no word about a full version', async () => {
    const { lines, el } = await render({ status: 200, body: { ...patch, pinned: false } });
    expect(lines()).toEqual([
      'wilco 0.1.2 is out.',
      'This is 0.1.1. Checked today at 09:12',
      'To update, run these in the install’s folder.Back up first (opens in a new tab)',
    ]);
    expect(el.querySelector('app-code-block')).not.toBeNull();
  });

  it('up to date: the newest, with when it was checked; with no check yet, the version alone', async () => {
    const { lines } = await render({ status: 200, body: version() });
    expect(lines()).toEqual(['This is wilco 0.1.1, the newest.', 'Checked today at 09:12']);
    TestBed.resetTestingModule();
    const never = await render({ status: 200, body: version({ checkedAt: null }) });
    expect(never.lines()).toEqual(['This is wilco 0.1.1.']);
    expect(never.links()).toEqual([]);
  });

  it('a development build (dev or main) says only that', async () => {
    for (const current of ['dev', 'main']) {
      TestBed.resetTestingModule();
      const { lines } = await render({
        status: 200,
        body: version({ current, checkedAt: null }),
      });
      expect(lines()).toEqual(['This is a development build of wilco.']);
    }
  });

  it('a pre-release names itself, with nothing to compare', async () => {
    const { lines } = await render({
      status: 200,
      body: version({ current: '0.2.0-rc.1', checkedAt: null }),
    });
    expect(lines()).toEqual(['This is wilco 0.2.0-rc.1.']);
  });

  it('a version with a leading zero is no release (the server never checks it): it names itself, never "the newest"', async () => {
    const { lines } = await render({ status: 200, body: version({ current: '0.01.1' }) });
    expect(lines()).toEqual(['This is wilco 0.01.1.']);
  });

  it('an Admin sees it as an Owner does', async () => {
    const { el, asked } = await render({ status: 200, body: patch }, { me: ADMIN });
    expect(words(el.querySelector('h3'))).toBe('wilco 0.1.2 is out.');
    expect(asked()).toBe(1);
  });

  it('a Member sees nothing and never asks', async () => {
    const { el, asked } = await render({ status: 200, body: patch }, { me: PIOTR });
    expect(el.querySelector('section')).toBeNull();
    expect(words(el)).toBe('');
    expect(asked()).toBe(0);
  });

  it('a failed read is the page’s failed state; Try again reads again', async () => {
    const { el, settle, asked } = await render(['offline', { status: 200, body: patch }]);
    expect(words(el.querySelector('[role="alert"]'))).toContain(
      'The version could not be loaded. Check your connection and try again.',
    );
    [...el.querySelectorAll('button')].find((b) => words(b) === 'Try again')?.click();
    await settle();
    expect(asked()).toBe(2);
    expect(words(el.querySelector('h3'))).toBe('wilco 0.1.2 is out.');
  });

  it('an ask that failed earlier (when the app opened) is not shown again while the section reads', async () => {
    const { el } = await render(['offline', { status: 200, body: patch }]);
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    const again = TestBed.createComponent(OrgVersionSection);
    expect(TestBed.inject(WilcoVersionStore).state()).toBe('loading');
    await again.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await again.whenStable();
    const heading = (again.nativeElement as HTMLElement).querySelector('h3');
    expect(words(heading)).toBe('wilco 0.1.2 is out.');
  });

  it('on a cold load asks once: the app’s ask, out or just answered, is the section’s; opened later, it asks again', async () => {
    const { asked, settle, lines } = await render({ status: 200, body: patch }, { appAsked: true });
    expect(asked()).toBe(1);
    expect(lines()[0]).toBe('wilco 0.1.2 is out.');
    TestBed.createComponent(OrgVersionSection);
    await settle();
    expect(asked()).toBe(1);
    const later = Date.now() + 60_000;
    vi.spyOn(Date, 'now').mockReturnValue(later);
    TestBed.createComponent(OrgVersionSection);
    await settle();
    expect(asked()).toBe(2);
  });

  it('from the sidebar’s line (#version) its heading takes focus once drawn', async () => {
    const { el } = await render({ status: 200, body: patch }, { fragment: 'version' });
    expect(document.activeElement).toBe(el.querySelector('h2'));
  });

  it('the line again, already on #version, changes no address: its heading takes focus as on arrival', async () => {
    const { el, settle } = await render({ status: 200, body: patch });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    await router.navigateByUrl('/');
    await settle();
    // Another link to the page shown leaves focus to the page.
    expect(document.activeElement).toBe(document.body);
    await router.navigateByUrl('/#version');
    await settle();
    expect(document.activeElement).toBe(document.body);
    await router.navigateByUrl('/#version');
    await settle();
    expect(document.activeElement).toBe(el.querySelector('h2'));
  });
});

describe('checkedWords', () => {
  const at = (day: number, hours: number, minutes: number) =>
    new Date(2026, 11, day, hours, minutes);
  it('says today and yesterday with the time, an older day as the app writes days', () => {
    expect(checkedWords(at(10, 9, 12), NOON)).toBe('Checked today at 09:12');
    expect(checkedWords(at(9, 18, 40), NOON)).toBe('Checked yesterday at 18:40');
    expect(checkedWords(at(7, 6, 0), NOON)).toBe('Checked on Mon 7 Dec');
    expect(checkedWords(at(10, 16, 0), NOON)).toBe('Checked today at 16:00');
  });
});
