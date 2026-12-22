import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me, Organisation } from '@wilco/contracts';
import { fakeServer, holdWrites, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { OrgGeneralSection } from './org-general-section';
import { refused } from './testing';
import { BROWSER_ZONE } from './time-zones';

const ok = (body: unknown): Reply => ({ status: 200, body });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const CONFLICT =
  'Somebody else changed these settings. Your change was not saved; check it and save again.';
/** An Owner, who may change the organisation's settings. */
const OWNER: Me = {
  ...ANNA,
  rules: [...ANNA.rules, { action: ['read', 'updateSettings'], subject: 'Organisation' }],
};
/** An Admin: reads the settings, defines fields, changes neither the name nor the zone. */
const ADMIN: Me = {
  ...ANNA,
  organisationRole: 'Admin',
  rules: [...ANNA.rules, { action: ['read', 'defineFields'], subject: 'Organisation' }],
};
const DEPOT: Organisation = { name: 'Depot crew', timeZone: 'UTC', version: 4 };
/** Tuesday 24 November 2026, 22:00 UTC: already Wednesday in Tokyo. */
const LATE = new Date('2026-11-24T22:00:00Z');

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me | Me[]; confirm?: boolean; browser?: string | null } = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const people = [options.me ?? OWNER].flat();
  let asks = 0;
  const asked: ConfirmRequest[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NOW, useValue: () => LATE },
      {
        provide: BROWSER_ZONE,
        useValue: options.browser === undefined ? 'Europe/Warsaw' : options.browser,
      },
      {
        provide: SessionClient,
        useValue: { me: () => Promise.resolve(people[Math.min(asks++, people.length - 1)]) },
      },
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
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(OrgGeneralSection);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
  };
  await settle();
  const name = () => el.querySelector<HTMLInputElement>('input[name="name"]');
  const zone = () => el.querySelector<HTMLButtonElement>('app-select button');
  const typeName = async (value: string) => {
    const field = name();
    if (!field) throw new Error('no Name field');
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  const choose = async (label: string) => {
    zone()?.click();
    await settle();
    const search = document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
    if (!search) throw new Error('the time zone list did not open');
    search.value = label;
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
  };
  const button = (words: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((node) => text(node) === words);
  const bar = () => el.querySelector('app-save-bar [role="region"]');
  const patches = () => server.calls.filter((call) => call.method === 'PATCH');
  const describedBy = (node: Element | null) =>
    (node?.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => text(document.getElementById(id)));
  return {
    fixture,
    el,
    server,
    toast,
    asked,
    settle,
    name,
    zone,
    typeName,
    choose,
    button,
    bar,
    patches,
    describedBy,
  };
}

const loaded = (organisation: Organisation = DEPOT) => ({ 'GET /organisation': ok(organisation) });

describe('OrgGeneralSection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.replaceChildren());
  });

  it('fills the form from the organisation: its name, and its zone with the offset and the time there now', async () => {
    const { el, name, zone, describedBy } = await render(loaded());
    expect(text(el.querySelector('h2'))).toBe('General');
    expect(name()?.value).toBe('Depot crew');
    expect(text(zone())).toContain('UTC');
    expect(text(zone())).toContain('GMT+0');
    expect(text(zone())).toContain('22:00');
    expect(describedBy(zone())).toEqual(['Today in the organisation is Tuesday, November 24.']);
    expect(describedBy(name())).toEqual([]);
  });

  it('lists every zone the browser knows, the person’s own first, and finds one by a city or an offset', async () => {
    const { zone, settle } = await render(loaded());
    zone()?.click();
    await settle();
    const options = () =>
      [...document.querySelectorAll('.cdk-overlay-container [role="option"]')].map((node) =>
        text(node.querySelector('.tw\\:sr-only')),
      );
    expect(options().slice(0, 2)).toEqual(['Warsaw, Europe, GMT+1, 23:00', 'UTC, GMT+0, 22:00']);
    expect(options().length).toBeGreaterThan(300);
    const search = document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
    for (const [typed, first] of [
      ['tok', 'Tokyo, Asia, GMT+9, 07:00'],
      ['+5:30', 'Colombo, Asia, GMT+5:30, 03:30'],
    ] as const) {
      if (search) search.value = typed;
      search?.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      expect(options()[0]).toBe(first);
    }
    if (search) search.value = 'Atlantis';
    search?.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(text(document.querySelector('.cdk-overlay-container [role="status"]'))).toBe(
      'No time zone matches “Atlantis”. Try a city, such as Lisbon, or an offset, such as +5:30.',
    );
  });

  it('says before the save what the new zone does to the days, and saves only what changed, with the version', async () => {
    const tokyo = { ...DEPOT, timeZone: 'Asia/Tokyo', version: 5 };
    const { el, choose, bar, button, patches, settle, zone, describedBy } = await render({
      ...loaded(),
      'PATCH /organisation': ok(tokyo),
    });
    expect(el.querySelector('.before')).toBeNull();
    await choose('tokyo');
    expect(text(zone())).toContain('Tokyo, Asia');
    expect(describedBy(zone())).toEqual(['Saved: UTC.']);
    expect(text(el.querySelector('.before'))).toBe(
      [
        'Before you save',
        'Days will end at midnight in Tokyo, 9 hours before midnight in UTC. It is already Wednesday, November 25 there, so “today” on every board and backlog becomes that day.',
        'A running sprint whose last day is Tuesday, November 24 ends the next time anyone opens its project, and its unfinished issues move to the next sprint or the backlog. Changing the zone back does not reopen it.',
        'Sprint dates stay as they are. Days in a status and the Resolved since filter count days in the new zone.',
      ].join(' '),
    );
    expect(bar()).not.toBeNull();
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([{ timeZone: 'Asia/Tokyo', version: 4 }]);
    expect(text(bar())).toContain('Saved');
    expect(el.querySelector('.before')).toBeNull();
    expect(describedBy(zone())).toEqual(['Today in the organisation is Wednesday, November 25.']);
  });

  it('offers the person’s own zone in one click, and not once it is chosen', async () => {
    const { button, zone, settle, el } = await render(loaded());
    const use = button('Use your time zone, Warsaw (GMT+1)');
    use?.click();
    await settle();
    expect(text(zone())).toContain('Warsaw, Europe');
    expect(el.querySelector('.suggest')).toBeNull();
    // The button is gone with the choice: focus is on the picker that shows it.
    expect(document.activeElement).toBe(zone());
  });

  it('offers no zone of its own when the browser does not say one', async () => {
    const { el } = await render(loaded(), { browser: null });
    expect(el.querySelector('.suggest')).toBeNull();
  });

  it('keeps the zone the server spelled after a save, so nothing is left to save', async () => {
    const { choose, bar, button, settle, zone } = await render({
      ...loaded(),
      'PATCH /organisation': ok({ ...DEPOT, timeZone: 'Asia/Calcutta', version: 5 }),
    });
    await choose('kolkata');
    button('Save')?.click();
    await settle();
    expect(text(bar())).not.toContain('Unsaved changes');
    expect(text(zone())).toContain('Kolkata');
  });

  it('trims the name, refuses an empty one before sending, and shows the server’s refusal under the field', async () => {
    const { typeName, button, settle, patches, name, describedBy } = await render({
      ...loaded(),
      'PATCH /organisation': refused(422, 'validation_failed', { fields: { name: 'too_big' } }),
    });
    await typeName('   ');
    button('Save')?.click();
    await settle();
    expect(patches()).toEqual([]);
    expect(describedBy(name())).toEqual(['Enter a name.']);
    await typeName('  Depot floor  ');
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([{ name: 'Depot floor', version: 4 }]);
    expect(describedBy(name())).toEqual(['At most 100 characters.']);
    expect(document.activeElement).toBe(name());
  });

  it('says under the field when the server cannot count days in the zone', async () => {
    const { choose, button, settle, zone, describedBy } = await render({
      ...loaded(),
      'PATCH /organisation': refused(422, 'validation_failed', {
        fields: { timeZone: 'invalid_value' },
      }),
    });
    await choose('tokyo');
    button('Save')?.click();
    await settle();
    expect(describedBy(zone())).toContain(
      'wilco cannot count days in this time zone. Choose another one.',
    );
  });

  it('keeps the draft on a conflict, shows the newer settings, and the next save sends their version', async () => {
    const { typeName, button, settle, toast, patches, zone } = await render({
      'GET /organisation': [ok(DEPOT), ok({ ...DEPOT, timeZone: 'Europe/Warsaw', version: 6 })],
      'PATCH /organisation': [
        refused(409, 'version_conflict', { version: 6 }),
        ok({ name: 'Depot floor', timeZone: 'Europe/Warsaw', version: 7 }),
      ],
    });
    await typeName('Depot floor');
    button('Save')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith(CONFLICT);
    // The zone nobody here touched follows the newer settings; the name typed stays.
    expect(text(zone())).toContain('Warsaw');
    button('Save')?.click();
    await settle();
    expect(patches().map((call) => call.body)).toEqual([
      { name: 'Depot floor', version: 4 },
      { name: 'Depot floor', version: 6 },
    ]);
  });

  it('turns read-only when the person may no longer change it, and says so', async () => {
    const { button, settle, toast, typeName, el } = await render(
      { ...loaded(), 'PATCH /organisation': refused(403, 'forbidden') },
      { me: [OWNER, ADMIN] },
    );
    await typeName('Depot floor');
    button('Save')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith('You can no longer do this. Your role may have changed.');
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('dl')).not.toBeNull();
  });

  it('shows Admins and Members the name and the zone as a list, with today there', async () => {
    for (const me of [ADMIN, PIOTR]) {
      const { el } = await render(loaded({ ...DEPOT, timeZone: 'Asia/Tokyo' }), { me });
      expect(el.querySelector('form, app-save-bar, .suggest')).toBeNull();
      expect([...el.querySelectorAll('dt, dd')].map(text)).toEqual([
        'Name',
        'Depot crew',
        'Time zone',
        'Tokyo, Asia (GMT+9) Today in the organisation is Wednesday, November 25, 07:00 there now.',
      ]);
      TestBed.resetTestingModule();
    }
  });

  it('asks before leaving with unsaved changes, and not otherwise', async () => {
    const { fixture, typeName, asked } = await render(loaded(), { confirm: false });
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    await typeName('Depot floor');
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
  });

  // Review I3: while its Save is on its way the person may go without the question; a refusal after they left is taken without a throw.
  it('lets the person leave while the Save is on its way, and asks again for a draft typed after the answer', async () => {
    const { fixture, typeName, asked, settle } = await render(
      { ...loaded(), 'PATCH /organisation': ok({ ...DEPOT, name: 'Depot floor', version: 5 }) },
      { confirm: false },
    );
    await typeName('Depot floor');
    const release = holdWrites();
    const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
    expect(await fixture.componentInstance.canLeave()).toBe(true);
    expect(asked).toEqual([]);
    release();
    await saved;
    await settle();
    await typeName('Depot yard');
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
  });

  it('takes a refusal that comes after the person left without a throw (a role taken away: the form goes)', async () => {
    const { fixture, typeName } = await render({
      ...loaded(),
      'PATCH /organisation': refused(403, 'forbidden'),
    });
    await typeName('Depot floor');
    const release = holdWrites();
    const saved = (fixture.componentInstance as unknown as { save(): Promise<void> }).save();
    fixture.destroy();
    release();
    await expect(saved).resolves.toBeUndefined();
  });

  it('discards the draft, and the name takes the focus', async () => {
    const { typeName, button, settle, name, bar } = await render(loaded());
    await typeName('Depot floor');
    button('Discard')?.click();
    await settle();
    expect([name()?.value, bar(), document.activeElement]).toEqual(['Depot crew', null, name()]);
  });

  it('shows the failed state with Try again, which reads the organisation again', async () => {
    const { el, button, settle, name } = await render({
      'GET /organisation': ['offline', ok(DEPOT)],
    });
    expect(text(el.querySelector('[role="alert"]'))).toContain(
      'The organisation’s settings could not be loaded. Check your connection and try again.',
    );
    button('Try again')?.click();
    await settle();
    expect(name()?.value).toBe('Depot crew');
  });
});
