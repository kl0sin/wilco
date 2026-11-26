import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomField, FieldSwitch, Me, ProjectSettings } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { FieldsSection } from './fields-section';
import { SettingsStore } from './settings.store';
import {
  BUG,
  FLEET_SETTINGS,
  TASK,
  answered,
  customer,
  due,
  needsDesign,
  refused,
  reviewer,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const announced = () => document.getElementById('wl-announcer')?.textContent ?? '';
const said = () => new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS + 20));
/** The text of the elements an element's aria-describedby names. */
const description = (node: Element | null | undefined) =>
  (node?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => text(document.getElementById(id)))
    .join(' ');
/** An organisation Owner, who may define fields. */
const OWNER: Me = {
  ...ANNA,
  rules: [...ANNA.rules, { action: ['read', 'defineFields'], subject: 'Organisation' }],
};
/** A project Admin who is an organisation Member: may switch fields, not define them. */
const JAN: Me = { ...PIOTR, user: { ...PIOTR.user, name: 'Jan S.' } };

const on = (field: CustomField, rest: Partial<FieldSwitch> = {}): FieldSwitch => ({
  field,
  enabled: true,
  required: false,
  typeIds: null,
  ...rest,
});
const off = (field: CustomField): FieldSwitch => ({
  field,
  enabled: false,
  required: false,
  typeIds: null,
});
const withFields = (fields: FieldSwitch[], settings = FLEET_SETTINGS): ProjectSettings =>
  answered(settings, {}, { fields });
const SHOWN = withFields([
  on(customer, { required: true }),
  on(due, { typeIds: [TASK.id, BUG.id] }),
  off(reviewer),
  on(needsDesign),
]);

async function render(routes: Record<string, Reply | readonly Reply[]>, options: { me?: Me } = {}) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? OWNER) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(FieldsSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await tick();
    await fixture.whenStable();
  };
  /** A control by its accessible name, from aria-labelledby, aria-label or its label. */
  const named = (name: string) =>
    [...el.querySelectorAll<HTMLElement>('button, input')].find((node) => {
      const ids = node.getAttribute('aria-labelledby');
      const label = ids
        ? ids
            .split(' ')
            .map((id) => text(document.getElementById(id)))
            .join(' ')
        : (node.getAttribute('aria-label') ?? text((node as HTMLInputElement).labels?.[0]));
      return label === name;
    });
  const row = (name: string) =>
    [...el.querySelectorAll('li')].find((node) => text(node.querySelector('.name')) === name);
  const puts = () => server.calls.filter((call) => call.method === 'PUT');
  return { fixture, el, server, toast, settle, named, row, puts };
}

const loaded = (settings: ProjectSettings = SHOWN) => ({
  'GET /projects/FLT/settings': ok(settings),
});

describe('FieldsSection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists every organisation field with its type in words', async () => {
    const { el } = await render(loaded());
    expect(text(el.querySelector('h2'))).toBe('Fields');
    expect(
      [...el.querySelectorAll('li')].map((node) => [
        text(node.querySelector('.name')),
        text(node.querySelector('.kind')),
      ]),
    ).toEqual([
      ['Customer', 'Select'],
      ['Due', 'Date'],
      ['Reviewer', 'Person'],
      ['Needs design', 'Checkbox'],
    ]);
  });

  it('names every control after its field', async () => {
    const { named, el } = await render(loaded());
    expect(named('Show in Fleet: Customer')?.getAttribute('role')).toBe('switch');
    expect(named('Customer required')?.getAttribute('role')).toBe('switch');
    const group = [...el.querySelectorAll('fieldset')].map((node) =>
      text(node.querySelector('legend .tw\\:sr-only') ?? node.querySelector('legend')),
    );
    expect(group).toContain('Show Customer for');
    expect(named('Show Due for Bug')?.getAttribute('type')).toBe('checkbox');
  });

  it('describes Required as "Asked when someone clears it. Existing issues are not blocked."', async () => {
    const { named } = await render(loaded());
    const required = named('Customer required');
    expect(text(document.getElementById(required?.getAttribute('aria-describedby') ?? ''))).toBe(
      'Asked when someone clears it. Existing issues are not blocked.',
    );
  });

  it('switches a field on for every type and sends it', async () => {
    const { named, settle, puts } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${reviewer.id}`]: ok(
        withFields([
          on(customer, { required: true }),
          on(due, { typeIds: [TASK.id, BUG.id] }),
          on(reviewer),
          on(needsDesign),
        ]),
      ),
    });
    named('Show in Fleet: Reviewer')?.click();
    await settle();
    expect(puts().map((call) => [call.path, call.body])).toEqual([
      [
        `/projects/FLT/fields/${reviewer.id}`,
        { enabled: true, required: false, typeIds: null, version: 8 },
      ],
    ]);
    expect(named('Show in Fleet: Reviewer')?.getAttribute('aria-checked')).toBe('true');
  });

  it('says "Off. Values on issues are kept." for a field switched off', async () => {
    const { row } = await render(loaded());
    expect(text(row('Reviewer'))).toContain('Off. Values on issues are kept.');
    expect(text(row('Customer'))).not.toContain('Off.');
  });

  it('chooses types with checkboxes and sends typeIds, the whole list when all are chosen', async () => {
    const { named, settle, puts } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${due.id}`]: ok(SHOWN),
    });
    expect((named('Show Due for Task') as HTMLInputElement).checked).toBe(true);
    named('Show Due for Epic')?.click();
    await settle();
    expect(puts().map((call) => call.body)).toEqual([
      {
        enabled: true,
        required: false,
        typeIds: [TASK.id, BUG.id, FLEET_SETTINGS.project.types[2]?.id],
        version: 8,
      },
    ]);
  });

  it('asks for at least one type when Chosen types has none, and sends nothing', async () => {
    const { named, settle, puts, row } = await render(loaded());
    named('Chosen types')?.click();
    await settle();
    expect(puts()).toEqual([]);
    expect(text(row('Customer'))).toContain('Choose at least one type.');
    expect((named('Show Customer for Task') as HTMLInputElement).checked).toBe(false);
    // Back to All types: nothing to send, the stored switch is all types already.
    [
      ...(row('Customer')?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []),
    ][0]?.click();
    await settle();
    expect(puts()).toEqual([]);
    expect(text(row('Customer'))).not.toContain('Choose at least one type.');
  });

  it('keeps the last saved types when the last one is unchecked, and says why', async () => {
    const one = withFields([on(due, { typeIds: [BUG.id] })]);
    const { named, settle, puts, row } = await render(loaded(one));
    named('Show Due for Bug')?.click();
    await settle();
    expect(puts()).toEqual([]);
    expect(text(row('Due'))).toContain('Choose at least one type.');
  });

  it('makes a field required with its switch', async () => {
    const { named, settle, puts } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${due.id}`]: ok(SHOWN),
    });
    named('Due required')?.click();
    await settle();
    expect(puts().map((call) => call.body)).toEqual([
      { enabled: true, required: true, typeIds: [TASK.id, BUG.id], version: 8 },
    ]);
  });

  it('offers no Required for a checkbox field and says why', async () => {
    const { named, row } = await render(loaded());
    expect(named('Needs design required')).toBeUndefined();
    expect(text(row('Needs design'))).toContain('A checkbox is never required.');
  });

  it('leaves a switch showing the stored state when the server refuses the change', async () => {
    const { named, settle, toast } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${customer.id}`]: { status: 500, body: {} },
    });
    named('Show in Fleet: Customer')?.click();
    await settle();
    expect(named('Show in Fleet: Customer')?.getAttribute('aria-checked')).toBe('true');
    expect(toast).toHaveBeenCalledWith('Customer did not change. Try again.');
  });

  it('says a field retired meanwhile can no longer be shown, and reads the settings again', async () => {
    const { named, settle, toast, row } = await render({
      'GET /projects/FLT/settings': [
        ok(SHOWN),
        ok(withFields([on(due, { typeIds: [TASK.id, BUG.id] }), off(reviewer), on(needsDesign)])),
      ],
      [`PUT /projects/FLT/fields/${customer.id}`]: refused(404, 'field_not_found'),
    });
    named('Customer required')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('Customer was retired; it can no longer be shown.');
    expect(row('Customer')).toBeUndefined();
  });

  it('reads the settings again when a chosen type is gone', async () => {
    const { named, settle, toast, server } = await render({
      'GET /projects/FLT/settings': [ok(SHOWN), ok(SHOWN)],
      [`PUT /projects/FLT/fields/${due.id}`]: refused(422, 'validation_failed', {
        fields: { typeIds: 'unknown' },
      }),
    });
    named('Show Due for Epic')?.click();
    await settle();
    expect(server.calls.filter((call) => call.method === 'GET')).toHaveLength(2);
    expect(toast).toHaveBeenCalledWith('An issue type is gone. Choose the types again.');
  });

  it('shows the empty state with "Create fields" for an Owner or Admin and without it for a project Admin who is an organisation Member', async () => {
    const none = withFields([]);
    const owner = await render(loaded(none));
    expect(text(owner.el)).toContain('No fields in this organisation yet.');
    expect(owner.el.querySelector('a[href="/settings/fields"]')?.textContent?.trim()).toBe(
      'Create fields',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const jan = await render(loaded(none), { me: JAN });
    expect(text(jan.el)).toContain('No fields in this organisation yet.');
    expect(jan.el.querySelector('a')).toBeNull();
  });

  it('keeps the row busy while its command runs, and every other control held', async () => {
    let release: () => void = () => undefined;
    const server = fakeServer({
      ...loaded(),
      [`PUT /projects/FLT/fields/${customer.id}`]: ok(SHOWN),
    });
    const { fixture, named, settle } = await render(loaded());
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      await new Promise<void>((resolve) => (release = resolve));
      return server.fetch(input, init);
    });
    named('Customer required')?.click();
    await tick();
    fixture.detectChanges();
    expect(named('Customer required')?.getAttribute('aria-busy')).toBe('true');
    expect(named('Show in Fleet: Due')?.getAttribute('aria-disabled')).toBe('true');
    expect(named('Show Due for Task')?.getAttribute('aria-disabled')).toBe('true');
    release();
    await settle();
    expect(named('Customer required')?.getAttribute('aria-busy')).toBeNull();
  });

  it('is read-only for a Member: Shown or Off and the scope in words', async () => {
    const member = answered({ ...SHOWN, project: { ...SHOWN.project, role: 'Member' } });
    const { el, row } = await render(loaded(member), { me: PIOTR });
    expect(el.querySelectorAll('button, input').length).toBe(0);
    expect(text(row('Customer'))).toBe('Customer Select Shown For every type. Required.');
    expect(text(row('Due'))).toBe('Due Date Shown For Task, Bug.');
    expect(text(row('Reviewer'))).toBe('Reviewer Person Off Off. Values on issues are kept.');
  });

  it('wraps a 60-character name beside its switch', async () => {
    const long = {
      ...customer,
      name: 'Abnahmebereitschaft der Fahrzeugflotte im Depot Nord-West XY',
    };
    const { row } = await render(loaded(withFields([on(long)])));
    expect(text(row(long.name)?.querySelector('.name'))).toBe(long.name);
  });

  it('puts a refused type checkbox back to what is stored', async () => {
    const { named, settle, toast } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${due.id}`]: { status: 500, body: {} },
    });
    const epic = named('Show Due for Epic') as HTMLInputElement;
    epic.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('Due did not change. Try again.');
    expect((named('Show Due for Epic') as HTMLInputElement).checked).toBe(false);
    expect((named('Show Due for Task') as HTMLInputElement).checked).toBe(true);
  });

  it('puts a refused "All types" back: Chosen types stays checked', async () => {
    const { row, settle, toast } = await render({
      ...loaded(),
      [`PUT /projects/FLT/fields/${due.id}`]: { status: 500, body: {} },
    });
    const radios = () => [
      ...(row('Due')?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? []),
    ];
    radios()[0]?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('Due did not change. Try again.');
    expect(radios().map((radio) => radio.checked)).toEqual([false, true]);
  });

  it('says "Choose at least one type." once and describes the choices with it', async () => {
    const one = withFields([on(due, { typeIds: [BUG.id] })]);
    const { named, settle } = await render(loaded(one));
    expect(description(named('Show Due for Task'))).toBe('');
    named('Show Due for Bug')?.click();
    await settle();
    await said();
    expect(announced()).toBe('Choose at least one type.');
    expect(description(named('Show Due for Task'))).toBe('Choose at least one type.');
    expect(description(named('Show Due for Bug'))).toBe('Choose at least one type.');
    expect(description(named('Chosen types'))).toBe('Choose at least one type.');
  });

  it('says "Choose at least one type." when Chosen types starts with none', async () => {
    const { named, settle } = await render(loaded());
    named('Chosen types')?.click();
    await settle();
    await said();
    expect(announced()).toBe('Choose at least one type.');
  });

  it('lets "Show in" a long project name wrap beside its switch', async () => {
    const long = answered(SHOWN, { name: 'Platform for handling customer issues' });
    const { el, named } = await render(loaded(long));
    expect(named('Show in Platform for handling customer issues: Customer')).toBeDefined();
    expect(text(el.querySelector('.show'))).toContain(
      'Show in Platform for handling customer issues',
    );
  });
});
