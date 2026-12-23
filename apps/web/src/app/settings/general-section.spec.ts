import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Me, ProjectSettings } from '@wilco/contracts';
import { fakeServer, holdWrites, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { GeneralSection } from './general-section';
import { SettingsStore } from './settings.store';
import { FLEET_SETTINGS, answered, refused, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const CONFLICT =
  'Somebody else changed these settings. Your change was not saved; check it and save again.';

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me; confirm?: boolean; key?: string } = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const asked: ConfirmRequest[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
      {
        provide: ConfirmDialog,
        useValue: {
          confirm: (request: ConfirmRequest) => {
            asked.push(request);
            return Promise.resolve(options.confirm ?? true);
          },
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load(options.key ?? 'FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(GeneralSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  /** The control a visible label names. */
  const control = <T extends HTMLElement = HTMLInputElement>(label: string) => {
    const node = [...el.querySelectorAll('label')].find((each) =>
      each.textContent?.replace(/\s+/g, ' ').trim().startsWith(label),
    );
    return (node?.htmlFor ? document.getElementById(node.htmlFor) : null) as T | null;
  };
  const type = async (label: string, value: string) => {
    const field = control<HTMLInputElement | HTMLTextAreaElement>(label);
    if (!field) throw new Error(`no field ${label}`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
    );
  const radio = (name: string) =>
    [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find((node) =>
      (node.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .some((id) => document.getElementById(id)?.textContent?.trim() === name),
    );
  const bar = () => el.querySelector('app-save-bar [role="region"]');
  const patches = () => server.calls.filter((call) => call.method === 'PATCH');
  return {
    fixture,
    el,
    server,
    store,
    toast,
    asked,
    settle,
    control,
    type,
    button,
    radio,
    bar,
    patches,
    describedBy: (node: Element | null) =>
      (node?.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim()),
  };
}

const loaded = (settings: ProjectSettings = FLEET_SETTINGS) => ({
  'GET /projects/FLT/settings': ok(settings),
});

describe('GeneralSection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fills the form from the settings', async () => {
    const { el, control, radio } = await render(loaded());
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('General');
    expect(control('Name')?.value).toBe('Fleet');
    expect(control<HTMLTextAreaElement>('Description')?.value).toBe(
      'Driver app and offline sync for depots',
    );
    expect(radio('Everyone in the organisation')?.checked).toBe(true);
  });

  it('shows the key read-only with "Keys cannot change yet."', async () => {
    const { control, describedBy } = await render(loaded());
    const key = control('Key');
    expect([key?.value, key?.readOnly, key?.required]).toEqual(['FLT', true, false]);
    expect(describedBy(key)).toEqual(['Keys cannot change yet.']);
  });

  it('counts the description’s characters as "38 of 200"', async () => {
    const { control, describedBy, type } = await render(loaded());
    const description = control<HTMLTextAreaElement>('Description');
    expect(describedBy(description)).toEqual([
      'Shown under the name on the project list.',
      '38 of 200',
    ]);
    await type('Description', 'x'.repeat(200));
    expect(describedBy(description)).toContain('200 of 200');
    expect(description?.maxLength).toBe(200);
  });

  it('shows the save bar once something changes and hides it on Discard', async () => {
    const { bar, type, button, control, settle } = await render(loaded());
    expect(bar()).toBeNull();
    await type('Name', 'Fleet north');
    expect(bar()).not.toBeNull();
    // Back to what is stored: nothing to save.
    await type('Name', 'Fleet');
    expect(bar()).toBeNull();
    await type('Name', 'Fleet north');
    button('Discard')?.click();
    await settle();
    expect(bar()).toBeNull();
    expect(control('Name')?.value).toBe('Fleet');
  });

  it('lets the address change when nothing is unsaved, and asks "Leave without saving?" when something is', async () => {
    const { fixture, type, asked } = await render(loaded(), { confirm: false });
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    await type('Name', 'Fleet north');
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked.map((request) => [request.heading, request.cancel])).toEqual([
      ['Leave without saving?', 'Stay'],
    ]);
  });

  // Review I3: while its own Save is on its way the person may go without the question; a refusal that comes after they left is taken without a throw.
  it('lets the person leave while the Save is on its way, and asks again for a draft typed after the answer', async () => {
    const { fixture, type, asked, settle } = await render(
      { ...loaded(), 'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS, { name: 'Fleet north' })) },
      { confirm: false },
    );
    await type('Name', 'Fleet north');
    const release = holdWrites();
    const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    expect(asked).toEqual([]);
    release();
    await saved;
    await settle();
    await type('Name', 'Fleet south');
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
  });

  it('takes a refusal that comes after the person left without a throw', async () => {
    const { fixture, type } = await render({
      ...loaded(),
      'PATCH /projects/FLT': refused(409, 'version_conflict'),
    });
    await type('Name', 'Fleet north');
    const release = holdWrites();
    const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
    fixture.destroy();
    release();
    await expect(saved).resolves.toBeUndefined();
  });

  it('puts focus on the first field after Discard', async () => {
    const { fixture, type, button, control } = await render(loaded());
    await type('Name', 'Fleet north');
    button('Discard')?.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(control('Name'));
  });

  it('sends only what changed, with the version', async () => {
    const { type, button, patches, settle } = await render({
      ...loaded(),
      'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS, { name: 'Fleet north' })),
    });
    await type('Name', 'Fleet north');
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([{ name: 'Fleet north', version: 7 }]);
  });

  it('offers an Admin the Sprints switch under who sees it, saved with Save as the other fields', async () => {
    const { el, button, patches, describedBy, settle } = await render({
      ...loaded(),
      'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS, { sprints: false })),
    });
    const sprints = () => el.querySelector<HTMLButtonElement>('[role="switch"]');
    const name = (node: Element | null) =>
      document.getElementById(node?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim();
    expect([
      name(sprints()),
      sprints()?.getAttribute('aria-checked'),
      describedBy(sprints()),
    ]).toEqual(['Sprints', 'true', ['Plan work in sprints on the backlog and the board.']]);
    const tiles = el.querySelector('app-radio-tiles');
    expect(
      (tiles?.compareDocumentPosition(sprints()!) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    sprints()?.click();
    await settle();
    expect(sprints()?.getAttribute('aria-checked')).toBe('false');
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([{ sprints: false, version: 7 }]);
    expect(sprints()?.getAttribute('aria-checked')).toBe('false');
  });

  it('says "End Sprint 14 first." when a sprint is running, and keeps the switch as the person left it', async () => {
    const { el, button, toast, settle } = await render({
      ...loaded(),
      'PATCH /projects/FLT': {
        status: 409,
        body: { statusCode: 409, code: 'sprint_running', message: 'End Sprint 14 first.' },
      },
    });
    const sprints = () => el.querySelector<HTMLButtonElement>('[role="switch"]');
    sprints()?.click();
    await settle();
    button('Save')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('End Sprint 14 first.');
    expect(sprints()?.getAttribute('aria-checked')).toBe('false');
  });

  it('shows no Sprints switch on an Ideas board, which never has sprints', async () => {
    const { el } = await render(
      loaded(answered(FLEET_SETTINGS, { kind: 'ideas', sprints: false, configVersion: 7 })),
    );
    expect(el.querySelector('form')).not.toBeNull();
    expect(el.querySelector('[role="switch"]')).toBeNull();
  });

  it('says Saved after a save', async () => {
    const { type, button, bar, settle } = await render({
      ...loaded(),
      'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS, { name: 'Fleet north' })),
    });
    await type('Name', 'Fleet north');
    const save = button('Save');
    save?.focus();
    save?.click();
    await settle();
    expect(bar()?.textContent).toContain('Saved');
    expect(document.activeElement).toBe(save);
    expect(save?.getAttribute('aria-disabled')).toBe('true');
  });

  it('asks for a name before sending an empty one', async () => {
    const { type, button, patches, control, describedBy, settle } = await render(loaded());
    await type('Name', '   ');
    button('Save')?.click();
    await settle();
    expect(patches()).toEqual([]);
    expect(describedBy(control('Name'))).toContain('Enter a name.');
    expect(control('Name')?.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(control('Name'));
  });

  it('shows the server’s field errors under their fields and focuses the first', async () => {
    const { type, button, control, describedBy, settle } = await render({
      ...loaded(),
      'PATCH /projects/FLT': refused(422, 'validation_failed', {
        fields: { description: 'too_big', name: 'too_big' },
      }),
    });
    await type('Name', 'N'.repeat(101));
    await type('Description', 'Too long somehow');
    button('Save')?.click();
    await settle();
    expect(describedBy(control('Name'))).toContain('At most 100 characters.');
    expect(describedBy(control('Description'))).toContain('At most 200 characters.');
    expect(document.activeElement).toBe(control('Name'));
  });

  it('keeps the draft and says so when somebody else saved first', async () => {
    const theirs = answered(FLEET_SETTINGS, { description: 'Theirs' });
    const { type, button, control, toast, settle, bar } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      'PATCH /projects/FLT': refused(409, 'version_conflict', { version: 8 }),
    });
    await type('Name', 'Fleet north');
    button('Save')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith(CONFLICT);
    expect(control('Name')?.value).toBe('Fleet north');
    // What the person did not touch shows the other change.
    expect(control<HTMLTextAreaElement>('Description')?.value).toBe('Theirs');
    expect(bar()).not.toBeNull();
  });

  it('takes the conflict toast away once a save works', async () => {
    const theirs = answered(FLEET_SETTINGS, { description: 'Theirs' });
    const { type, button, settle } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      'PATCH /projects/FLT': [
        refused(409, 'version_conflict', { version: 8 }),
        ok(answered(theirs, { name: 'Fleet north' })),
      ],
    });
    const toasts = TestBed.inject(ToastService);
    await type('Name', 'Fleet north');
    button('Save')?.click();
    await settle();
    expect(toasts.message()).toBe(CONFLICT);
    button('Save')?.click();
    await settle();
    expect(toasts.message()).toBeNull();
  });

  it('after a conflict sends only the fields the person edited, never an untouched visibility or description from before the reload', async () => {
    const theirs = answered(FLEET_SETTINGS, { description: 'Theirs', visibility: 'private' });
    const { type, button, patches, settle } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      'PATCH /projects/FLT': [
        refused(409, 'version_conflict', { version: 8 }),
        ok(answered(theirs, { name: 'Fleet north' })),
      ],
    });
    await type('Name', 'Fleet north');
    button('Save')?.click();
    await settle();
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([
      { name: 'Fleet north', version: 7 },
      { name: 'Fleet north', version: 8 },
    ]);
  });

  it('reseeds untouched fields from every answer', async () => {
    const { store, control, type, settle } = await render({
      'GET /projects/FLT/settings': [
        ok(FLEET_SETTINGS),
        ok(answered(FLEET_SETTINGS, { name: 'Renamed', description: 'New words' })),
      ],
    });
    await type('Description', 'Mine');
    await store.load('FLT');
    await settle();
    expect(control('Name')?.value).toBe('Renamed');
    expect(control<HTMLTextAreaElement>('Description')?.value).toBe('Mine');
  });

  it('asks before making the project private, with who loses access', async () => {
    const { radio, button, asked, patches, settle, fixture } = await render(loaded(), {
      confirm: false,
    });
    radio('Private')?.click();
    await fixture.whenStable();
    button('Save')?.click();
    await settle();
    expect(asked).toEqual([
      {
        heading: 'Make Fleet private?',
        body: 'Members of the organisation who are not added to Fleet will no longer see it or its issues. Their assistant tokens limited to Fleet stop reading it.',
        action: 'Make private',
        tone: 'default',
      },
    ]);
    // No: nothing is sent and the draft stays.
    expect(patches()).toEqual([]);
    expect(radio('Private')?.checked).toBe(true);
  });

  it('asks before making the project visible to the organisation', async () => {
    const secret = answered(FLEET_SETTINGS, { visibility: 'private' });
    const { radio, button, asked, patches, settle, fixture } = await render({
      ...loaded(secret),
      'PATCH /projects/FLT': ok(answered(secret, { visibility: 'organisation' })),
    });
    radio('Everyone in the organisation')?.click();
    await fixture.whenStable();
    button('Save')?.click();
    await settle();
    expect(asked.map((request) => [request.heading, request.body, request.action])).toEqual([
      [
        'Make Fleet visible to the organisation?',
        'Every member of the organisation will see Fleet and its issues.',
        'Make visible',
      ],
    ]);
    expect(patches().map((call) => call.body)).toEqual([
      { visibility: 'organisation', version: 8 },
    ]);
  });

  it('offers the organisation reading it while only its members change it, and asks first', async () => {
    const { radio, button, asked, patches, settle, fixture } = await render({
      ...loaded(),
      'PATCH /projects/FLT': ok(answered(FLEET_SETTINGS, { visibility: 'organisation_read' })),
    });
    const tiles = [...fixture.nativeElement.querySelectorAll('input[type="radio"]')].map(
      (input) => (input as HTMLInputElement).value,
    );
    expect(tiles).toEqual(['organisation', 'organisation_read', 'private']);
    radio('Everyone in the organisation reads it; its members change it')?.click();
    await fixture.whenStable();
    button('Save')?.click();
    await settle();
    expect(asked.map((request) => [request.heading, request.body, request.action])).toEqual([
      [
        'Let only the members of Fleet change it?',
        'Everyone in the organisation still reads Fleet and its issues. Only its members, and organisation Owners and Admins, change them.',
        'Save',
      ],
    ]);
    expect(patches().map((call) => call.body)).toEqual([
      { visibility: 'organisation_read', version: 7 },
    ]);
  });

  it('says that a private project becomes read by the organisation before it does', async () => {
    const secret = answered(FLEET_SETTINGS, { visibility: 'private' });
    const { radio, button, asked, patches, settle, fixture } = await render({
      ...loaded(secret),
      'PATCH /projects/FLT': ok(answered(secret, { visibility: 'organisation_read' })),
    });
    radio('Everyone in the organisation reads it; its members change it')?.click();
    await fixture.whenStable();
    button('Save')?.click();
    await settle();
    expect(asked.map((request) => [request.heading, request.body, request.action])).toEqual([
      [
        'Let the organisation read Fleet?',
        'Everyone in the organisation will read Fleet and its issues. Only its members, and organisation Owners and Admins, change them.',
        'Let it read',
      ],
    ]);
    expect(patches().map((call) => call.body)).toEqual([
      { visibility: 'organisation_read', version: 8 },
    ]);
  });

  it('says that every member of the organisation will change the project before it does', async () => {
    const read = answered(FLEET_SETTINGS, { visibility: 'organisation_read' });
    const { radio, button, asked, patches, settle, fixture } = await render({
      ...loaded(read),
      'PATCH /projects/FLT': ok(answered(read, { visibility: 'organisation' })),
    });
    radio('Everyone in the organisation')?.click();
    await fixture.whenStable();
    button('Save')?.click();
    await settle();
    expect(asked.map((request) => [request.heading, request.body, request.action])).toEqual([
      [
        'Let everyone in the organisation change Fleet?',
        'Every member of the organisation will add, change and move the issues of Fleet, not only its members.',
        'Let everyone change it',
      ],
    ]);
    expect(patches().map((call) => call.body)).toEqual([
      { visibility: 'organisation', version: 8 },
    ]);
  });

  it('says the third visibility when read only', async () => {
    const member = await render(
      loaded(answered(settingsAs('Member'), { visibility: 'organisation_read' })),
      { me: PIOTR },
    );
    const dd = [...member.el.querySelectorAll('dt')].find((term) =>
      term.textContent?.includes('Who sees it'),
    )?.nextElementSibling;
    expect(dd?.textContent?.trim()).toBe(
      'Everyone in the organisation reads it; its members change it',
    );
  });

  it('disables Archive while there are unsaved changes, with its reason', async () => {
    const { type, button, describedBy, asked } = await render(loaded());
    expect(button('Archive project')?.getAttribute('aria-disabled')).toBeNull();
    await type('Name', 'Fleet north');
    const archive = button('Archive project');
    // Still in the tab order, so its reason is heard on the way.
    expect([archive?.disabled, archive?.getAttribute('aria-disabled')]).toEqual([false, 'true']);
    expect(describedBy(archive ?? null)).toEqual(['Save or discard your changes first.']);
    archive?.click();
    expect(asked).toEqual([]);
  });

  it('archives after its confirm, in the danger tone', async () => {
    const { button, asked, server, settle } = await render({
      ...loaded(),
      'POST /projects/FLT/archive': ok(
        answered(FLEET_SETTINGS, { archivedAt: '2026-11-22T10:00:00.000Z' }),
      ),
    });
    button('Archive project')?.click();
    await settle();
    expect(asked.map((request) => [request.heading, request.action, request.tone])).toEqual([
      ['Archive Fleet?', 'Archive Fleet', 'danger'],
    ]);
    expect(server.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/projects/FLT/archive',
      body: { version: 7 },
    });
    expect(button('Archive project')).toBeUndefined();
  });

  it('is read-only for a Member and for an archived project', async () => {
    const member = await render(loaded(settingsAs('Member')), { me: PIOTR });
    const read = (el: HTMLElement) =>
      [...el.querySelectorAll('dt')].map((term) => [
        term.textContent?.trim(),
        term.nextElementSibling?.textContent?.replace(/\s+/g, ' ').trim(),
      ]);
    expect(read(member.el)).toEqual([
      ['Name', 'Fleet'],
      ['Description', 'Driver app and offline sync for depots'],
      ['Key', 'FLT Keys cannot change yet.'],
      ['Who sees it', 'Everyone in the organisation'],
    ]);
    expect(member.el.querySelectorAll('input, textarea, button').length).toBe(0);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const archived = await render(
      loaded(answered(FLEET_SETTINGS, { archivedAt: '2026-11-13T09:00:00.000Z' })),
    );
    expect(archived.el.querySelectorAll('input, textarea, button').length).toBe(0);
    expect(archived.el.querySelectorAll('dt').length).toBe(4);
  });
});

// The project's own Ideas in General (Ideas per project design, "Switching on"; plan task 2.4). Fleet (FLT); its Ideas, FLTI, once started.
describe('GeneralSection: Ideas', () => {
  afterEach(() => vi.restoreAllMocks());
  const FLTI = { key: 'FLTI', parentKey: 'FLT', name: 'Fleet', onBoard: true, archived: false };
  const part = (el: HTMLElement) =>
    [...el.querySelectorAll('app-ideas-part :is(b, p, a, button)')]
      .map((node) => node.textContent?.replace(/\s+/g, ' ').trim())
      .join(' ');

  it('offers a project Admin “Start Ideas for Fleet”: the Ideas page opens with the toast and its Undo, which archives them and comes back', async () => {
    let me: Me = ANNA;
    const { el, button, server, toast, settle } = await render({
      ...loaded(),
      'POST /projects/FLT/ideas': { status: 201, body: { key: 'FLTI', version: 1 } },
      'POST /projects/FLTI/archive': ok({}),
    });
    TestBed.inject(SessionClient).me = () => Promise.resolve(me);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    expect(part(el)).toBe('Ideas Fleet has no Ideas yet. Start Ideas for Fleet');
    me = { ...ANNA, ideasBoards: [FLTI] };
    button('Start Ideas for Fleet')!.click();
    await settle();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(navigate.mock.calls[0]?.[0]).toEqual(['/projects', 'FLT', 'ideas']);
    const [text, tone, , action] = toast.mock.calls[0]!;
    expect([text, tone, action?.label]).toEqual(['Ideas started for Fleet.', 'done', 'Undo']);
    action!.run();
    await vi.waitFor(() => expect(toast).toHaveBeenCalledTimes(2));
    expect(server.calls.find((call) => call.path === '/projects/FLTI/archive')?.body).toEqual({
      version: 1,
    });
    expect(navigate.mock.calls[1]?.[0]).toEqual(['/projects', 'FLT', 'settings']);
    expect(toast.mock.calls[1]?.slice(0, 2)).toEqual(['Ideas for Fleet archived.', 'done']);
  });

  it('tells a Member that a project Admin starts them, with no button', async () => {
    const { el } = await render(
      { 'GET /projects/FLT/settings': ok(settingsAs('Member')) },
      { me: PIOTR },
    );
    expect(part(el)).toBe('Ideas Fleet has no Ideas yet. A project Admin can start them here.');
    expect(el.querySelector('app-ideas-part button')).toBeNull();
  });

  it('says who reads started Ideas, with Open Ideas and their Stages and fields', async () => {
    const { el } = await render(loaded(), { me: { ...ANNA, ideasBoards: [FLTI] } });
    expect(part(el)).toBe(
      'Ideas Fleet has its own Ideas. Everyone who reads Fleet reads them; its Members and Admins change them. Open Ideas Stages and fields',
    );
    expect([...el.querySelectorAll('app-ideas-part a')].map((a) => a.getAttribute('href'))).toEqual(
      ['/projects/FLT/ideas', '/projects/FLTI/settings'],
    );
  });

  it('on the Ideas’ own settings, says they follow the project in place of who sees them, with no archive of their own', async () => {
    const ideas = {
      ...FLEET_SETTINGS,
      project: { ...FLEET_SETTINGS.project, key: 'FLTI', kind: 'ideas' as const },
    };
    const { el } = await render(
      { 'GET /projects/FLTI/settings': ok(ideas) },
      { me: { ...ANNA, ideasBoards: [FLTI] }, key: 'FLTI' },
    );
    const read = el.querySelector('dl')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(read).toContain('These ideas follow Fleet: its people read and change them.');
    expect([
      el.querySelector('form'),
      el.querySelector('.danger'),
      el.querySelector('app-ideas-part'),
    ]).toEqual([null, null, null]);
  });
});
