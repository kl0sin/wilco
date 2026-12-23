import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me, ProjectService } from '@wilco/contracts';
import { fakeServer, holdWrites, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { ServiceSection } from './service-section';
import { SettingsStore } from './settings.store';
import { targetsBody, targetsDraft } from './targets-part';
import { BUG, FLEET_SETTINGS, TASK, refused, settingsAs } from './testing';

const id = (n: number) => `019aa0c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const SERVICE: ProjectService = {
  enabled: true,
  publicName: null,
  info: 'Route planning and the driver app.',
  supportHours: 'Mon to Fri, 8:00 to 18:00 CET',
  contact: '',
  link: null,
  targets: {
    firstReplyMinutes: 240,
    solveMinutes: 5 * 480,
    workingHours: { days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
    timeZone: null,
  },
  kinds: [{ id: id(71), label: 'Something is broken', description: '', typeId: BUG.id }],
  companies: [{ id: id(81), name: 'Northwind Logistics', shortName: 'Northwind' }],
  others: [{ id: id(82), name: 'Oakline Freight', shortName: null }],
  watchers: [],
  watching: false,
  mailReady: true,
  dayMinutes: 480,
  pace: { firstReplyMinutes: 180, solveMinutes: 960, onTimeInTen: 9, dayMinutes: 480 },
  solvedWhen: 'ships',
  version: 4,
};
const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(
  service: ProjectService,
  {
    settings = FLEET_SETTINGS as unknown,
    more = {} as Record<string, Reply | readonly Reply[]>,
  } = {},
) {
  const asked: ConfirmRequest[] = [];
  const server = fakeServer({
    'GET /projects/FLT/settings': ok(settings),
    'GET /projects/FLT/service': ok(service),
    'GET /projects/FLT/people': ok([]),
    'GET /organisation': ok({ name: 'Harbor Systems', timeZone: 'Europe/Warsaw', version: 1 }),
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA as Me) } },
      { provide: NOW, useValue: () => new Date('2026-12-17T10:40:00.000Z') },
      {
        provide: ConfirmDialog,
        useValue: {
          confirm: (request: ConfirmRequest) => {
            asked.push(request);
            return Promise.resolve(true);
          },
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(SettingsStore).load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(ServiceSection);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const type = async (label: string, value: string) => {
    const field = [...el.querySelectorAll('app-form-field')].find((each) =>
      each.querySelector('label')?.textContent?.trim().startsWith(label),
    );
    const input = field!.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return {
    el,
    fixture,
    calls: server.calls,
    toast,
    asked,
    type,
    section: fixture.componentInstance,
  };
}

const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();

describe('ServiceSection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('holds every draft in one save bar and saves them in one PATCH', async () => {
    const { el, fixture, calls, type } = await render(SERVICE, {
      more: {
        'PATCH /projects/FLT/service': ok({ ...SERVICE, publicName: 'Fleet app', version: 5 }),
      },
    });
    expect(el.querySelector('app-save-bar [role="region"]')).toBeNull();
    await type('Name customers see', 'Fleet app');
    await type('Support hours', 'Always');
    expect(text(el.querySelector('app-save-bar'))).toContain('Unsaved changes');
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    const patches = calls.filter((call) => call.method === 'PATCH');
    expect(patches.map((call) => call.body)).toEqual([
      { publicName: 'Fleet app', supportHours: 'Always', version: 4 },
    ]);
  });

  it('keeps the draft and says so on a version conflict; leaving with a draft asks', async () => {
    const { fixture, toast, type, section, asked } = await render(SERVICE, {
      more: {
        'PATCH /projects/FLT/service': refused(409, 'version_conflict'),
      },
    });
    await type('Support hours', 'Always');
    (section as unknown as { save(): Promise<void> }).save();
    await fixture.whenStable();
    expect(toast).toHaveBeenCalledWith(
      'Somebody else changed these settings. Your change was not saved; check it and save again.',
    );
    expect(section.dirty()).toBe(true);
    expect(await section.canLeave()).toBe(true);
    expect(asked.at(-1)?.heading).toBe('Leave without saving?');
  });

  // Review I3: while its Save is on its way the person may go without the question; a draft typed after the answer asks again.
  it('lets the person leave while the Save is on its way, and asks again for a draft typed after the answer', async () => {
    const { fixture, type, section, asked } = await render(SERVICE, {
      more: {
        'PATCH /projects/FLT/service': ok({ ...SERVICE, supportHours: 'Always', version: 5 }),
      },
    });
    await type('Support hours', 'Always');
    const release = holdWrites();
    const saved = (section as unknown as { save(): Promise<void> }).save();
    expect(await section.canLeave()).toBe(true);
    expect(asked).toEqual([]);
    release();
    await saved;
    await fixture.whenStable();
    await type('Support hours', 'Weekdays 8 to 16');
    await section.canLeave();
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
  });

  it('shows targets in days back as days, and sends them in the clock’s minutes', () => {
    const draft = targetsDraft(SERVICE.targets, SERVICE.dayMinutes);
    expect([draft.first, draft.firstUnit, draft.solve, draft.solveUnit, draft.count]).toEqual([
      '4',
      'hours',
      '5',
      'days',
      'work',
    ]);
    expect(targetsBody({ ...draft, solve: '2' })).toEqual({
      ok: true,
      targets: { ...SERVICE.targets, solveMinutes: 960 },
    });
    expect(targetsBody({ ...draft, count: 'clock', solve: '2' })).toEqual({
      ok: true,
      targets: { firstReplyMinutes: 240, solveMinutes: 2880, workingHours: null, timeZone: null },
    });
    expect(targetsBody({ ...draft, first: '0' })).toMatchObject({ ok: false });
  });

  it('says a target that runs for years in its own words', async () => {
    const { el, fixture, type } = await render(SERVICE, {
      more: {
        'PATCH /projects/FLT/service': refused(422, 'validation_failed', {
          fields: { 'targets.solveMinutes': 'too_long' },
        }),
      },
    });
    await type('Solved within', '300');
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(text(el.querySelector('app-targets-part'))).toContain(
      'Too long: in these working hours it would run for years. Choose a shorter target.',
    );
  });

  it('turning on offers the three kinds; turning off says what customers lose', async () => {
    const off = { ...SERVICE, enabled: false, kinds: [] };
    const { el, fixture, asked, calls } = await render(off, {
      more: { 'POST /projects/FLT/service/on': ok({ ...SERVICE, version: 5 }) },
    });
    el.querySelector<HTMLButtonElement>('app-switch button')!.click();
    await fixture.whenStable();
    expect(asked[0]?.heading).toBe('Turn on Customer Service for Fleet?');
    expect(asked[0]?.more).toEqual([
      'Something is broken: becomes a Bug.',
      'I have a question: becomes a Task.',
      'I’d like something new: becomes the nearest type.',
    ]);
    expect(calls.find((call) => call.path.endsWith('/on'))?.body).toEqual({
      version: 4,
      defaults: true,
    });
    const section = fixture.componentInstance as unknown as { toggle(on: boolean): Promise<void> };
    await section.toggle(false);
    expect([asked[1]?.heading, asked[1]?.body]).toEqual([
      'Turn off Customer Service for Fleet?',
      'Customers of Northwind Logistics stop seeing Fleet and its requests at once. The issues stay in Fleet, and turning it on again brings them back.',
    ]);
  });

  it('disables the switch and says why while the install cannot send email', async () => {
    const { el } = await render({ ...SERVICE, enabled: false, mailReady: false });
    expect(el.querySelector('app-switch button')?.getAttribute('aria-disabled')).toBe('true');
    expect(text(el.querySelector('.no-mail'))).toBe(
      'This install cannot send email yet. Its administrator sets SMTP_URL and MAIL_FROM.',
    );
  });

  it('says when nobody hears about requests, with the way to fix it, and nothing once somebody does (team review I1)', async () => {
    const admin = await render(SERVICE);
    expect(text(admin.el.querySelector('.nobody'))).toBe(
      'Nobody hears about new or late requests. Switch on Notify me about requests, or add a person of the team.',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const member = await render(SERVICE, { settings: settingsAs('Member') });
    expect(text(member.el.querySelector('.nobody'))).toBe(
      'Nobody hears about new or late requests. Switch on Notify me about requests.',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const heard = await render({
      ...SERVICE,
      watchers: [{ id: id(91), name: 'Piotr', image: null }],
    });
    expect(heard.el.querySelector('.nobody')).toBeNull();
  });

  it('shows a Member the page to read, with only “Notify me about requests” to switch', async () => {
    const { el, fixture, calls } = await render(SERVICE, {
      settings: settingsAs('Member'),
      more: {
        [`PUT /projects/FLT/service/watchers/${ANNA.user.id}`]: ok({ ...SERVICE, watching: true }),
      },
    });
    const switches = [...el.querySelectorAll<HTMLButtonElement>('app-switch button')];
    expect(switches.map((each) => each.getAttribute('aria-disabled'))).toEqual(['true', null]);
    expect(el.querySelector('app-save-bar')).toBeNull();
    expect(el.querySelector('app-kinds-editor .remove, app-kinds-editor .foot')).toBeNull();
    expect(
      [...el.querySelectorAll('input:not([type=radio])')].every(
        (input) => (input as HTMLInputElement).readOnly,
      ),
    ).toBe(true);
    switches[1]!.click();
    await fixture.whenStable();
    expect(calls.at(-1)).toMatchObject({
      method: 'PUT',
      path: `/projects/FLT/service/watchers/${ANNA.user.id}`,
    });
    expect(TASK.level).toBe('standard');
  });

  // Solved-when-shipped design, "The setting".
  const solvedSection = (el: HTMLElement) =>
    el.querySelector('section[aria-labelledby="cs-solved"]');
  const pick = async (
    fixture: { whenStable(): Promise<unknown>; detectChanges(): void },
    el: HTMLElement,
    value: string,
  ) => {
    const radio = solvedSection(el)!.querySelector<HTMLInputElement>(`input[value="${value}"]`)!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  it('offers Tell the customer it is solved after Response targets, one radio group, saved in the same PATCH', async () => {
    const { el, fixture, calls } = await render(SERVICE, {
      more: { 'PATCH /projects/FLT/service': ok({ ...SERVICE, solvedWhen: 'done', version: 5 }) },
    });
    const sections = [...el.querySelectorAll('section')].map((each) =>
      each.getAttribute('aria-labelledby'),
    );
    expect(sections.indexOf('cs-solved')).toBe(sections.indexOf('cs-targets') + 1);
    const section = solvedSection(el)!;
    expect(text(section.querySelector('h2'))).toBe('Tell the customer it is solved');
    expect(text(section.querySelector('.lead'))).toBe(
      'A request is solved for the team when it is Done. The customer hears it when the fix reaches them.',
    );
    const radios = [...section.querySelectorAll<HTMLInputElement>('input[type=radio][appRadio]')];
    expect(radios.map((radio) => [radio.value, radio.checked])).toEqual([
      ['ships', true],
      ['done', false],
    ]);
    expect(new Set(radios.map((radio) => radio.name)).size).toBe(1);
    expect(
      radios.map((radio) => [
        text(radio.closest('label')!.querySelector('b')),
        text(radio.closest('label')!.querySelector('small')),
      ]),
    ).toEqual([
      [
        'When its fix ships',
        'While the request or an issue that blocks it is in a release not shipped yet, the portal says “Fixed, on its way”. The email goes when that release ships. With nothing in a release, at Done.',
      ],
      ['When it is Done', 'The email goes when the request is Done, whatever its fix.'],
    ]);
    expect(text(section)).toContain(
      'Choose “When it is Done” if Fleet does not ship releases in wilco: with “When its fix ships”, a release nobody ships keeps its customers waiting.',
    );
    await pick(fixture, el, 'done');
    expect(text(el.querySelector('app-save-bar'))).toContain('Unsaved changes');
    el.querySelector<HTMLButtonElement>('app-save-bar button')!.click();
    await fixture.whenStable();
    expect(calls.filter((call) => call.method === 'PATCH').map((call) => call.body)).toEqual([
      { version: 4, solvedWhen: 'done' },
    ]);
  });

  it('says the 10 minutes line only while the draft is When it is Done and the stored value is When its fix ships', async () => {
    const line = 'Requests fixed and not out yet hear it is solved in about 10 minutes.';
    const { el, fixture } = await render(SERVICE);
    expect(text(solvedSection(el))).not.toContain(line);
    await pick(fixture, el, 'done');
    expect(text(solvedSection(el))).toContain(line);
    await pick(fixture, el, 'ships');
    expect(text(solvedSection(el))).not.toContain(line);
    TestBed.resetTestingModule();
    const stored = await render({ ...SERVICE, solvedWhen: 'done' });
    expect(text(solvedSection(stored.el))).not.toContain(line);
  });

  it('a Member reads the choice, disabled', async () => {
    const { el } = await render(SERVICE, { settings: settingsAs('Member') });
    const radios = [...solvedSection(el)!.querySelectorAll<HTMLInputElement>('input[type=radio]')];
    expect(radios.map((radio) => [radio.checked, radio.matches(':disabled')])).toEqual([
      [true, true],
      [false, true],
    ]);
  });
});
