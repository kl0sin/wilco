import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IssueType, Me, ProjectSettings } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { SettingsStore } from './settings.store';
import { TypesSection } from './types-section';
import { BUG, EPIC, FLEET_SETTINGS, TASK, answered, refused, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function render(routes: Record<string, Reply | readonly Reply[]>, options: { me?: Me } = {}) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(TypesSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await tick();
    await fixture.whenStable();
  };
  const rows = () =>
    [...el.querySelectorAll('ul[aria-label="Issue types"] > li')].map((row) =>
      row.querySelector('.type')?.textContent?.replace(/\s+/g, ' ').trim(),
    );
  const button = (name: string, scope: ParentNode = el) =>
    [...scope.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) =>
        (node.getAttribute('aria-label') ?? node.textContent)?.replace(/\s+/g, ' ').trim() === name,
    );
  const menu = async (type: string) => {
    button(`More for ${type}`)?.click();
    await settle();
    return [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
  };
  const item = async (type: string, name: string) =>
    (await menu(type)).find((node) =>
      node.textContent?.replace(/\s+/g, ' ').trim().startsWith(name),
    );
  const field = (name: string) => el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
  const type = async (name: string, value: string) => {
    const input = field(name);
    if (!input) throw new Error(`no field ${name}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  };
  const sent = (method: string) => server.calls.filter((call) => call.method === method);
  return { fixture, el, server, store, toast, settle, rows, button, menu, item, field, type, sent };
}

const loaded = (settings: ProjectSettings = FLEET_SETTINGS) => ({
  'GET /projects/FLT/settings': ok(settings),
});
const dialogButton = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
    (node) => node.textContent?.replace(/\s+/g, ' ').trim() === name,
  );

describe('TypesSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('lists the active types in order with icon, name and level', async () => {
    const { el, rows } = await render(loaded());
    expect(el.querySelector('h2')?.textContent?.trim()).toBe('Issue types');
    expect(rows()).toEqual(['Task Standard Default for new issues', 'Bug Standard', 'Epic Epic']);
    expect(el.querySelectorAll('ul[aria-label="Issue types"] app-type-icon').length).toBe(3);
  });

  it('marks the first standard type "Default for new issues"', async () => {
    const { rows, el } = await render(
      loaded(answered(FLEET_SETTINGS, { types: [EPIC, BUG, TASK] })),
    );
    expect(rows()).toEqual(['Epic Epic', 'Bug Standard Default for new issues', 'Task Standard']);
    expect(el.textContent).toContain('New issues get the type Bug.');
  });

  it('adds a type at the end with name, icon and level', async () => {
    const story: IssueType = {
      id: '019aa0c0-0000-7000-8000-000000000309',
      name: 'Story',
      icon: 'bug',
      level: 'standard',
    };
    const { el, type, button, sent, settle, toast, field } = await render({
      ...loaded(),
      'POST /projects/FLT/types': ok(answered(FLEET_SETTINGS, { types: [TASK, BUG, EPIC, story] })),
    });
    await type('type-name', 'Story');
    const bugIcon = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
      (radio) => radio.labels?.[0]?.textContent?.trim() === 'Bug',
    );
    bugIcon?.click();
    await settle();
    button('Add')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([
      { name: 'Story', icon: 'bug', level: 'standard', version: 7 },
    ]);
    expect(toast).toHaveBeenCalledWith('Story added.', 'done');
    expect(field('type-name')?.value).toBe('');
  });

  it('offers the idea glyph in every project, as the other three (Ideas plan task 1.9)', async () => {
    const idea: IssueType = {
      id: '019aa0c0-0000-7000-8000-00000000030a',
      name: 'Proposal',
      icon: 'idea',
      level: 'standard',
    };
    const { el, type, button, sent, settle } = await render({
      ...loaded(),
      'POST /projects/FLT/types': ok(answered(FLEET_SETTINGS, { types: [TASK, BUG, EPIC, idea] })),
    });
    // The icon choices come first, then the levels.
    const icons = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].slice(0, 4);
    expect(icons.map((radio) => radio.labels?.[0]?.textContent?.trim())).toEqual([
      'Task',
      'Bug',
      'Epic',
      'Idea',
    ]);
    await type('type-name', 'Proposal');
    icons[3]?.click();
    await settle();
    button('Add')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([
      { name: 'Proposal', icon: 'idea', level: 'standard', version: 7 },
    ]);
  });

  it('says "A type named Bug exists." for a taken name and keeps what was typed', async () => {
    const { type, button, settle, field, el } = await render({
      ...loaded(),
      'POST /projects/FLT/types': refused(422, 'validation_failed', { fields: { name: 'taken' } }),
    });
    await type('type-name', 'bug');
    button('Add')?.click();
    await settle();
    const input = field('type-name');
    expect(input?.value).toBe('bug');
    expect(input?.getAttribute('aria-invalid')).toBe('true');
    // Said in the spelling of the type that has the name.
    expect(el.textContent).toContain('A type named Bug exists.');
    expect(document.activeElement).toBe(input);
  });

  it('renames in the row with Save and Cancel; Escape cancels; focus returns to the row’s "More for Bug" button', async () => {
    const { item, field, type, button, settle, sent, rows } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/types/${BUG.id}`]: ok(
        answered(FLEET_SETTINGS, { types: [TASK, { ...BUG, name: 'Defect' }, EPIC] }),
      ),
    });
    (await item('Bug', 'Rename'))?.click();
    await settle();
    expect(field('rename')?.value).toBe('Bug');
    expect(document.activeElement).toBe(field('rename'));
    // While renaming, the row's More is out of the way.
    expect(button('More for Bug')).toBeUndefined();
    field('rename')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(field('rename')).toBeNull();
    expect(document.activeElement).toBe(button('More for Bug'));
    (await item('Bug', 'Rename'))?.click();
    await settle();
    await type('rename', 'Defect');
    button('Save')?.click();
    await settle();
    expect(sent('PATCH').map((call) => call.body)).toEqual([{ name: 'Defect', version: 7 }]);
    expect(rows()[1]).toBe('Defect Standard');
    expect(document.activeElement).toBe(button('More for Defect'));
  });

  it('changes the level from the row’s menu, and disables it with its reason while issues use it', async () => {
    const { item, settle, sent } = await render({
      ...loaded(),
      [`PATCH /projects/FLT/types/${BUG.id}`]: ok(
        answered(FLEET_SETTINGS, { types: [TASK, { ...BUG, level: 'epic' }, EPIC] }),
      ),
    });
    const inUse = await item('Task', 'Make Task an epic');
    expect(inUse?.getAttribute('aria-disabled')).toBe('true');
    expect(inUse?.textContent).toContain(
      'Issues use Task, so its level cannot change. To change it, add a type of the level you want and remove Task, moving its issues there.',
    );
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
    );
    await settle();
    (await item('Bug', 'Make Bug an epic'))?.click();
    await settle();
    expect(sent('PATCH').map((call) => [call.path, call.body])).toEqual([
      [`/projects/FLT/types/${BUG.id}`, { level: 'epic', version: 7 }],
    ]);
  });

  it('moves a type up and sends the whole order', async () => {
    const { button, settle, sent, rows } = await render({
      ...loaded(),
      'PUT /projects/FLT/types/order': ok(answered(FLEET_SETTINGS, { types: [BUG, TASK, EPIC] })),
    });
    button('Move Bug up')?.click();
    await settle();
    expect(sent('PUT').map((call) => call.body)).toEqual([
      { ids: [BUG.id, TASK.id, EPIC.id], version: 7 },
    ]);
    expect(rows()[0]).toBe('Bug Standard Default for new issues');
  });

  it('removes an unused type after its dialog', async () => {
    const { item, settle, sent, toast, rows } = await render({
      ...loaded(),
      [`POST /projects/FLT/types/${BUG.id}/retire`]: ok(
        answered(FLEET_SETTINGS, { types: [TASK, EPIC] }),
      ),
    });
    (await item('Bug', 'Remove Bug'))?.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('No issue uses Bug.');
    dialogButton('Remove Bug')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([{ version: 7 }]);
    expect(toast).toHaveBeenCalledWith('Bug removed.', 'done');
    expect(rows()).toEqual(['Task Standard Default for new issues', 'Epic Epic']);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('asks where the issues go when the type is in use and sends moveTo', async () => {
    const used: ProjectSettings = { ...FLEET_SETTINGS, inUse: { statuses: [], types: [BUG.id] } };
    const { item, settle, sent } = await render({
      ...loaded(used),
      [`POST /projects/FLT/types/${BUG.id}/retire`]: ok(answered(used, { types: [TASK, EPIC] })),
    });
    (await item('Bug', 'Remove Bug'))?.click();
    await settle();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Issues use Bug. Choose the type they move to.');
    dialog?.querySelector<HTMLButtonElement>('button[aria-haspopup]')?.click();
    await settle();
    // Only a type of the same level: Epic is not offered.
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(
      options.map((node) =>
        (node.querySelector('[class~="tw:sr-only"]') ?? node).textContent?.trim(),
      ),
    ).toEqual(['Task']);
    options[0]?.click();
    await settle();
    dialogButton('Remove Bug')?.click();
    await settle();
    expect(sent('POST').map((call) => call.body)).toEqual([{ moveTo: TASK.id, version: 7 }]);
  });

  it('says "That type is gone. Choose another." in the dialog when the destination went meanwhile', async () => {
    const used: ProjectSettings = {
      ...FLEET_SETTINGS,
      inUse: { statuses: [], types: [BUG.id] },
    };
    const { item, settle } = await render({
      'GET /projects/FLT/settings': [
        ok(used),
        ok(
          answered(used, {
            types: [BUG, EPIC, { ...TASK, id: TASK.id.replace('301', '399'), name: 'Chore' }],
          }),
        ),
      ],
      [`POST /projects/FLT/types/${BUG.id}/retire`]: refused(422, 'validation_failed', {
        fields: { moveTo: 'unknown' },
      }),
    });
    (await item('Bug', 'Remove Bug'))?.click();
    await settle();
    document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-haspopup]')?.click();
    await settle();
    document.querySelector<HTMLElement>('[role="option"]')?.click();
    await settle();
    dialogButton('Remove Bug')?.click();
    await settle();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'That type is gone. Choose another.',
    );
  });

  it('disables Remove of the last standard type with its reason', async () => {
    const { item } = await render(loaded(answered(FLEET_SETTINGS, { types: [TASK, EPIC] })));
    const remove = await item('Task', 'Remove Task');
    expect(remove?.getAttribute('aria-disabled')).toBe('true');
    expect(remove?.textContent).toContain('A project keeps at least one standard issue type.');
  });

  it('is read-only for a Member and for an archived project', async () => {
    const member = await render(loaded(settingsAs('Member')), { me: PIOTR });
    expect(member.rows()).toHaveLength(3);
    expect(member.el.querySelectorAll('button, input').length).toBe(0);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const archived = await render(
      loaded(answered(FLEET_SETTINGS, { archivedAt: '2026-11-13T09:00:00.000Z' })),
    );
    expect(archived.el.querySelectorAll('button, input').length).toBe(0);
  });

  it('sends no second command while one runs: Add and the rename’s Save are held, Enter included', async () => {
    let release: () => void = () => undefined;
    const server = fakeServer({
      ...loaded(),
      'PUT /projects/FLT/types/order': ok(answered(FLEET_SETTINGS, { types: [BUG, TASK, EPIC] })),
    });
    const { fixture, el, item, button, type, settle, sent } = await render(loaded());
    (await item('Bug', 'Rename'))?.click();
    await settle();
    await type('type-name', 'Story');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve));
      return server.fetch(input, init);
    });
    button('Move Epic up')?.click();
    await tick();
    fixture.detectChanges();
    expect(button('Add')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Save')?.getAttribute('aria-disabled')).toBe('true');
    for (const form of el.querySelectorAll('form')) form.requestSubmit();
    await tick();
    release();
    await settle();
    expect([...sent('GET'), ...server.calls].map((call) => call.method)).toEqual(['GET', 'PUT']);
  });

  it('keeps the row busy while its command runs', async () => {
    let release: () => void = () => undefined;
    const server = fakeServer({
      ...loaded(),
      [`PATCH /projects/FLT/types/${BUG.id}`]: ok(
        answered(FLEET_SETTINGS, { types: [TASK, { ...BUG, level: 'epic' }, EPIC] }),
      ),
    });
    const { fixture, item, el, button, settle } = await render(loaded());
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve));
      return server.fetch(input, init);
    });
    (await item('Bug', 'Make Bug an epic'))?.click();
    // Not whenStable: it would wait for the answer this case holds back.
    await tick();
    fixture.detectChanges();
    const bug = el.querySelectorAll('ul[aria-label="Issue types"] > li')[1];
    expect(bug?.querySelector('.wl-spinner')).not.toBeNull();
    expect(button('More for Bug')?.getAttribute('aria-disabled')).toBe('true');
    expect(button('Move Bug up')?.getAttribute('aria-disabled')).toBe('true');
    release();
    await settle();
    expect(el.querySelector('.wl-spinner')).toBeNull();
  });
});
