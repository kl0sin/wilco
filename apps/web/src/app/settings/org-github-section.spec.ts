import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeDelivery, CodeGithub, CodeGithubHealth, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_GITHUB,
  CODE_GITHUB_CREATED,
  CODE_GITHUB_NONE,
  CODE_GITHUB_SUSPENDED,
  CODE_NOW,
  CODE_PROJECT,
  REPOSITORIES,
  at,
} from '../code/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { said } from './github-health';
import { OrgGithubSection } from './org-github-section';

const ok = (body: unknown): Reply => ({ status: 200, body });

const REDELIVER =
  'https://github.com/organizations/dispatch-team/settings/apps/wilco-dispatch/advanced';
const delivery = (n: number, when: string, more: Partial<CodeDelivery> = {}): CodeDelivery => ({
  id: String(93847560000 + n),
  guid: `0b6d2c10-d1a5-11ee-8000-${String(n).padStart(12, '0')}`,
  deliveredAt: when,
  event: 'push',
  action: null,
  statusCode: 200,
  status: 'OK',
  redelivery: false,
  ok: true,
  ...more,
});
const FAILED = delivery(9, at(0, '10:42'), {
  event: 'pull_request',
  action: 'closed',
  statusCode: 502,
  status: 'Invalid HTTP Response: 502',
  ok: false,
});
// Twelve, newest first: a failure, a redelivery, an action in GitHub's words, two from an earlier day.
const DELIVERIES: CodeDelivery[] = [
  delivery(12, at(0, '11:38')),
  delivery(11, at(0, '11:20'), { event: 'pull_request', action: 'ready_for_review' }),
  delivery(10, at(0, '11:00'), { redelivery: true }),
  FAILED,
  ...[8, 7, 6, 5, 4, 3].map((n) => delivery(n, at(0, `0${n}:00`))),
  delivery(2, at(-1, '16:12')),
  delivery(1, at(-1, '16:00'), { event: 'create' }),
];
const HEALTH: CodeGithubHealth = {
  state: 'ok',
  lastHeardAt: at(0, '11:38'),
  lastFailed: FAILED,
  deliveries: DELIVERIES,
  redeliverUrl: REDELIVER,
};
const gone = (state: 'unreachable' | 'refused'): CodeGithubHealth => ({
  ...HEALTH,
  state,
  lastFailed: null,
  deliveries: [],
});

async function render(
  github: CodeGithub | Reply,
  me: Me = ANNA as Me,
  health: CodeGithubHealth | Reply | readonly Reply[] = HEALTH,
  more: Record<string, Reply> = {},
) {
  const server = fakeServer({
    ...more,
    'GET /code/github': 'connection' in (github as object) ? ok(github) : (github as Reply),
    'GET /code/github/health':
      Array.isArray(health) || !('state' in (health as object))
        ? (health as Reply | readonly Reply[])
        : ok(health),
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: NOW, useValue: () => CODE_NOW },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(OrgGithubSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined = el) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  /** A fact's term and value, as read aloud. */
  const fact = (row: Element | null) =>
    [...(row?.children ?? [])].map((part) => text(part)).join(' ');
  return { el, text, fact, fixture, calls: server.calls };
}

describe('OrgGithubSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('back from GitHub, installed, for a project whose code tab sent the person: Next to its repositories takes the focus, and only this once', async () => {
    sessionStorage.setItem(
      'wilco.code.back',
      JSON.stringify({ key: 'DSP', name: 'Dispatch', at: Date.now() }),
    );
    const unticked = REPOSITORIES.map((repo) => ({ ...repo, used: false }));
    const { el, text, calls } = await render(CODE_GITHUB, ANNA as Me, HEALTH, {
      'GET /projects/DSP/code': ok({ ...CODE_PROJECT, repositories: unticked }),
    });
    const next = el.querySelector<HTMLAnchorElement>('.next a');
    expect(text(next)).toBe('Next: pick Dispatch’s repositories');
    expect(next?.getAttribute('href')).toBe('/projects/DSP/settings/code');
    expect(document.activeElement).toBe(next);
    // It sits between the lead and the card.
    expect(el.querySelector('.lead + .next + .card')).not.toBeNull();
    expect(calls.map((call) => call.path)).toContain('/projects/DSP/code');
    expect(sessionStorage.getItem('wilco.code.back')).toBeNull();
    TestBed.resetTestingModule();
    const again = await render(CODE_GITHUB);
    expect(again.el.querySelector('.next')).toBeNull();
  });

  it('back from GitHub for a project that has its repositories again (an installation lost, then installed): Next back to its code settings', async () => {
    sessionStorage.setItem(
      'wilco.code.back',
      JSON.stringify({ key: 'DSP', name: 'Dispatch', at: Date.now() }),
    );
    const { el, text } = await render(CODE_GITHUB, ANNA as Me, HEALTH, {
      'GET /projects/DSP/code': ok(CODE_PROJECT),
    });
    expect(text(el.querySelector('.next a'))).toBe('Next: back to Dispatch’s code settings');
  });

  it('shows no Next for a project the person cannot read, for a key that is not one, or before the app is installed', async () => {
    sessionStorage.setItem(
      'wilco.code.back',
      JSON.stringify({ key: 'DSP', name: 'Dispatch', at: Date.now() }),
    );
    const gone = await render(CODE_GITHUB);
    expect(gone.el.querySelector('.next')).toBeNull();
    TestBed.resetTestingModule();
    sessionStorage.setItem('wilco.code.back', '{"key":"<b>","name":"Dispatch"}');
    const odd = await render(CODE_GITHUB);
    expect(odd.el.querySelector('.next')).toBeNull();
    expect(odd.calls.some((call) => call.path.startsWith('/projects/'))).toBe(false);
    TestBed.resetTestingModule();
    sessionStorage.setItem(
      'wilco.code.back',
      JSON.stringify({ key: 'DSP', name: 'Dispatch', at: Date.now() }),
    );
    const created = await render(CODE_GITHUB_CREATED);
    expect(created.el.querySelector('.next')).toBeNull();
    // Kept for the return from the installation.
    expect(sessionStorage.getItem('wilco.code.back')).not.toBeNull();
  });

  it('shows no Next for a project kept more than an hour ago (a round trip to GitHub left unfinished), and forgets it', async () => {
    const kept = (at: number) =>
      sessionStorage.setItem(
        'wilco.code.back',
        JSON.stringify({ key: 'DSP', name: 'Dispatch', at }),
      );
    kept(Date.now() - 61 * 60_000);
    const stale = await render(CODE_GITHUB, ANNA as Me, HEALTH, {
      'GET /projects/DSP/code': ok(CODE_PROJECT),
    });
    expect(stale.el.querySelector('.next')).toBeNull();
    expect(stale.calls.some((call) => call.path.startsWith('/projects/'))).toBe(false);
    expect(sessionStorage.getItem('wilco.code.back')).toBeNull();
    TestBed.resetTestingModule();
    kept(Date.now() - 59 * 60_000);
    const fresh = await render(CODE_GITHUB, ANNA as Me, HEALTH, {
      'GET /projects/DSP/code': ok(CODE_PROJECT),
    });
    expect(fresh.el.querySelector('.next a')).not.toBeNull();
  });

  it('back from GitHub after Create: Install it on GitHub takes the focus; opened any other way, nothing does', async () => {
    const plain = await render(CODE_GITHUB_CREATED);
    expect(plain.el.querySelector('.install')).not.toBeNull();
    expect(document.activeElement).not.toBe(plain.el.querySelector('.install'));
    TestBed.resetTestingModule();
    sessionStorage.setItem('wilco.github.created', '1');
    const back = await render(CODE_GITHUB_CREATED);
    expect(document.activeElement).toBe(back.el.querySelector('.install'));
    expect(sessionStorage.getItem('wilco.github.created')).toBeNull();
  });

  it('back from a Create GitHub did not make, the mark of the Create goes, so a later visit does not take the focus; a read that failed keeps it (minors round 3)', async () => {
    sessionStorage.setItem('wilco.github.created', '1');
    await render({ status: 500, body: { code: 'internal', message: 'Something went wrong.' } });
    expect(sessionStorage.getItem('wilco.github.created')).toBe('1');
    TestBed.resetTestingModule();
    await render(CODE_GITHUB_NONE);
    expect(sessionStorage.getItem('wilco.github.created')).toBeNull();
    TestBed.resetTestingModule();
    const later = await render(CODE_GITHUB_CREATED);
    expect(document.activeElement).not.toBe(later.el.querySelector('.install'));
  });

  it('connected: who it is connected as, when GitHub was last heard, Manage on GitHub, then every repository wilco hears with the projects that use it', async () => {
    const { el, text } = await render(CODE_GITHUB);
    expect(text(el.querySelector('h2'))).toBe('GitHub');
    expect(
      [...el.querySelectorAll('.connected p, .connected a')].map((node) => text(node)),
    ).toEqual([
      'Connected as the app wilco-dispatch on dispatch-team',
      'Since Thu 12 Nov',
      'Manage on GitHub',
    ]);
    expect(el.querySelector('.connected a')?.getAttribute('target')).toBe('_blank');
    expect(text(el.querySelector('h3'))).toBe('Repositories wilco hears');
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-api Used by Dispatch',
      'dispatch-web Used by Dispatch, Depot floor, and another project',
      'depot-kiosk Not used by any project yet',
    ]);
    // Nothing to tick here: each project ticks its own.
    expect(el.querySelector('input')).toBeNull();
  });

  it('connected: Last heard and Last failed under the connection, then Recent deliveries as a table, the newest 10, Show older deliveries, and where to redeliver on GitHub', async () => {
    const { el, text, fact, fixture } = await render(CODE_GITHUB);
    const facts = el.querySelector('app-github-facts')!;
    expect([...facts.querySelectorAll('dl > div')].map(fact)).toEqual([
      'Last heard 2 minutes ago',
      'Last failed Today, 10:42 · Invalid HTTP Response: 502',
    ]);
    const deliveries = el.querySelector('app-github-deliveries')!;
    expect(text(deliveries.querySelector('h3'))).toBe('Recent deliveries');
    const table = deliveries.querySelector('table')!;
    expect(table.getAttribute('aria-labelledby')).toBe(deliveries.querySelector('h3')!.id);
    expect([...table.querySelectorAll('th')].map((th) => text(th))).toEqual([
      'When',
      'Event',
      'GitHub got',
      'Delivery',
    ]);
    const rows = () => [...table.querySelectorAll('tbody tr')];
    expect(rows().length).toBe(10);
    expect(rows().slice(0, 4).map(fact)).toEqual([
      'Today, 11:38 push 200 OK 93847560012',
      'Today, 11:20 pull_request ready for review 200 OK 93847560011',
      'Today, 11:00 push redelivery 200 OK 93847560010',
      'Today, 10:42 pull_request closed Invalid HTTP Response: 502 93847560009',
    ]);
    expect(rows()[3]!.classList).toContain('failed');
    const link = rows()[0]!.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(REDELIVER);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('aria-label')).toBe('Find delivery 93847560012 on GitHub');
    // Redeliver is GitHub's: a hint and a link, no button that acts.
    const hint = deliveries.querySelector('.hint')!;
    expect(text(hint)).toBe(
      'To send a delivery again, open it on GitHub and choose Redeliver. Recent deliveries on GitHub',
    );
    expect(hint.querySelector('a')!.getAttribute('href')).toBe(REDELIVER);
    const older = [...deliveries.querySelectorAll('button')];
    expect(older.map((b) => text(b))).toEqual(['Show older deliveries']);
    older[0]!.click();
    await fixture.whenStable();
    expect(rows().length).toBe(12);
    expect(fact(rows()[10]!)).toBe('Wed 2 Dec, 16:12 push 200 OK 93847560002');
    expect(deliveries.querySelector('button')).toBeNull();
    expect(document.activeElement).toBe(rows()[10]!.querySelector('a'));
  });

  it('GitHub did not answer, or refused: Last failed is not known, one sentence and Try again, which reads again', async () => {
    const { el, text, fact, fixture, calls } = await render(CODE_GITHUB, ANNA as Me, [
      ok(gone('unreachable')),
      ok(HEALTH),
    ]);
    expect(fact(el.querySelector('app-github-facts dl > div:last-child'))).toBe(
      'Last failed Not known now',
    );
    const deliveries = el.querySelector('app-github-deliveries')!;
    expect(text(deliveries.querySelector('.sentence'))).toBe(
      'GitHub did not answer, so its deliveries cannot be shown now. Last heard from GitHub 2 minutes ago.',
    );
    expect(deliveries.querySelector('table')).toBeNull();
    const again = deliveries.querySelector('button')!;
    again.focus();
    again.click();
    await fixture.whenStable();
    expect(calls.filter((c) => c.path === '/code/github/health').length).toBe(2);
    expect(deliveries.querySelectorAll('tbody tr').length).toBe(10);
    // The button went with the answer: focus goes to the deliveries' heading, not to the page.
    expect(document.activeElement).toBe(deliveries.querySelector('h3'));
  });

  it('a Try again that fails clears what was shown: the deliveries could not be loaded, focus on the new Try again', async () => {
    const { el, text, fact, fixture } = await render(CODE_GITHUB, ANNA as Me, [
      ok(gone('unreachable')),
      { status: 500, body: {} },
    ]);
    const deliveries = el.querySelector('app-github-deliveries')!;
    const again = deliveries.querySelector('button')!;
    again.focus();
    again.click();
    await fixture.whenStable();
    expect(text(deliveries.querySelector('.says'))).toBe(
      'The deliveries could not be loaded. Try again',
    );
    expect(fact(el.querySelector('app-github-facts dl > div:last-child'))).toBe(
      'Last failed Not known now',
    );
    expect(document.activeElement).toBe(deliveries.querySelector('button'));
  });

  it('reads the health only for an organisation Owner or Admin, and only with a connection to read', async () => {
    for (const [github, me] of [
      [CODE_GITHUB, PIOTR],
      [CODE_GITHUB_NONE, ANNA],
      [CODE_GITHUB_CREATED, ANNA],
    ] as const) {
      const { calls } = await render(github, me as Me);
      expect(calls.map((c) => c.path)).toEqual(['/code/github']);
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  it('while the health is read, says so quietly in place of the deliveries; nothing is said once it answers', async () => {
    let answer!: (reply: Response) => void;
    const server = fakeServer({ 'GET /code/github': ok(CODE_GITHUB) });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
      String(input).endsWith('/code/github/health')
        ? new Promise((resolve) => (answer = resolve))
        : server.fetch(input, init),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA as Me) } },
        { provide: NOW, useValue: () => CODE_NOW },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(OrgGithubSection);
    const el = fixture.nativeElement as HTMLElement;
    const wait = () => el.querySelector('app-github-deliveries [role="status"]');
    await vi.waitFor(() =>
      expect(wait()?.textContent?.trim()).toBe('Reading GitHub’s deliveries…'),
    );
    expect(el.querySelector('app-github-deliveries table')).toBeNull();
    answer(Response.json(HEALTH));
    await fixture.whenStable();
    expect(wait()).toBeNull();
    expect(el.querySelectorAll('app-github-deliveries tbody tr').length).toBe(10);
  });

  it('GitHub refused the app: says so, with when it was last heard', async () => {
    const refused = await render(CODE_GITHUB, ANNA as Me, gone('refused'));
    expect(refused.text(refused.el.querySelector('app-github-deliveries .sentence'))).toBe(
      'GitHub refused wilco’s app, so its deliveries cannot be shown. The app may have been removed on GitHub, or its key changed. Last heard from GitHub 2 minutes ago.',
    );
  });

  it('nothing sent yet, never heard, or the health not read: says so in one line', async () => {
    const quiet = await render(
      { ...CODE_GITHUB, connection: { ...CODE_GITHUB.connection, lastHeardAt: null } },
      ANNA as Me,
      { ...HEALTH, lastHeardAt: null, lastFailed: null, deliveries: [] },
    );
    expect([...quiet.el.querySelectorAll('app-github-facts dl > div')].map(quiet.fact)).toEqual([
      'Last heard Never',
      'Last failed None recently',
    ]);
    expect(quiet.text(quiet.el.querySelector('app-github-deliveries .says'))).toBe(
      'GitHub has sent nothing to wilco yet.',
    );
    expect(quiet.el.querySelector('app-github-deliveries button')).toBeNull();
  });

  it('the health not read: says so, with Try again', async () => {
    const failed = await render(CODE_GITHUB, ANNA as Me, { status: 500, body: {} });
    expect(failed.text(failed.el.querySelector('app-github-deliveries .says'))).toBe(
      'The deliveries could not be loaded. Try again',
    );
  });

  it('what GitHub got, in its own words', () => {
    expect(said({ statusCode: 200, status: 'OK' })).toBe('200 OK');
    expect(said({ statusCode: 502, status: 'Invalid HTTP Response: 502' })).toBe(
      'Invalid HTTP Response: 502',
    );
    expect(said({ statusCode: 0, status: 'timed out' })).toBe('Timed out');
    expect(said({ statusCode: 0, status: '' })).toBe('No answer');
    expect(said({ statusCode: 502, status: ' ' })).toBe('502');
  });

  it('suspended: says GitHub suspended it in place of when it was last heard', async () => {
    const { el, text } = await render(CODE_GITHUB_SUSPENDED);
    expect(text(el.querySelector('.connected .quiet'))).toBe(
      'GitHub has suspended the app on dispatch-team. Nothing is heard until it is unsuspended there.',
    );
  });

  it('not connected: the two steps, a required choice of account whose button names the target, a link to wilco’s connect page', async () => {
    const { el, text, fixture } = await render(CODE_GITHUB_NONE);
    expect(text(el.querySelector('.lead'))).toBe(
      'Connect once for the whole organisation. Each project then picks its repositories in its Settings › Code and environments.',
    );
    expect([...el.querySelectorAll('.steps > li .body > b')].map((b) => text(b))).toEqual([
      'Create wilco’s app on GitHub',
      'Install it on your repositories',
    ]);
    expect(
      [...el.querySelectorAll('.steps > li')].map((li) => li.getAttribute('aria-current')),
    ).toEqual(['step', null]);
    expect(text(el.querySelector('fieldset legend'))).toBe('Create it on');
    const radios = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((radio) => [text(radio.closest('label')), radio.checked])).toEqual([
      ['A GitHub organisation', true],
      ['My own GitHub account', false],
    ]);
    expect(text(el.querySelector('.why'))).toBe(
      'Only repositories on that account can use the app.',
    );
    const create = () => el.querySelector<HTMLAnchorElement>('.act a')!;
    expect(text(create())).toBe('Create the app on the organisation');
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'Organisation’s GitHub login',
    );
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'As in github.com/dispatch-team',
    );
    // No login yet: the click says so under the field, and the link is not followed.
    const click = () => {
      const event = new MouseEvent('click', { cancelable: true });
      create().dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(click()).toBe(true);
    await fixture.whenStable();
    const field = el.querySelector<HTMLInputElement>('input[name="account"]')!;
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'Type the organisation’s GitHub login.',
    );
    expect(document.activeElement).toBe(field);
    field.value = 'dispatch-team';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(text(create())).toBe('Create the app on dispatch-team');
    expect(create().getAttribute('href')).toBe('/api/v1/code/github/connect?account=dispatch-team');
    expect(click()).toBe(false);
    // Followed: back from GitHub, Install it on GitHub will take the focus.
    expect(sessionStorage.getItem('wilco.github.created')).toBe('1');
    expect(text(el.querySelector('.card > p.quiet:last-child'))).toBe(
      `GitHub must reach this install over HTTPS, at ${location.host}.`,
    );
    // A login GitHub cannot have is said under the field, and the link is not followed.
    field.value = 'dispatch team';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(click()).toBe(true);
    await fixture.whenStable();
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'A GitHub login has letters, digits and hyphens only.',
    );
    // The own account: no login, the link without one.
    radios[1]!.click();
    await fixture.whenStable();
    expect(el.querySelector('input[name="account"]')).toBeNull();
    expect(text(create())).toBe('Create the app on your account');
    expect(create().getAttribute('href')).toBe('/api/v1/code/github/connect');
    expect(click()).toBe(false);
  });

  it('Enter in the login field creates the app as the button does', async () => {
    const { el, text, fixture } = await render(CODE_GITHUB_NONE);
    const create = el.querySelector<HTMLAnchorElement>('.act a')!;
    const followed: boolean[] = [];
    create.addEventListener('click', (event) => {
      followed.push(!event.defaultPrevented);
      event.preventDefault();
    });
    const field = el.querySelector<HTMLInputElement>('input[name="account"]')!;
    const enter = () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    enter();
    await fixture.whenStable();
    expect(text(el.querySelector('app-form-field.account'))).toContain(
      'Type the organisation’s GitHub login.',
    );
    field.value = 'dispatch-team';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    enter();
    expect(followed).toEqual([false, true]);
  });

  it('created: on which account and its kind, Install it on GitHub through wilco’s install route, and another account with what it replaces', async () => {
    const own = {
      ...CODE_GITHUB_CREATED,
      connection: { ...CODE_GITHUB_CREATED.connection, account: 'anna-k', accountType: 'User' },
    } as const;
    const { el, text, fixture } = await render(own);
    const install = [...el.querySelectorAll('a')].find((a) => text(a) === 'Install it on GitHub');
    expect(install?.getAttribute('href')).toBe(CODE_GITHUB.connection.app!.installUrl);
    const steps = () => [...el.querySelectorAll('.steps > li')];
    expect(steps().map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step']);
    expect(text(steps()[0])).toBe(
      'Create wilco’s app on GitHub Done. Created on anna-k by you, your own account. It installs only there. Create it on another account',
    );
    expect(el.querySelector('input[type="radio"]')).toBeNull();
    // Another account: the choice again, with what it replaces; Keep puts the created state back.
    el.querySelector<HTMLButtonElement>('.again')!.click();
    await fixture.whenStable();
    expect(steps().map((li) => li.getAttribute('aria-current'))).toEqual(['step', null]);
    expect(text(el.querySelector('.keep'))).toBe(
      'This replaces the app on anna-k. Keep the app on anna-k',
    );
    expect(document.activeElement).toBe(el.querySelector('input[type="radio"]:checked'));
    expect(text(steps()[1])).not.toContain('Install it on GitHub');
    el.querySelector<HTMLButtonElement>('.keep button')!.click();
    await fixture.whenStable();
    expect(el.querySelector('input[type="radio"]')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('.again'));
  });

  // Review m1: who created the App, as Settings › Code says it; "by you" to its creator.
  it('created on an organisation, or before wilco kept the kind: the account and who created it, when that is known', async () => {
    const piotr = { id: PIOTR.user.id, name: PIOTR.user.name, image: null };
    const cases = [
      [
        'Organization',
        CODE_GITHUB_CREATED.connection.startedBy,
        'Created on dispatch-team by you.',
      ],
      [null, CODE_GITHUB_CREATED.connection.startedBy, 'Created on dispatch-team by you.'],
      ['Organization', piotr, `Created on dispatch-team by ${PIOTR.user.name}.`],
      ['Organization', null, 'Created on dispatch-team.'],
      [
        'User',
        piotr,
        `Created on dispatch-team, ${PIOTR.user.name}’s own account. It installs only there.`,
      ],
    ] as const;
    for (const [accountType, startedBy, words] of cases) {
      const { el, text } = await render({
        ...CODE_GITHUB_CREATED,
        connection: { ...CODE_GITHUB_CREATED.connection, accountType, startedBy },
      });
      expect(text(el.querySelector('.steps .words'))).toBe(words);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('connected: Move to another GitHub account asks first, then brings the choice back while wilco stays on the old app', async () => {
    const { el, text, fixture } = await render(CODE_GITHUB);
    const confirm = vi.spyOn(TestBed.inject(ConfirmDialog), 'confirm').mockResolvedValue(false);
    const move = el.querySelector<HTMLButtonElement>('.move button')!;
    expect(text(move)).toBe('Move to another GitHub account…');
    move.click();
    await fixture.whenStable();
    expect(confirm.mock.calls[0]![0]).toMatchObject({
      heading: 'Move to another GitHub account?',
      body: 'You create a new app on the other account. It replaces the app on dispatch-team.',
      more: [
        'From then until you install the new app, wilco hears nothing from GitHub.',
        'Projects keep their repositories. One the new app can read comes back by itself. A repository new to wilco waits until a project ticks it.',
      ],
      action: 'Choose the account',
      tone: 'default',
    });
    // Cancel: nothing changes.
    expect(el.querySelector('.connected')).not.toBeNull();
    confirm.mockResolvedValue(true);
    move.click();
    await fixture.whenStable();
    expect(el.querySelector('.connected')).toBeNull();
    expect(text(el.querySelector('.keep'))).toBe(
      'wilco stays on dispatch-team until GitHub creates the new app. Keep the app on dispatch-team',
    );
    expect(document.activeElement).toBe(el.querySelector('input[type="radio"]:checked'));
    el.querySelector<HTMLButtonElement>('.keep button')!.click();
    await fixture.whenStable();
    expect(el.querySelector('.connected')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('.move button'));
  });

  it('tells a person who may not connect GitHub who does, with nothing to try again', async () => {
    const { el, text } = await render({ status: 403, body: { code: 'forbidden' } });
    expect(text(el.querySelector('.quiet'))).toBe(
      'An organisation Owner or Admin connects GitHub.',
    );
    expect(el.querySelector('button')).toBeNull();
  });

  it('says when GitHub could not be read, with Try again', async () => {
    const { el, text } = await render({ status: 500, body: {} });
    expect(text(el)).toContain('GitHub could not be loaded.');
    expect([...el.querySelectorAll('button')].map((b) => text(b))).toEqual(['Try again']);
  });
});
