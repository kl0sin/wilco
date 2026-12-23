import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { CodeProject, CodeRules, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_NOW,
  CODE_PROJECT,
  CODE_PROJECT_CREATED,
  CODE_PROJECT_NONE,
  CODE_PROJECT_SUSPENDED,
  CODE_RULES,
  CODE_RULES_EMPTY,
  REPOSITORIES,
} from '../code/testing';
import { PEOPLE_FOR_MEMBERS } from '../people/testing';
import { CodeStore } from '../code/code.store';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { NOW } from '../ui/format/now';
import { CodeSettingsSection } from './code-section';
import { SettingsStore } from './settings.store';
import { FLEET_SETTINGS, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
/** Nothing set up yet: the installation's repositories, none ticked, and no environment. */
const BARE: CodeProject = {
  ...CODE_PROJECT,
  repositories: REPOSITORIES.map((repo) => ({ ...repo, used: false })),
  environments: [],
};

async function render(
  code: CodeProject | Reply | readonly Reply[],
  {
    me = ANNA as Me,
    settings = FLEET_SETTINGS as unknown,
    rules = CODE_RULES_EMPTY as CodeRules | Reply,
    more = {} as Record<string, Reply | readonly Reply[]>,
    next = false,
  } = {},
) {
  const server = fakeServer({
    'GET /projects/FLT/settings': ok(settings),
    'GET /projects/FLT/code': 'version' in (code as object) ? ok(code) : (code as Reply),
    'GET /projects/FLT/code/rules':
      typeof rules === 'object' && 'version' in rules ? ok(rules) : (rules as Reply),
    'GET /users': ok(PEOPLE_FOR_MEMBERS),
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: NOW, useValue: () => CODE_NOW },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(SettingsStore).load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  // Arrived by Organisation › GitHub's Next: the navigation that ended carries its state (the settings page draws its outlet after reading the settings).
  if (next) await TestBed.inject(Router).navigateByUrl('/', { state: { 'wilco.codeNext': true } });
  const fixture = TestBed.createComponent(CodeSettingsSection);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined = el) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const titles = () => [...el.querySelectorAll('.steps > li .body > b')].map((b) => text(b));
  const current = () =>
    [...el.querySelectorAll('.steps > li')].map((li) => li.getAttribute('aria-current'));
  const words = (step: number) =>
    text(el.querySelectorAll('.steps > li')[step - 1]?.querySelector('.words'));
  /** Follows a link as a person does, without leaving the test's page (a modified click: the router and the browser leave it alone, the page's own handler runs). */
  const follow = (link: Element | null) =>
    link?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
    );
  return {
    el,
    text,
    titles,
    current,
    words,
    follow,
    fixture,
    calls: server.calls,
    toast,
    settings: TestBed.inject(SettingsStore),
  };
}

describe('CodeSettingsSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    document.querySelectorAll('app-code-settings').forEach((node) => node.remove());
  });

  describe('while nothing is set up: the steps', () => {
    it('not connected, an organisation Owner: two steps, Connect GitHub current with its ink button, which keeps the project for the way back; the example beside them, and no aside', async () => {
      const { el, text, titles, current, words, follow, calls, settings } =
        await render(CODE_PROJECT_NONE);
      expect(text(el.querySelector('h2'))).toBe('GitHub');
      expect(text(el.querySelector('h2 + .lead'))).toBe(
        'Two steps. From then on, issues show the code that names them.',
      );
      expect(titles()).toEqual(['Connect GitHub', 'Pick Fleet’s repositories']);
      expect(current()).toEqual(['step', null]);
      expect(words(1)).toBe(
        'Once for the whole organisation, in Organisation › GitHub. GitHub opens twice: to create wilco’s app, then to install it. wilco never writes to GitHub.',
      );
      expect(words(2)).toBe(
        'Tick the ones Fleet works in. Everyone in Fleet reads their commit messages, even without access to the repository.',
      );
      const connect = el.querySelector('.steps .act a');
      expect(text(connect)).toBe('Connect GitHub');
      expect(connect?.getAttribute('href')).toBe('/settings/github');
      expect(connect?.getAttribute('appButton') ?? connect?.className).toBeTruthy();
      follow(connect);
      expect(JSON.parse(sessionStorage.getItem('wilco.code.back') ?? 'null')).toEqual({
        key: 'FLT',
        name: 'Fleet',
        at: expect.any(Number),
      });
      // No ticks to take yet, nothing to save; Branch names under the steps, said to work without GitHub.
      expect(el.querySelector('.steps input, app-save-bar')).toBeNull();
      expect(text(el.querySelector('[data-key="branch-lead"]'))).toBe(
        '“Copy branch name” on an issue starts with this prefix. It works without GitHub.',
      );
      // Beside them, the example in the place of Environments and Rules.
      expect(el.querySelector('app-code-environments, app-code-rules')).toBeNull();
      expect(text(el.querySelector('.on-issue'))).toBe('On an issue');
      expect(text(el.querySelector('.on-issue + .lead'))).toBe(
        'An example. The preview updates as you type.',
      );
      expect(settings.asideHidden()).toBe(true);
      // An organisation Owner connects it: nobody else to name.
      expect(calls.some((call) => call.path === '/users')).toBe(false);
    });

    it('the example: the issue page’s Code rows, one picture for a screen reader, nothing to press, its branch following the prefix as typed', async () => {
      const { el, text, fixture } = await render(CODE_PROJECT_NONE);
      const card = el.querySelector('app-code-example [role="img"]');
      expect(card?.getAttribute('aria-label')).toBe(
        `An example of an issue’s code: pull request #${128}, merged into main, and its branch in fleet-web`,
      );
      expect(card?.querySelector('a, button, input, [tabindex]')).toBeNull();
      expect(text(card?.querySelector('.pr .title'))).toBe(
        `#${128} FLT-221 Signature pad draws off-centre`,
      );
      const branches = () =>
        [...(card?.querySelectorAll('.mono') ?? [])]
          .map((node) => text(node))
          .filter((words) => words !== 'main');
      expect(branches()).toEqual([
        'feature/flt-221-signature-pad-draws-off-centre',
        'feature/flt-221-signature-pad-draws-off-centre',
      ]);
      expect(text(card?.querySelector('.repo'))).toBe('fleet-web');
      expect(text(card?.querySelector('.branch-state'))).toBe(`merged in #${128}`);
      const field = el.querySelector<HTMLInputElement>('input[name="branchPrefix"]')!;
      field.value = 'hotfix/';
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(branches()).toEqual([
        'hotfix/flt-221-signature-pad-draws-off-centre',
        'hotfix/flt-221-signature-pad-draws-off-centre',
      ]);
    });

    it('created, not installed: Install it on GitHub through the read’s install address, which keeps the project too', async () => {
      const { el, text, words, current, follow } = await render(CODE_PROJECT_CREATED);
      expect(current()).toEqual(['step', null]);
      expect(words(1)).toBe(
        'Created on dispatch-team by you, not installed yet. wilco never writes to GitHub.',
      );
      const install = el.querySelector('.steps .act a');
      expect(text(install)).toBe('Install it on GitHub');
      expect(install?.getAttribute('href')).toBe(CODE_PROJECT.connection.app!.installUrl);
      follow(install);
      expect(sessionStorage.getItem('wilco.code.back')).toContain('"FLT"');
    });

    it('installed: step 1 done, the ticks in step 2 with the save bar right under them; the Save that ends the steps leaves the page as built, its bar saying what now happens, with the focus', async () => {
      const ticked = REPOSITORIES.map((repo, at) => ({ ...repo, used: at === 2 }));
      const { el, text, words, current, fixture, calls, toast, settings } = await render(
        {
          ...BARE,
          repositories: BARE.repositories.map((repo, at) =>
            at === 2 ? { ...repo, usedBy: ['Depot floor'] } : repo,
          ),
        },
        {
          more: {
            'PUT /projects/FLT/code/repositories': ok({
              ...BARE,
              version: 8,
              repositories: ticked,
            }),
          },
        },
      );
      expect(current()).toEqual([null, 'step']);
      expect(el.querySelector('.steps > li.done .mark app-icon')).not.toBeNull();
      expect(text(el.querySelector('.steps > li.done .body'))).toContain('Connect GitHub Done.');
      expect(words(1)).toBe(
        'Connected on dispatch-team. wilco never writes to GitHub. Organisation › GitHub',
      );
      expect(el.querySelectorAll('.steps .cells li')).toHaveLength(3);
      const notListed = el.querySelector('.steps .not-listed');
      expect(text(notListed)).toBe('Not listed? Add it to the app on GitHub.');
      expect(notListed?.querySelector('a')?.getAttribute('href')).toBe(
        CODE_PROJECT.connection.manageUrl,
      );
      el.querySelectorAll<HTMLInputElement>('.steps .cells input')[2]!.click();
      await fixture.whenStable();
      expect(text(el.querySelectorAll('.steps .cells li')[2])).toBe(
        'depot-kiosk Added when you save · Also used by Depot floor',
      );
      // The bar is inside step 2, under the ticks and the "Not listed?" line.
      expect(el.querySelector('.steps .not-listed + app-save-bar [role="region"]')).not.toBeNull();
      [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
        .find((b) => text(b) === 'Save')!
        .click();
      await fixture.whenStable();
      expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
        { version: 7, repositoryIds: [REPOSITORIES[2]!.id] },
      ]);
      expect(el.querySelector('.steps, app-code-example')).toBeNull();
      expect(text(el.querySelector('.connected'))).toContain('Connected on dispatch-team.');
      expect(el.querySelector('app-code-environments')).not.toBeNull();
      const bar = el.querySelector('app-save-bar [role="region"]');
      expect(bar?.getAttribute('aria-label')).toBe('Changes saved');
      const said = bar?.querySelector('.words');
      expect(text(said)).toBe(
        'Saved. From now on, branches, pull requests and commits that name a Fleet issue show on it.',
      );
      expect(document.activeElement).toBe(said);
      expect(bar?.querySelector('.saved')).toBeNull();
      expect(toast).not.toHaveBeenCalled();
      expect(settings.asideHidden()).toBe(false);
      // The next tick takes the words away.
      el.querySelector<HTMLInputElement>('.repos input')!.click();
      await fixture.whenStable();
      expect(el.querySelector('app-save-bar .words')).toBeNull();
    });

    it('suspended: step 1 stays current with the suspension said; its Save says only “Saved”', async () => {
      const { el, words, current, fixture, text } = await render(
        { ...BARE, connection: CODE_PROJECT_SUSPENDED.connection },
        {
          more: {
            'PUT /projects/FLT/code/repositories': ok({
              ...CODE_PROJECT_SUSPENDED,
              version: 8,
              environments: [],
            }),
          },
        },
      );
      expect(current()).toEqual(['step', null]);
      expect(words(1)).toBe(
        'Connected on dispatch-team. GitHub has suspended the app there. Nothing is heard until it is unsuspended. wilco never writes to GitHub. Organisation › GitHub',
      );
      el.querySelector<HTMLInputElement>('.steps .cells input')!.click();
      await fixture.whenStable();
      [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
        .find((b) => text(b) === 'Save')!
        .click();
      await fixture.whenStable();
      expect(el.querySelector('.steps')).toBeNull();
      expect(text(el.querySelector('app-save-bar .saved'))).toBe('Saved');
      expect(el.querySelector('app-save-bar .words')).toBeNull();
    });

    it('a Save refused because the repositories changed on GitHub says so and keeps the steps', async () => {
      const { el, fixture, text, toast } = await render(BARE, {
        more: {
          'PUT /projects/FLT/code/repositories': {
            status: 404,
            body: { statusCode: 404, code: 'not_found', message: 'Gone' },
          },
        },
      });
      el.querySelector<HTMLInputElement>('.steps .cells input')!.click();
      await fixture.whenStable();
      [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
        .find((b) => text(b) === 'Save')!
        .click();
      await fixture.whenStable();
      expect(toast.mock.calls).toEqual([
        ['Not saved. The repositories changed on GitHub; here they are again.'],
      ]);
      expect(el.querySelector('.steps')).not.toBeNull();
    });

    it('the app reads no repository: step 2 says so, with GitHub’s page for an organisation admin and whom to ask for anyone else', async () => {
      const owner = await render({ ...BARE, repositories: [] });
      expect(owner.words(2)).toBe(
        'The app reads no repository on dispatch-team. Add them to it on GitHub.',
      );
      expect(owner.el.querySelector('.steps .words a[href*="installations"]')).not.toBeNull();
      expect(owner.el.querySelector('.steps input, app-save-bar')).toBeNull();
      owner.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const admin = await render(
        { ...BARE, repositories: [] },
        { me: PIOTR, settings: settingsAs('Admin') },
      );
      expect(admin.words(2)).toBe(
        'The app reads no repository on dispatch-team. Ask Anna K. or Jan S. to add them to it on GitHub.',
      );
    });

    it('a project Admin who cannot connect GitHub reads whom to ask, named from the organisation’s people (Owners first, none disabled), and “Not listed?” the same way', async () => {
      const none = await render(CODE_PROJECT_NONE, { me: PIOTR, settings: settingsAs('Admin') });
      expect(none.current()).toEqual(['step', null]);
      expect(none.words(1)).toBe(
        'Only an organisation Owner or Admin connects it, once for the whole organisation. Ask Anna K. or Jan S., then come back here to pick Fleet’s repositories. wilco never writes to GitHub.',
      );
      expect(none.el.querySelector('.act')).toBeNull();
      expect(none.calls.some((call) => call.path === '/users')).toBe(true);
      none.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const created = await render(CODE_PROJECT_CREATED, {
        me: PIOTR,
        settings: settingsAs('Admin'),
      });
      // Who created the App, then who installs it (minors line 284); without a known creator, the first part alone.
      expect(created.words(1)).toBe(
        'Created on dispatch-team by Anna K., not installed yet. Anna K. or Jan S. installs it. wilco never writes to GitHub.',
      );
      expect(created.el.querySelector('.act')).toBeNull();
      created.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const unknown = await render(
        {
          ...CODE_PROJECT_CREATED,
          connection: { ...CODE_PROJECT_CREATED.connection, startedBy: null },
        },
        { me: PIOTR, settings: settingsAs('Admin') },
      );
      expect(unknown.words(1)).toBe(
        'Created on dispatch-team, not installed yet. Anna K. or Jan S. installs it. wilco never writes to GitHub.',
      );
      unknown.el.remove();
      // Review I4: an App on a person's own GitHub account is private to it, so only its creator installs it.
      for (const startedBy of [CODE_PROJECT_CREATED.connection.startedBy, null]) {
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        const own = await render(
          {
            ...CODE_PROJECT_CREATED,
            connection: {
              ...CODE_PROJECT_CREATED.connection,
              account: 'anna-k',
              accountType: 'User',
              startedBy,
            },
          },
          { me: PIOTR, settings: settingsAs('Admin') },
        );
        expect(own.words(1)).toBe(
          startedBy
            ? 'Created on anna-k by Anna K., not installed yet. Anna K. installs it. wilco never writes to GitHub.'
            : 'Created on anna-k, not installed yet. Anna K. or Jan S. installs it. wilco never writes to GitHub.',
        );
        own.el.remove();
      }
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const installed = await render(BARE, { me: PIOTR, settings: settingsAs('Admin') });
      expect(installed.words(1)).toBe('Connected on dispatch-team. wilco never writes to GitHub.');
      expect(installed.text(installed.el.querySelector('.steps .not-listed'))).toBe(
        'Not listed? Ask Anna K. or Jan S. to add it to the app on GitHub.',
      );
    });

    it('names the Owners first, then the Admins, never a disabled one', async () => {
      const row = PEOPLE_FOR_MEMBERS[0]!;
      const person = (
        n: number,
        name: string,
        role: 'Owner' | 'Admin' | 'Member',
        disabled = false,
      ) => ({
        ...row,
        id: `b0b0b0b0-0000-4000-8000-0000000000${n}`,
        name,
        organisationRole: role,
        disabledAt: disabled ? '2026-11-12T10:00:00.000Z' : null,
      });
      const { words } = await render(CODE_PROJECT_NONE, {
        me: PIOTR,
        settings: settingsAs('Member'),
        more: {
          'GET /users': ok([
            person(10, 'Ewa N.', 'Owner', true),
            person(11, 'Ada B.', 'Admin'),
            person(12, 'Piotr', 'Member'),
            person(13, 'Tom R.', 'Owner'),
            person(14, 'Olek B.', 'Admin', true),
          ]),
        },
      });
      expect(words(1)).toBe(
        'Not connected. Tom R. or Ada B. connects it. wilco never writes to GitHub.',
      );
    });

    it('names at most two, then “another organisation Admin”; with nobody read, “an organisation Owner or Admin”', async () => {
      const many = [
        ...PEOPLE_FOR_MEMBERS,
        { ...PEOPLE_FOR_MEMBERS[1]!, id: 'b0b0b0b0-0000-4000-8000-0000000000aa', name: 'Maja W.' },
      ];
      const three = await render(CODE_PROJECT_NONE, {
        me: PIOTR,
        settings: settingsAs('Member'),
        more: { 'GET /users': ok(many) },
      });
      expect(three.words(1)).toBe(
        'Not connected. Anna K., Jan S., or another organisation Admin connects it. wilco never writes to GitHub.',
      );
      three.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const unread = await render(CODE_PROJECT_NONE, {
        me: PIOTR,
        settings: settingsAs('Member'),
        more: { 'GET /users': 'offline' },
      });
      expect(unread.words(1)).toBe(
        'Not connected. An organisation Owner or Admin connects it. wilco never writes to GitHub.',
      );
    });

    it('a Member: no current step, nothing to press, what is so and who acts; the example with the project’s prefix', async () => {
      const { el, text, current, words } = await render(CODE_PROJECT_NONE, {
        me: PIOTR,
        settings: settingsAs('Member'),
      });
      expect(current()).toEqual([null, null]);
      expect(words(1)).toBe(
        'Not connected. Anna K. or Jan S. connects it. wilco never writes to GitHub.',
      );
      expect(words(2)).toBe('None yet. A Fleet Admin picks them.');
      expect(
        el.querySelector('.steps a, .steps button, .steps input, .steps [tabindex]'),
      ).toBeNull();
      expect(el.querySelector('input')).toBeNull();
      expect(text(el.querySelector('.on-issue + .lead'))).toBe('An example, with Fleet’s prefix.');
    });

    it('a rules read that failed: the page as built, never the steps', async () => {
      const { el, settings } = await render(CODE_PROJECT_NONE, {
        rules: 'offline',
      });
      expect(el.querySelector('.steps')).toBeNull();
      expect(el.querySelector('app-code-rules')).not.toBeNull();
      expect(settings.asideHidden()).toBe(false);
    });

    it('while the reads are on their way: no heading, no aside, only “Loading the code settings…”', async () => {
      const server = fakeServer({
        'GET /projects/FLT/settings': ok(FLEET_SETTINGS),
        'GET /projects/FLT/code': ok(CODE_PROJECT_NONE),
      });
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input).endsWith('/code/rules')) {
          await held;
          return new Response(JSON.stringify(CODE_RULES_EMPTY), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        return server.fetch(input, init);
      });
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          SettingsStore,
          { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
          { provide: NOW, useValue: () => CODE_NOW },
        ],
      });
      await TestBed.inject(SessionStore).load();
      await TestBed.inject(SettingsStore).load('FLT');
      const fixture = TestBed.createComponent(CodeSettingsSection);
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 20));
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('h2, .steps, section')).toBeNull();
      expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe(
        'Loading the code settings…',
      );
      expect(TestBed.inject(SettingsStore).asideHidden()).toBe(true);
      release();
      await fixture.whenStable();
      expect(el.querySelector('.steps')).not.toBeNull();
    });

    it('an archived project, rules that are left, or an environment: the page as built, never the steps', async () => {
      const archived = await render(CODE_PROJECT_NONE, {
        settings: {
          ...FLEET_SETTINGS,
          project: { ...FLEET_SETTINGS.project, archivedAt: CODE_NOW.toISOString() },
        },
      });
      expect(archived.el.querySelector('.steps')).toBeNull();
      archived.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const rules = await render(BARE, { rules: CODE_RULES });
      expect(rules.el.querySelector('.steps')).toBeNull();
      expect(rules.el.querySelector('app-code-rules')).not.toBeNull();
      rules.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const env = await render({ ...BARE, environments: CODE_PROJECT.environments });
      expect(env.el.querySelector('.steps')).toBeNull();
      env.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      // Ticks GitHub no longer lets wilco read (a repository taken from the app): the page as built, the project's ticks are only hidden.
      const hidden = await render({ ...BARE, hiddenTicks: true });
      expect(hidden.el.querySelector('.steps')).toBeNull();
      expect(hidden.text(hidden.el.querySelector('.card > .quiet'))).toBe(
        'None yet. Tick the ones Fleet works in.',
      );
    });

    it('a project set up with ticks only whose installation is lost: the page as built with the owner’s sentence, for everyone', async () => {
      const lost = { ...CODE_PROJECT_CREATED, hiddenTicks: true };
      const owner = await render(lost);
      expect(owner.el.querySelector('.steps')).toBeNull();
      expect(owner.text(owner.el.querySelector('.lead.not-connected'))).toBe(
        'GitHub no longer lets wilco read dispatch-team. Nothing is heard until the app is installed again. Organisation › GitHub',
      );
      owner.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const member = await render(lost, { me: PIOTR, settings: settingsAs('Member') });
      expect(member.el.querySelector('.steps')).toBeNull();
      expect(member.text(member.el.querySelector('.lead.not-connected'))).toBe(
        'GitHub no longer lets wilco read dispatch-team. Nothing is heard until the app is installed again.',
      );
    });

    it('unticking every repository of a project with nothing else set up: the Save brings the steps back, with the focus on step 2’s title', async () => {
      const { el, fixture, text } = await render(
        { ...CODE_PROJECT, environments: [] },
        { more: { 'PUT /projects/FLT/code/repositories': ok({ ...BARE, version: 8 }) } },
      );
      expect(el.querySelector('.steps')).toBeNull();
      for (const box of el.querySelectorAll<HTMLInputElement>('.repos input')) box.click();
      await fixture.whenStable();
      [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
        .find((b) => text(b) === 'Save')!
        .click();
      await fixture.whenStable();
      expect(el.querySelector('.steps')).not.toBeNull();
      expect(document.activeElement).toBe(el.querySelector('#settings-code-step-2'));
    });

    it('opened by Organisation › GitHub’s Next, the focus goes to step 2’s title; on the page as built, to the GitHub heading', async () => {
      const steps = await render(BARE, { next: true });
      expect(document.activeElement).toBe(steps.el.querySelector('#settings-code-step-2'));
      expect(steps.el.querySelector('#settings-code-step-2')?.getAttribute('tabindex')).toBe('-1');
      steps.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const page = await render(CODE_PROJECT, { next: true });
      expect(document.activeElement).toBe(page.el.querySelector('#settings-code-heading'));
      page.el.remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      // Opened any other way: the focus is left to the app.
      const plain = await render(BARE);
      expect(document.activeElement).not.toBe(plain.el.querySelector('#settings-code-step-2'));
    });
  });

  it('connected: the account with a link to Organisation › GitHub, the used repositories first with their words, then the others', async () => {
    const { el, text } = await render(CODE_PROJECT);
    expect(text(el.querySelector('.lead'))).toBe(
      'Pull requests, branches and commits that name a Fleet key show on the issue.',
    );
    expect(text(el.querySelector('.connected'))).toBe(
      'Connected on dispatch-team. Organisation › GitHub',
    );
    expect(el.querySelector('.connected a')?.getAttribute('href')).toBe('/settings/github');
    expect(text(el.querySelector('h3'))).toBe('Repositories for Fleet');
    const rows = [...el.querySelectorAll('.repos li')];
    expect(
      rows.map((row) => [text(row), row.querySelector<HTMLInputElement>('input')?.checked]),
    ).toEqual([
      ['dispatch-web Branches, pull requests and the environments’ branches', true],
      ['dispatch-api Branches and pull requests', true],
    ]);
    // Eight or fewer others: open, under their own heading, with no filter and no fold.
    expect([...el.querySelectorAll('h3')].map((h) => text(h))).toContain(
      'Other repositories on dispatch-team',
    );
    expect(el.querySelector('app-disclosure, app-search-field')).toBeNull();
    expect(
      [...el.querySelectorAll('.cells li')].map((row) => [
        text(row),
        row.querySelector<HTMLInputElement>('input')?.checked,
      ]),
    ).toEqual([['depot-kiosk', false]]);
  });

  it('a tick only marks the row and brings the save bar; Save sends the whole set once with the version shown, then the rows stand where they now belong and the bar says Saved', async () => {
    const [web, api, kiosk] = REPOSITORIES.map((repo) => repo.id);
    const answer = {
      ...CODE_PROJECT,
      version: 8,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: repo.id !== api })),
    };
    const { el, fixture, text, calls } = await render(CODE_PROJECT, {
      more: { 'PUT /projects/FLT/code/repositories': ok(answer) },
    });
    const bar = () => el.querySelector('app-save-bar [role="region"]');
    const button = (words: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')].find(
        (b) => text(b) === words,
      );
    expect(bar()).toBeNull();
    el.querySelectorAll<HTMLInputElement>('.repos input')[1]!.click();
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    // Nothing is sent and no row moves: each says what Save will do.
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);
    expect(text(el.querySelectorAll('.repos li')[1])).toBe('dispatch-api Removed when you save');
    expect([...el.querySelectorAll('.cells li')].map((row) => text(row))).toEqual([
      'depot-kiosk Added when you save',
    ]);
    expect(el.querySelectorAll('small.changed')).toHaveLength(2);
    expect(bar()?.getAttribute('aria-label')).toBe('Unsaved changes');
    expect(fixture.componentInstance.dirty()).toBe(true);
    button('Save')!.click();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { version: 7, repositoryIds: [web, kiosk] },
    ]);
    // The settings are read again for their version, which both share.
    expect(calls.filter((call) => call.path === '/projects/FLT/settings')).toHaveLength(2);
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-web Branches, pull requests and the environments’ branches',
      'depot-kiosk Branches and pull requests',
    ]);
    expect([...el.querySelectorAll('.cells li')].map((row) => text(row))).toEqual(['dispatch-api']);
    expect(el.querySelectorAll('small.changed')).toHaveLength(0);
    expect(bar()?.getAttribute('aria-label')).toBe('Changes saved');
    expect(text(bar()?.querySelector('.saved'))).toBe('Saved');
    expect(fixture.componentInstance.dirty()).toBe(false);
    // The next tick takes "Saved" away.
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    expect(bar()?.getAttribute('aria-label')).toBe('Unsaved changes');
  });

  it('Discard puts the ticks back, and a tick undone by hand leaves nothing to save', async () => {
    const { el, fixture, text } = await render(CODE_PROJECT);
    const box = () => el.querySelector<HTMLInputElement>('.cells input')!;
    box().click();
    await fixture.whenStable();
    box().click();
    await fixture.whenStable();
    expect(el.querySelector('app-save-bar [role="region"]')).toBeNull();
    box().click();
    await fixture.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
      .find((b) => text(b) === 'Discard')!
      .click();
    await fixture.whenStable();
    expect(box().checked).toBe(false);
    expect(text(el.querySelector('.cells li'))).toBe('depot-kiosk');
    expect(el.querySelector('app-save-bar [role="region"]')).toBeNull();
    // The bar and its Discard are gone: the first box takes the focus.
    expect(document.activeElement).toBe(el.querySelector('.repos input'));
  });

  it('lets the address change with nothing to save, and asks "Leave without saving?" with unsaved ticks', async () => {
    const { el, fixture } = await render(CODE_PROJECT);
    const asked = vi.spyOn(TestBed.inject(ConfirmDialog), 'confirm').mockResolvedValue(false);
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked.mock.calls.map(([request]) => [request.heading, request.cancel])).toEqual([
      ['Leave without saving?', 'Stay'],
    ]);
  });

  it('does not ask "Leave without saving?" while a Save is on its way, and asks again if it is refused', async () => {
    const { el, fixture } = await render(CODE_PROJECT);
    const asked = vi.spyOn(TestBed.inject(ConfirmDialog), 'confirm').mockResolvedValue(false);
    let answer!: (outcome: { ok: false; reason: 'failed' }) => void;
    vi.spyOn(TestBed.inject(CodeStore), 'saveRepositories').mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('app-save-bar button')]
      .find((b) => b.textContent?.trim() === 'Save')!
      .click();
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    answer({ ok: false, reason: 'failed' });
    await fixture.whenStable();
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  // Review I2: a Save that ends after the person left neither throws on the gone view nor leaves the shell's settings stale for General or Workflow; another project's settings are left alone.
  it('a Save that succeeds after the person left reads the settings again, without a throw, while they are this project’s', async () => {
    for (const shown of ['FLT', 'DSP'] as const) {
      const { el, fixture } = await render(CODE_PROJECT);
      const store = TestBed.inject(SettingsStore);
      let answer!: (outcome: { ok: true }) => void;
      vi.spyOn(TestBed.inject(CodeStore), 'saveRepositories').mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      el.querySelector<HTMLInputElement>('.cells input')!.click();
      await fixture.whenStable();
      const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
      expect(await fixture.componentInstance.canLeave()).toBe(true);
      fixture.destroy();
      if (shown === 'DSP')
        vi.spyOn(store, 'project').mockReturnValue({ ...store.project()!, key: 'DSP' });
      const load = vi.spyOn(store, 'load').mockResolvedValue();
      answer({ ok: true });
      await expect(saved).resolves.toBeUndefined();
      expect(load.mock.calls).toEqual(shown === 'FLT' ? [['FLT']] : []);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  // Review-small m9: a Save that fails after the person left says where to tick them again, as its toast shows on another page; on the page it says Try again. Review-phone minor 5: it names the project, also when the person went on to another project's Settings › Code (the section stays, showing that one).
  it('a Save that fails says Try again on the page, and once the person left that project’s Code, in which project’s Settings › Code to tick them again', async () => {
    for (const left of ['no', 'page', 'project'] as const) {
      const { el, fixture } = await render(CODE_PROJECT);
      const store = TestBed.inject(SettingsStore);
      const show = vi.spyOn(TestBed.inject(ToastService), 'show');
      let answer!: (outcome: { ok: false; reason: 'failed' }) => void;
      vi.spyOn(TestBed.inject(CodeStore), 'saveRepositories').mockReturnValue(
        new Promise((resolve) => (answer = resolve)),
      );
      el.querySelector<HTMLInputElement>('.cells input')!.click();
      await fixture.whenStable();
      const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
      if (left === 'page') fixture.destroy();
      if (left === 'project')
        vi.spyOn(store, 'project').mockReturnValue({
          ...store.project()!,
          key: 'DSP',
          name: 'Dispatch',
        });
      answer({ ok: false, reason: 'failed' });
      await saved;
      expect(show.mock.calls.map(([words]) => words)).toEqual([
        left === 'no'
          ? 'The repositories were not saved. Try again.'
          : 'The repositories were not saved. Tick them again in Fleet’s Settings › Code.',
      ]);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
    }
  });

  it('folds nine or more others behind one line once the project uses something; the filter finds by name and marks the words', async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...REPOSITORIES[2]!,
      id: `5a1e0c0d-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
      fullName: `dispatch-team/route-tool-${i}`,
    }));
    const { el, fixture, text } = await render({
      ...CODE_PROJECT,
      repositories: [...REPOSITORIES.slice(0, 2), ...many],
    });
    const toggle = el.querySelector<HTMLButtonElement>('app-disclosure button')!;
    expect(text(toggle)).toBe('Other repositories on dispatch-team');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    await fixture.whenStable();
    const field = el.querySelector<HTMLInputElement>('app-search-field input')!;
    expect(field.getAttribute('aria-label')).toBe('Find a repository');
    expect(el.querySelectorAll('.cells li')).toHaveLength(9);
    field.value = 'TOOL-3';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([...el.querySelectorAll('.cells li')].map((row) => text(row))).toEqual(['route-tool-3']);
    expect(text(el.querySelector('.cells mark'))).toBe('tool-3');
    field.value = 'nothing';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(text(el.querySelector('.others .quiet'))).toBe('No repository matches “nothing”.');
  });

  it('a Save that leaves eight others takes the filter away with its field: every other shows', async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...REPOSITORIES[2]!,
      id: `5a1e0c0d-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
      fullName: `dispatch-team/route-tool-${i}`,
    }));
    const { el, fixture, text } = await render(
      { ...CODE_PROJECT, repositories: [...REPOSITORIES.slice(0, 2), ...many] },
      {
        more: {
          'PUT /projects/FLT/code/repositories': ok({
            ...CODE_PROJECT,
            version: 8,
            repositories: [
              ...REPOSITORIES.slice(0, 2),
              ...many.map((repo, i) => ({ ...repo, used: i === 3 })),
            ],
          }),
        },
      },
    );
    el.querySelector<HTMLButtonElement>('app-disclosure button')!.click();
    await fixture.whenStable();
    const field = el.querySelector<HTMLInputElement>('app-search-field input')!;
    field.value = 'tool-3';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(el.querySelector('app-search-field, mark, [data-key="no-match"]')).toBeNull();
    expect(el.querySelectorAll('.cells li')).toHaveLength(8);
    expect(text(el.querySelector('.cells li'))).toBe('route-tool-0');
  });

  it('after a conflict, the ticks stay the person’s own over the set read again: another person’s repository stays, and the next Save keeps it', async () => {
    const [web, , kiosk] = REPOSITORIES.map((repo) => repo.id);
    const theirs = {
      ...CODE_PROJECT,
      version: 8,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: true })),
    };
    const { el, fixture, text, calls } = await render([ok(CODE_PROJECT), ok(theirs)], {
      more: {
        'PUT /projects/FLT/code/repositories': [
          { status: 409, body: { statusCode: 409, code: 'version_conflict', message: 'Stale' } },
          ok({ ...theirs, version: 9 }),
        ],
      },
    });
    el.querySelectorAll<HTMLInputElement>('.repos input')[1]!.click();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-web Branches, pull requests and the environments’ branches',
      'dispatch-api Removed when you save',
      'depot-kiosk Branches and pull requests',
    ]);
    expect(fixture.componentInstance.dirty()).toBe(true);
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { version: 7, repositoryIds: [web] },
      { version: 8, repositoryIds: [web, kiosk] },
    ]);
  });

  it('a read again while ticks are unsaved (a saved rule reads the code settings) keeps only the person’s own ticks over what is stored now', async () => {
    const [web, , kiosk] = REPOSITORIES.map((repo) => repo.id);
    const theirs = {
      ...CODE_PROJECT,
      version: 8,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: true })),
    };
    const { el, fixture, text, calls } = await render([ok(CODE_PROJECT), ok(theirs)], {
      more: { 'PUT /projects/FLT/code/repositories': ok({ ...theirs, version: 9 }) },
    });
    el.querySelectorAll<HTMLInputElement>('.repos input')[1]!.click();
    // A tick undone by hand is no longer the person's: someone else's add of it stands.
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    await TestBed.inject(CodeStore).loadProject('FLT', true);
    await fixture.whenStable();
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-web Branches, pull requests and the environments’ branches',
      'dispatch-api Removed when you save',
      'depot-kiosk Branches and pull requests',
    ]);
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { version: 8, repositoryIds: [web, kiosk] },
    ]);
  });

  it('shows every repository open while the project uses none, with no heading over the others', async () => {
    const { el, text } = await render({
      ...CODE_PROJECT,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: false })),
    });
    expect(text(el.querySelector('.card > .quiet'))).toBe(
      'None yet. Tick the ones Fleet works in.',
    );
    expect(el.querySelector('app-disclosure, .others-h')).toBeNull();
    expect(el.querySelectorAll('.cells li')).toHaveLength(3);
  });

  it('keeps “None yet” until the first tick is saved', async () => {
    const none = REPOSITORIES.map((repo) => ({ ...repo, used: false }));
    const { el, fixture, text } = await render(
      { ...CODE_PROJECT, repositories: none },
      {
        more: {
          'PUT /projects/FLT/code/repositories': ok({
            ...CODE_PROJECT,
            version: 8,
            repositories: none.map((repo, at) => ({ ...repo, used: at === 0 })),
          }),
        },
      },
    );
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    expect(text(el)).toContain('None yet. Tick the ones Fleet works in.');
    expect(el.querySelector('.repos')).toBeNull();
    expect(el.querySelectorAll('.cells li')).toHaveLength(3);
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(text(el)).not.toContain('None yet');
    expect([...el.querySelectorAll('.repos li')].map((row) => text(row))).toEqual([
      'dispatch-web Branches, pull requests and the environments’ branches',
    ]);
    expect(el.querySelectorAll('.cells li')).toHaveLength(2);
  });

  it('keeps exactly eight others open, with no fold and no filter', async () => {
    const eight = Array.from({ length: 8 }, (_, i) => ({
      ...REPOSITORIES[2]!,
      id: `5a1e0c0d-0000-4000-8000-0000000002${String(i).padStart(2, '0')}`,
      fullName: `dispatch-team/route-tool-${i}`,
    }));
    const { el } = await render({
      ...CODE_PROJECT,
      repositories: [...REPOSITORIES.slice(0, 2), ...eight],
    });
    expect(el.querySelector('app-disclosure, app-search-field')).toBeNull();
    expect(el.querySelectorAll('.cells li')).toHaveLength(8);
  });

  it('tells an Admin which other projects tick a repository: by name, “Also used by” once this one ticks it too, “another project” when they cannot read it', async () => {
    const { el, text } = await render({
      ...CODE_PROJECT,
      repositories: [
        { ...REPOSITORIES[0]!, usedBy: ['Depot floor'] },
        REPOSITORIES[1]!,
        { ...REPOSITORIES[2]!, usedBy: ['Depot floor', null] },
      ],
    });
    expect(text(el.querySelector('.repos li'))).toBe(
      'dispatch-web Branches, pull requests and the environments’ branches · Also used by Depot floor',
    );
    expect(text(el.querySelector('.cells li'))).toBe(
      'depot-kiosk Used by Depot floor and another project',
    );
  });

  it('a refused save keeps the ticks and names the repository an environment reads', async () => {
    const { el, fixture, toast } = await render(CODE_PROJECT, {
      more: {
        'PUT /projects/FLT/code/repositories': {
          status: 409,
          body: { statusCode: 409, code: 'repository_in_use', message: 'In use' },
        },
      },
    });
    el.querySelectorAll<HTMLInputElement>('.repos input')[0]!.click();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(toast.mock.calls).toEqual([['Not saved. An environment reads dispatch-web.']]);
    // The draft stays, to change or discard.
    expect(el.querySelectorAll<HTMLInputElement>('.repos input')[0]!.checked).toBe(false);
    expect(fixture.componentInstance.dirty()).toBe(true);
  });

  it('suspended: says GitHub suspended it', async () => {
    const { el, text } = await render(CODE_PROJECT_SUSPENDED);
    expect(text(el.querySelector('.connected'))).toBe(
      'Connected on dispatch-team. GitHub has suspended the app there. Nothing is heard until it is unsuspended. Organisation › GitHub',
    );
  });

  it('not connected with rules left: one line, with a link to Organisation › GitHub for an organisation admin that keeps the project for the way back', async () => {
    const { el, text, follow } = await render(CODE_PROJECT_NONE, { rules: CODE_RULES });
    expect(text(el.querySelector('.lead'))).toBe(
      'GitHub is not connected yet. Connect it in Organisation › GitHub',
    );
    expect(el.querySelector('.lead a')?.getAttribute('href')).toBe('/settings/github');
    expect(el.querySelector('.steps, input[name="account"], .repos')).toBeNull();
    follow(el.querySelector('.lead a'));
    expect(sessionStorage.getItem('wilco.code.back')).toContain('"FLT"');
  });

  it('a lost installation (the app is there, not installed, and the project had set things up) says GitHub no longer lets wilco read the account', async () => {
    const { el, text } = await render(
      { ...CODE_PROJECT_CREATED, environments: CODE_PROJECT.environments },
      { rules: CODE_RULES },
    );
    expect(text(el.querySelector('.lead.not-connected'))).toBe(
      'GitHub no longer lets wilco read dispatch-team. Nothing is heard until the app is installed again. Organisation › GitHub',
    );
    expect(el.querySelector('.lead.not-connected a')?.getAttribute('href')).toBe(
      '/settings/github',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    el.remove();
    const member = await render(
      { ...CODE_PROJECT_CREATED, environments: CODE_PROJECT.environments },
      { rules: CODE_RULES, me: PIOTR, settings: settingsAs('Member') },
    );
    expect(member.text(member.el.querySelector('.lead.not-connected'))).toBe(
      'GitHub no longer lets wilco read dispatch-team. Nothing is heard until the app is installed again.',
    );
  });

  it('tells a person who is not an organisation admin who connects GitHub', async () => {
    const { el, text } = await render(CODE_PROJECT_NONE, {
      me: PIOTR,
      settings: settingsAs('Member'),
      rules: CODE_RULES,
    });
    expect(text(el.querySelector('.lead'))).toBe(
      'GitHub is not connected yet. An organisation admin connects GitHub.',
    );
    expect(el.querySelector('.lead a')).toBeNull();
  });

  it('names an example issue past the project’s last, so it never names a real one', async () => {
    const big = await render({ ...CODE_PROJECT_NONE, nextIssueNumber: 1500 });
    expect(big.text(big.el.querySelector('app-code-example .pr .title'))).toBe(
      `#${128} FLT-1600 Signature pad draws off-centre`,
    );
    expect(big.text(big.el.querySelector('.example'))).toBe(
      'For example feature/flt-1600-signature-pad-draws-off-centre',
    );
  });

  it('saves the branch prefix on blur with the version shown and says Saved', async () => {
    const { el, text, fixture, calls } = await render(CODE_PROJECT, {
      more: {
        'PATCH /projects/FLT/code': ok({ ...CODE_PROJECT, version: 8, branchPrefix: 'hotfix/' }),
      },
    });
    const field = el.querySelector<HTMLInputElement>('input[name="branchPrefix"]')!;
    expect(field.value).toBe('feature/');
    expect(text(el.querySelector('.example'))).toBe(
      'For example feature/flt-221-signature-pad-draws-off-centre',
    );
    field.value = 'hotfix/';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    // The example follows the prefix as it is typed.
    expect(text(el.querySelector('.example'))).toBe(
      'For example hotfix/flt-221-signature-pad-draws-off-centre',
    );
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PATCH').map((call) => call.body)).toEqual([
      { version: 7, branchPrefix: 'hotfix/' },
    ]);
    expect(el.querySelector('.saved')?.textContent?.trim()).toBe('Saved');
    // Blur again with nothing changed sends nothing.
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });

  it('refuses a prefix the contract refuses without asking, and says the server’s refusal the same way', async () => {
    const { el, fixture, calls } = await render(CODE_PROJECT, {
      more: {
        'PATCH /projects/FLT/code': {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'Invalid',
            fields: { branchPrefix: 'custom' },
          },
        },
      },
    });
    const field = el.querySelector<HTMLInputElement>('input[name="branchPrefix"]')!;
    const error = 'A prefix is empty or ends in /, with letters, digits, . _ - only.';
    field.value = 'feature';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(0);
    expect(el.querySelector('app-form-field')?.textContent).toContain(error);
    field.value = 'release/';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('app-form-field')?.textContent).not.toContain(error);
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
    expect(el.querySelector('app-form-field')?.textContent).toContain(error);
  });

  it('shows a project Member the prefix and the repositories to read, nothing to change', async () => {
    const { el, text } = await render(
      {
        ...CODE_PROJECT,
        // Even were the API to send another project's use, a Member never reads it.
        repositories: REPOSITORIES.slice(0, 2).map((repo) => ({
          ...repo,
          usedBy: ['Depot floor'],
        })),
      },
      { me: PIOTR, settings: settingsAs('Member') },
    );
    expect(text(el)).not.toContain('Depot floor');
    expect(el.querySelector('input')).toBeNull();
    expect(text(el.querySelector('.read'))).toBe('feature/');
    expect(el.querySelectorAll('.repos li')).toHaveLength(2);
    expect(el.querySelector('.cells, app-disclosure, .others-h')).toBeNull();
  });

  it('says when the code settings could not be read, with Try again', async () => {
    const { el, text, fixture } = await render(['offline', ok(CODE_PROJECT)] as readonly Reply[]);
    expect(text(el)).toContain('The code settings could not be loaded.');
    [...el.querySelectorAll('button')].find((b) => text(b) === 'Try again')!.click();
    await fixture.whenStable();
    expect(text(el.querySelector('.lead'))).toContain('Pull requests, branches and commits');
  });
});
