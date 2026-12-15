import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CustomField, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { OrgFieldsSection } from './org-fields-section';
import { ORG_FIELDS, customer, due, refused, region } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
/** An organisation Owner, who may define fields. */
const OWNER: Me = {
  ...ANNA,
  rules: [...ANNA.rules, { action: 'defineFields', subject: 'Organisation' }],
};
const menuItems = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

async function render(routes: Record<string, Reply | readonly Reply[]>, me: Me = OWNER) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(OrgFieldsSection);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await tick();
    await fixture.whenStable();
  };
  await settle();
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => (node.getAttribute('aria-label') ?? text(node)) === name,
    );
  const list = (selector = '.fields') =>
    [...el.querySelectorAll(`${selector} li`)].map((row) =>
      [
        text(row.querySelector('.name')),
        text(row.querySelector('.kind')),
        [...row.querySelectorAll('app-chip')].map(text).join(', '),
      ].filter(Boolean),
    );
  const more = async (name: string) => {
    button(`More for ${name}`)?.click();
    await settle();
  };
  return { fixture, el, server, toast, settle, button, list, more };
}

describe('OrgFieldsSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.getElementById('wl-announcer')?.remove();
  });

  it('lists active fields with their type and options, under its h2 and lead', async () => {
    const { el, list } = await render({ 'GET /fields': ok(ORG_FIELDS) });
    expect(text(el.querySelector('h2'))).toBe('Custom fields');
    expect(text(el.querySelector('.lead'))).toContain(
      'Fields are defined once for the organisation. Each project chooses which to show. A retired field or option keeps its values and can be restored.',
    );
    expect(list()).toEqual([
      ['Customer', 'Select', 'Northwind, Contoso Ltd'],
      ['Due', 'Date'],
      ['Estimate hours', 'Number'],
      ['Needs design', 'Checkbox'],
      ['Platforms', 'Multi-select', 'iOS, Android, Web'],
      ['Reviewer', 'Person'],
      ['Release note', 'Text'],
    ]);
    // The retired option is not listed among the field's options; the retired field waits in a closed disclosure.
    const retired = el.querySelector('app-disclosure');
    expect(text(retired?.querySelector('button'))).toBe('Retired fields');
    expect(retired?.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('creates a field: Create field opens the form above the list, focused, and the list takes the answer', async () => {
    const created: CustomField = {
      ...due,
      id: '019aa0c0-0000-7000-8000-000000000599',
      name: 'Severity',
    };
    const { el, button, settle, server, list, toast } = await render({
      'GET /fields': ok(ORG_FIELDS),
      'POST /fields': ok(created),
    });
    const create = button('Create field');
    // The screen's one accent action.
    expect(create?.classList.contains('wl-btn--accent')).toBe(true);
    create?.click();
    await settle();
    const form = el.querySelector('app-field-form');
    expect(form?.compareDocumentPosition(el.querySelector('.fields')!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    // The section's Create field hides while the form is open: one on the screen.
    expect(el.querySelectorAll('section > .head button').length).toBe(0);
    const name = el.querySelector<HTMLInputElement>('input[name="name"]');
    expect(document.activeElement).toBe(name);
    name!.value = 'Severity';
    name!.dispatchEvent(new Event('input'));
    await settle();
    form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await settle();
    expect(server.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/fields',
      body: { name: 'Severity', type: 'text' },
    });
    expect(el.querySelector('app-field-form')).toBeNull();
    expect(list().at(-1)).toEqual(['Severity', 'Date']);
    // The new row's More takes focus, which says the field is there; no toast besides.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('More for Severity');
    expect(toast).not.toHaveBeenCalled();
  });

  it('keeps the form open with the server’s "A field named Customer exists."', async () => {
    const { el, button, settle } = await render({
      'GET /fields': ok(ORG_FIELDS),
      'POST /fields': refused(422, 'validation_failed', { fields: { name: 'taken' } }),
    });
    button('Create field')?.click();
    await settle();
    const name = el.querySelector<HTMLInputElement>('input[name="name"]');
    name!.value = 'customer';
    name!.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLButtonElement>('app-field-form button[type="submit"]')?.click();
    await settle();
    expect(text(el.querySelector('app-field-form .wl-error'))).toBe(
      'A field named customer exists.',
    );
  });

  it('edits a field: Edit from its More opens the form with the field, Save sends its version and puts focus back on More', async () => {
    const { el, more, settle, server, list } = await render({
      'GET /fields': ok(ORG_FIELDS),
      [`PATCH /fields/${due.id}`]: ok({ ...due, name: 'Due date', version: 2 }),
    });
    await more('Due');
    menuItems()
      .find((item) => text(item) === 'Edit')
      ?.click();
    await settle();
    expect(text(el.querySelector('app-field-form h2'))).toBe('Edit Due');
    // The field edited leaves the list while its form is open.
    expect(list().map((row) => row[0])).not.toContain('Due');
    const name = el.querySelector<HTMLInputElement>('input[name="name"]');
    name!.value = 'Due date';
    name!.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLButtonElement>('app-field-form button[type="submit"]')?.click();
    await settle();
    expect(server.calls.at(-1)?.body).toEqual({ name: 'Due date', version: 1 });
    expect(list()[1]).toEqual(['Due date', 'Date']);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('More for Due date');
  });

  it('keeps every other row in its column while one is edited', async () => {
    const { el, more, settle } = await render({ 'GET /fields': ok(ORG_FIELDS) });
    const columns = () =>
      [...el.querySelectorAll('.fields > ul')].map((column) =>
        [...column.querySelectorAll('.name')].map(text),
      );
    expect(columns()).toEqual([
      ['Customer', 'Due', 'Estimate hours', 'Needs design'],
      ['Platforms', 'Reviewer', 'Release note'],
    ]);
    await more('Release note');
    menuItems()
      .find((item) => text(item) === 'Edit')
      ?.click();
    await settle();
    expect(columns()).toEqual([
      ['Customer', 'Due', 'Estimate hours', 'Needs design'],
      ['Platforms', 'Reviewer'],
    ]);
  });

  it('retires after its confirm and lists it under Retired fields', async () => {
    const retired = { ...customer, version: 2, retiredAt: '2026-11-22T09:00:00.000Z' };
    const { el, more, settle, server, list } = await render({
      'GET /fields': ok(ORG_FIELDS),
      [`POST /fields/${customer.id}/retire`]: ok(retired),
    });
    await more('Customer');
    menuItems()
      .find((item) => text(item) === 'Retire…')
      ?.click();
    await settle();
    expect(text(dialog()?.querySelector('h2'))).toBe('Retire Customer?');
    expect(text(dialog())).toContain(
      'Customer disappears from every project. Values stay on the issues and come back if you restore it.',
    );
    [...(dialog()?.querySelectorAll('button') ?? [])]
      .find((node) => text(node) === 'Retire Customer')
      ?.click();
    await settle();
    expect(server.calls.at(-1)).toEqual({
      method: 'POST',
      path: `/fields/${customer.id}/retire`,
      body: { version: 1 },
    });
    expect(list().map((row) => row[0])).not.toContain('Customer');
    el.querySelector<HTMLButtonElement>('app-disclosure button')?.click();
    await settle();
    expect(list('app-disclosure').map((row) => row[0])).toEqual(['Customer', 'Region']);
  });

  it('sends nothing when the retire is cancelled, and puts focus back on the field’s More', async () => {
    const { more, settle, server } = await render({ 'GET /fields': ok(ORG_FIELDS) });
    await more('Due');
    menuItems()
      .find((item) => text(item) === 'Retire…')
      ?.click();
    await settle();
    [...(dialog()?.querySelectorAll('button') ?? [])]
      .find((node) => text(node) === 'Cancel')
      ?.click();
    await settle();
    expect(server.calls.filter((call) => call.method === 'POST')).toEqual([]);
    // The menu item that opened the confirm is gone: focus goes to the More it came from, not the body.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('More for Due');
  });

  it('puts focus on the new row even when the server words its name another way', async () => {
    const created: CustomField = {
      ...due,
      id: '019aa0c0-0000-7000-8000-000000000598',
      name: 'Severity level',
    };
    const { el, button, settle } = await render({
      'GET /fields': ok(ORG_FIELDS),
      'POST /fields': ok(created),
    });
    button('Create field')?.click();
    await settle();
    const name = el.querySelector<HTMLInputElement>('input[name="name"]');
    name!.value = 'Severity';
    name!.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLButtonElement>('app-field-form button[type="submit"]')?.click();
    await settle();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('More for Severity level');
  });

  it('restores, and says when the name is taken meanwhile', async () => {
    const restored = { ...region, version: 4, retiredAt: null };
    const { el, button, settle, list, toast } = await render({
      'GET /fields': [ok(ORG_FIELDS), ok([...ORG_FIELDS.slice(0, -1), restored])],
      [`POST /fields/${region.id}/restore`]: [
        refused(422, 'validation_failed', { fields: { name: 'taken' } }),
        ok(restored),
      ],
    });
    el.querySelector<HTMLButtonElement>('app-disclosure button')?.click();
    await settle();
    button('Restore Region')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith(
      'A field named Region is in use. Rename that one, then restore Region.',
    );
    button('Restore Region')?.click();
    await settle();
    expect(list().at(-1)?.[0]).toBe('Region');
    expect(el.querySelector('app-disclosure')).toBeNull();
  });

  it('shows the empty state with Create field', async () => {
    const { el, button, settle } = await render({ 'GET /fields': ok([]) });
    const empty = el.querySelector('app-empty-state');
    expect(text(empty?.querySelector('h2'))).toBe('No fields yet.');
    expect(text(empty)).toContain(
      'Create a field once; each project then chooses whether to show it.',
    );
    // The empty state's button is the one Create field on the screen.
    expect(el.querySelectorAll('section > .head button').length).toBe(0);
    button('Create field')?.click();
    await settle();
    expect(el.querySelector('app-field-form')).not.toBeNull();
    expect(el.querySelector('app-empty-state')).toBeNull();
  });

  it('is read-only for a Member', async () => {
    const { el, list, fixture } = await render({ 'GET /fields': ok(ORG_FIELDS) }, PIOTR);
    expect(list()).toHaveLength(7);
    expect(el.querySelector('[aria-label^="More for"]')).toBeNull();
    expect([...el.querySelectorAll('button')].map(text)).toEqual(['Retired fields']);
    el.querySelector<HTMLButtonElement>('app-disclosure button')?.click();
    await fixture.whenStable();
    expect(list('app-disclosure').map((row) => row[0])).toEqual(['Region']);
    expect(el.querySelector('[aria-label^="Restore"]')).toBeNull();
  });

  it('shows the Member an empty list without Create field', async () => {
    const { el } = await render({ 'GET /fields': ok([]) }, PIOTR);
    expect(text(el.querySelector('app-empty-state'))).toContain(
      'An Owner or Admin creates them here.',
    );
    expect(el.querySelectorAll('button')).toHaveLength(0);
  });

  it('shows loading and failed states, and Try again reads the list again', async () => {
    const { el, button, settle, list } = await render({
      'GET /fields': ['offline', ok(ORG_FIELDS)],
    });
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'Fields could not be loaded. Check your connection and try again.',
    );
    button('Try again')?.click();
    await settle();
    expect(list()).toHaveLength(7);
  });

  it('keeps a row busy while its command runs: its More waits, the others stay usable', async () => {
    const { el, more, settle } = await render({ 'GET /fields': ok(ORG_FIELDS) });
    const fake = vi.mocked(globalThis.fetch).getMockImplementation();
    let answer: (value: Response) => void = () => undefined;
    vi.mocked(globalThis.fetch).mockImplementation((input, init) =>
      init?.method === 'POST'
        ? new Promise<Response>((resolve) => (answer = resolve))
        : fake!(input, init),
    );
    await more('Customer');
    menuItems()
      .find((item) => text(item) === 'Retire…')
      ?.click();
    await settle();
    [...(dialog()?.querySelectorAll('button') ?? [])]
      .find((node) => text(node) === 'Retire Customer')
      ?.click();
    const busyMore = () => el.querySelector('[aria-label="More for Customer"]');
    const otherMore = el.querySelector('[aria-label="More for Due"]');
    await vi.waitFor(() =>
      expect([
        busyMore()?.getAttribute('aria-disabled'),
        otherMore?.getAttribute('aria-disabled'),
        !!busyMore()?.closest('li')?.querySelector('.wl-spinner'),
      ]).toEqual(['true', null, true]),
    );
    const retired = { ...customer, version: 2, retiredAt: '2026-11-22T09:00:00.000Z' };
    answer(new Response(JSON.stringify(retired), { status: 200 }));
    await settle();
    expect(el.querySelector('[aria-label="More for Customer"]')).toBeNull();
  });

  it('says a conflict and keeps the form open with what was typed', async () => {
    const { el, more, settle, toast } = await render({
      'GET /fields': ok(ORG_FIELDS),
      [`PATCH /fields/${due.id}`]: refused(409, 'version_conflict', { version: 2 }),
    });
    await more('Due');
    menuItems()
      .find((item) => text(item) === 'Edit')
      ?.click();
    await settle();
    const name = el.querySelector<HTMLInputElement>('input[name="name"]');
    name!.value = 'Due date';
    name!.dispatchEvent(new Event('input'));
    await settle();
    el.querySelector<HTMLButtonElement>('app-field-form button[type="submit"]')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith(
      'Somebody else changed this field. Your change was not saved; check it and save again.',
    );
    expect(el.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe('Due date');
  });
});
