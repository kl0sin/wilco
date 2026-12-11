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
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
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

  it('keeps every row where it is after a tick until the next visit: an untick reads “Not used by”, a tick stays among the others', async () => {
    const after = (used: readonly string[]) => ({
      ...CODE_PROJECT,
      version: 8,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: used.includes(repo.id) })),
    });
    const [web, , kiosk] = REPOSITORIES.map((repo) => repo.id);
    const { el, fixture, text } = await render(CODE_PROJECT, {
      more: {
        'PUT /projects/FLT/code/repositories': [ok(after([web!])), ok(after([web!, kiosk!]))],
      },
    });
    el.querySelectorAll<HTMLInputElement>('.repos input')[1]!.click();
    await fixture.whenStable();
    expect(text(el.querySelectorAll('.repos li')[1])).toBe('dispatch-api Not used by Fleet');
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    expect([...el.querySelectorAll('.cells li')].map((row) => text(row))).toEqual(['depot-kiosk']);
    expect(el.querySelector<HTMLInputElement>('.cells input')!.checked).toBe(true);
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

  it('drops “None yet” at the first tick, the ticked row staying where it is', async () => {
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
    expect(text(el)).not.toContain('None yet');
    expect(el.querySelector('.repos')).toBeNull();
    expect(el.querySelectorAll('.cells li')).toHaveLength(3);
    expect(el.querySelector<HTMLInputElement>('.cells input')!.checked).toBe(true);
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

  it('saves a tick at once, the whole set with the version shown, then reads the settings again for their version', async () => {
    const answer = {
      ...CODE_PROJECT,
      version: 8,
      repositories: REPOSITORIES.map((repo) => ({ ...repo, used: true })),
    };
    const { el, fixture, calls } = await render(CODE_PROJECT, {
      more: { 'PUT /projects/FLT/code/repositories': ok(answer) },
    });
    el.querySelector<HTMLInputElement>('.cells input')!.click();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
      { version: 7, repositoryIds: REPOSITORIES.map((repo) => repo.id) },
    ]);
    expect(calls.filter((call) => call.path === '/projects/FLT/settings')).toHaveLength(2);
    expect(el.querySelector<HTMLInputElement>('.cells input')!.checked).toBe(true);
  });

  it('says a refused untick in words', async () => {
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
    expect(toast.mock.calls).toEqual([['An environment reads it.']]);
    // The box shows what is stored again.
    expect(el.querySelectorAll<HTMLInputElement>('.repos input')[0]!.checked).toBe(true);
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
