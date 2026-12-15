import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeProject, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_NOW,
  CODE_PROJECT,
  CODE_PROJECT_CREATED,
  CODE_PROJECT_NONE,
  CODE_PROJECT_SUSPENDED,
  REPOSITORIES,
} from '../code/testing';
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

async function render(
  code: CodeProject | Reply | readonly Reply[],
  {
    me = ANNA as Me,
    settings = FLEET_SETTINGS as unknown,
    more = {} as Record<string, Reply | readonly Reply[]>,
  } = {},
) {
  const server = fakeServer({
    'GET /projects/FLT/settings': ok(settings),
    'GET /projects/FLT/code': 'version' in (code as object) ? ok(code) : (code as Reply),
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
  const fixture = TestBed.createComponent(CodeSettingsSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined = el) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { el, text, fixture, calls: server.calls, toast };
}

describe('CodeSettingsSection', () => {
  afterEach(() => vi.restoreAllMocks());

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

  it.each([
    ['none', CODE_PROJECT_NONE],
    ['created', CODE_PROJECT_CREATED],
  ])(
    'not connected (%s): one line, with a link to Organisation › GitHub for an organisation admin',
    async (_, code) => {
      const { el, text } = await render(code);
      expect(text(el.querySelector('.lead'))).toBe(
        'GitHub is not connected yet. Connect it in Organisation › GitHub',
      );
      expect(el.querySelector('.lead a')?.getAttribute('href')).toBe('/settings/github');
      expect(el.querySelector('.steps, input[name="account"], .repos')).toBeNull();
    },
  );

  it('tells a person who is not an organisation admin who connects GitHub', async () => {
    const { el, text } = await render(CODE_PROJECT_NONE, {
      me: PIOTR,
      settings: settingsAs('Member'),
    });
    expect(text(el.querySelector('.lead'))).toBe(
      'GitHub is not connected yet. An organisation admin connects GitHub.',
    );
    expect(el.querySelector('.lead a')).toBeNull();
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
