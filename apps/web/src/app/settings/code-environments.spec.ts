import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeProject } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_NOW,
  CODE_PROJECT,
  CODE_PROJECT_ENVIRONMENTS,
  CODE_PROJECT_NONE,
  ENVIRONMENTS,
  RELEASE_25_BY_DONE,
  CODE_RULES,
  REPOSITORIES,
} from '../code/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { NOW } from '../ui/format/now';
import { environmentErrors } from './code-environments';
import { CodeSettingsSection } from './code-section';
import { SettingsStore } from './settings.store';
import { FLEET_SETTINGS, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(
  code: CodeProject,
  more: Record<string, Reply | readonly Reply[]> = {},
  settings: unknown = FLEET_SETTINGS,
) {
  const server = fakeServer({
    'GET /projects/FLT/settings': ok(settings),
    'GET /projects/FLT/code': ok(code),
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const confirm = vi.fn(() => Promise.resolve(true));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      { provide: NOW, useValue: () => CODE_NOW },
      { provide: ConfirmDialog, useValue: { confirm } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(SettingsStore).load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(CodeSettingsSection);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const part = () => el.querySelector('app-code-environments') as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const type = (name: string, value: string) => {
    const field = part().querySelector<HTMLInputElement>(`.add input[name="${name}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  return { el, part, text, type, fixture, calls: server.calls, toast, confirm };
}

describe('Settings › Code and environments: the environments', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document
      .querySelectorAll('app-code-settings, .cdk-overlay-container')
      .forEach((n) => n.remove());
  });

  it('checks a form as the contract does', () => {
    const draft = {
      name: 'staging',
      repositoryId: REPOSITORIES[0]!.id,
      branch: 'release/*',
      url: '',
    };
    expect(environmentErrors(draft)).toEqual({});
    expect(
      environmentErrors({ name: ' ', repositoryId: '', branch: 'release/', url: 'staging' }),
    ).toEqual({
      name: 'Enter a name.',
      repositoryId: 'Choose a repository the project uses.',
      branch: 'A branch name, or a pattern with * (release/*).',
      url: 'A full address, https://…',
    });
    expect(environmentErrors(draft, { name: 'taken' }).name).toBe('An environment has this name.');
  });

  it('lists them in the order code moves: name, repository, branch or pattern, address; Move and More for an Admin', async () => {
    const { part, text } = await render(CODE_PROJECT_ENVIRONMENTS);
    expect(text(part().querySelector('.lead'))).toBe(
      'In the order code moves. An issue reaches one when a commit naming it lands on its branch.',
    );
    expect([...part().querySelectorAll('.env')].map((row) => text(row))).toEqual([
      'dev dispatch-web · main · dev.dispatch.test',
      'staging dispatch-web · release/* · staging.dispatch.test',
      'production dispatch-web · production · app.dispatch.test',
    ]);
    expect(part().querySelectorAll('button[aria-label^="More for"]')).toHaveLength(3);
    expect(text(part().querySelector('.add h3'))).toBe('Add an environment');
  });

  it('adds one with the version shown, and says a refused field under it', async () => {
    const { part, type, fixture, calls } = await render(CODE_PROJECT_ENVIRONMENTS, {
      'POST /projects/FLT/environments': [
        {
          status: 422,
          body: {
            statusCode: 422,
            code: 'validation_failed',
            message: 'x',
            fields: { name: 'taken' },
          },
        },
        ok({ ...CODE_PROJECT_ENVIRONMENTS, version: 8 }),
      ],
    });
    const submit = () =>
      part().querySelector<HTMLButtonElement>('.add button[type="submit"]')!.click();
    submit();
    await fixture.whenStable();
    expect(part().querySelector('.add')?.textContent).toContain('Enter a name.');
    type('environment-name', 'staging');
    type('branch', 'release/*');
    type('url', 'https://staging.dispatch.test');
    submit();
    await fixture.whenStable();
    expect(part().querySelector('.add')?.textContent).toContain('An environment has this name.');
    submit();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      {
        version: 7,
        name: 'staging',
        repositoryId: REPOSITORIES[0]!.id,
        branch: 'release/*',
        url: 'https://staging.dispatch.test',
      },
      {
        version: 7,
        name: 'staging',
        repositoryId: REPOSITORIES[0]!.id,
        branch: 'release/*',
        url: 'https://staging.dispatch.test',
      },
    ]);
    expect(
      part().querySelector<HTMLInputElement>('.add input[name="environment-name"]')?.value,
    ).toBe('');
  });

  it('asks before the second environment, naming the next release’s Done issues not on the first; Cancel adds nothing, Add adds and says so', async () => {
    const one = { ...CODE_PROJECT, environments: [ENVIRONMENTS[1]!] };
    // The first Done issue is on staging already: it goes with the Cut, so the dialog leaves it out.
    const first = RELEASE_25_BY_DONE.issues.find((issue) => issue.group === 'done')!;
    const release = {
      ...RELEASE_25_BY_DONE,
      issues: RELEASE_25_BY_DONE.issues.map((issue) =>
        issue === first ? { ...issue, where: 'staging' } : issue,
      ),
    };
    const { part, type, fixture, calls, toast } = await render(one, {
      'GET /projects/FLT/releases/next': ok(release),
      'POST /projects/FLT/environments': ok({ ...CODE_PROJECT_ENVIRONMENTS, version: 8 }),
    });
    type('environment-name', 'production');
    type('branch', 'production');
    const submit = () =>
      part().querySelector<HTMLButtonElement>('.add button[type="submit"]')!.click();
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    submit();
    await fixture.whenStable();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    const words = dialog()!.textContent!.replace(/\s+/g, ' ');
    expect(dialog()!.querySelector('h2')?.textContent?.trim()).toBe('Add production?');
    expect(words).toContain(
      'Fleet then releases by environments. A release is cut from staging and ships when production gets it.',
    );
    const done = release.issues.filter((issue) => issue.group === 'done' && issue.where === null);
    expect(done.length).toBeGreaterThan(0);
    expect(done).not.toContainEqual(expect.objectContaining({ key: first.key }));
    expect(
      [...dialog()!.querySelectorAll('li app-issue-key')].map((key) => key.textContent?.trim()),
    ).toEqual(done.map((issue) => issue.key));
    expect(words).toContain('To ship them by Done, ship 2.5 first. Open 2.5');
    const button = (name: string) =>
      [...dialog()!.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!;
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Cancel')));
    button('Cancel').click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    submit();
    await fixture.whenStable();
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    button('Add production').click();
    await vi.waitFor(() => expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1));
    await fixture.whenStable();
    expect(toast).toHaveBeenCalledWith(
      'Added production. Fleet releases by environments now.',
      'done',
    );
    // The third environment asks nothing.
    expect(calls.filter((call) => call.path === '/projects/FLT/releases/next')).toHaveLength(2);
  });

  it('removes one after asking, and says why a release keeps it', async () => {
    const { part, fixture, toast, confirm, calls } = await render(CODE_PROJECT_ENVIRONMENTS, {
      [`DELETE /projects/FLT/environments/${ENVIRONMENTS[2]!.id}?version=7`]: {
        status: 409,
        body: { statusCode: 409, code: 'environment_in_use', message: 'x' },
      },
    });
    part().querySelectorAll<HTMLButtonElement>('button[aria-label^="More for"]')[2]!.click();
    await fixture.whenStable();
    const remove = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.includes('Remove production'),
    )!;
    remove.click();
    await fixture.whenStable();
    // The menu item is gone with its menu: the dialog gives focus back to the row's More, whether it was answered or cancelled.
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        returnTo: part().querySelectorAll('button[aria-label^="More for"]')[2],
      }),
    );
    expect(calls.find((call) => call.method === 'DELETE')?.path).toContain('?version=7');
    expect(toast).toHaveBeenCalledWith('A release uses it.');
  });

  it('not connected: the reason first, the rows dimmed, nothing to add; a Member reads only', async () => {
    const none = await render({ ...CODE_PROJECT_NONE, environments: ENVIRONMENTS });
    expect(none.text(none.part().querySelector('.lead'))).toBe(
      'Connect GitHub first. Environments read their branches from it.',
    );
    expect(none.part().querySelector('.dimmed')).not.toBeNull();
    expect(none.part().querySelector('.add, button[aria-label^="More for"]')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    const member = await render(CODE_PROJECT_ENVIRONMENTS, {}, settingsAs('Member'));
    expect(member.part().querySelectorAll('.env')).toHaveLength(3);
    expect(member.part().querySelector('.add, button[aria-label^="More for"]')).toBeNull();
  });

  it('says there are none yet in one quiet line where nothing can be added, and offers “Add an environment” only with a ticked repository', async () => {
    const { part, text } = await render(CODE_PROJECT_NONE);
    expect(text(part().querySelector('.lead'))).toBe(
      'Connect GitHub first. Environments read their branches from it.',
    );
    expect(text(part().querySelector('.none'))).toBe('None yet.');
    expect(part().querySelector('app-empty-state, app-reorder-list, .add')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    // Connected, an Admin, nothing ticked: an environment reads a ticked repository, so tick one first.
    const unticked = await render(
      {
        ...CODE_PROJECT,
        repositories: REPOSITORIES.map((repo) => ({ ...repo, used: false })),
        environments: [],
      },
      { 'GET /projects/FLT/code/rules': ok(CODE_RULES) },
    );
    expect(unticked.text(unticked.part().querySelector('.none'))).toBe(
      'None yet. Tick a repository first.',
    );
    expect(unticked.part().querySelector('.add')).toBeNull();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    // Connected, an Admin, a repository ticked: "Add an environment" under the lead in its place.
    const admin = await render({ ...CODE_PROJECT, environments: [] });
    expect(admin.part().querySelector('.none')).toBeNull();
    expect(admin.text(admin.part().querySelector('.add h3'))).toBe('Add an environment');
  });
});
