import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  codeIssueEnvironmentsSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  type CodeReleases,
} from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { NOW } from '../ui/format/now';
import { ReleasesPage } from './releases-page';
import {
  CODE_NOW,
  CUSTOMER_BY_PASS,
  CUSTOMERS_25,
  DSP_221_WHERE,
  DSP_247_WHERE,
  RELEASES,
  RELEASES_BY_DONE,
  RELEASES_EMPTY,
  RELEASES_OPEN,
  RELEASE_24,
  RELEASE_24_BY_DONE,
  RELEASE_24_SHIPPED,
  RELEASE_24_WRITTEN,
  RELEASE_25,
  RELEASE_25_BY_DONE,
  RELEASE_25_CUSTOMERS,
  RELEASE_26,
  RELEASE_27,
} from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  role = 'Member',
  customerService = false,
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'projects/:key/releases', component: ReleasesPage },
        { path: 'projects/:key/releases/:name', children: [] },
      ]),
      { provide: NOW, useValue: () => CODE_NOW },
      { provide: ToastService, useValue: { show } },
      {
        provide: SessionStore,
        useValue: { refresh: () => Promise.resolve(), person: signal({ id: 'anna' }) },
      },
      {
        provide: ProjectsStore,
        useValue: {
          ensure: () => Promise.resolve(),
          projects: signal([
            { key: 'DSP', name: 'Dispatch', role, archivedAt: null, customerService },
          ]),
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/projects/DSP/releases');
  await harness.fixture.whenStable();
  const el = harness.fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  return { harness, el, text, show, calls: server.calls };
}

describe('ReleasesPage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fixtures parse through the contracts', () => {
    for (const one of [RELEASES, RELEASES_OPEN, RELEASES_EMPTY, RELEASES_BY_DONE])
      expect(codeReleasesSchema.safeParse(one).success).toBe(true);
    for (const one of [
      RELEASE_24,
      RELEASE_24_WRITTEN,
      RELEASE_24_SHIPPED,
      RELEASE_24_BY_DONE,
      RELEASE_25,
      RELEASE_25_BY_DONE,
      RELEASE_25_CUSTOMERS,
      RELEASE_26,
      RELEASE_27,
    ])
      expect(codeReleaseSchema.safeParse(one).success).toBe(true);
    for (const one of [DSP_221_WHERE, DSP_247_WHERE])
      expect(codeIssueEnvironmentsSchema.safeParse(one).success).toBe(true);
  });

  it('by environments: the next release as one card (target, share, Cut 2.5 in the accent), On dev with "in 2.5", Later releases beside them, every release with its state at the end; no count anywhere', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES) });
    const next = el.querySelector('.next')!;
    expect(text(next.querySelector('.name'))).toBe('2.5');
    expect(text(next.querySelector('.target'))).toBe('Target Fri 11 Dec · in 8 days');
    expect(next.querySelector('.share')?.getAttribute('aria-label')).toBe(
      '33% done, 33% in progress',
    );
    const go = next.querySelector('button.go')!;
    expect([text(go), go.className.includes('accent')]).toEqual(['Cut 2.5', true]);
    expect(text(el.querySelector('#releases-on-' + RELEASES.earlier[0]!.environment.id))).toBe(
      'On dev',
    );
    expect(text(el.querySelector('.row .at'))).toContain('in 2.5 ·');
    const later = [...el.querySelectorAll('.side .release')].map((one) => [
      text(one.querySelector('.name')),
      text(one.querySelector('.target')),
      text(one.querySelector('.share')),
    ]);
    expect(later).toEqual([
      ['2.6', 'Target Fri 18 Dec · in 15 days', '0% done'],
      ['2.7', 'No target yet', 'No issues yet'],
    ]);
    expect(text(el.querySelector('.shipped .meta'))).toBe('Shipped·Mon 16:10');
    // No counts: no number other than names, days and percentages.
    expect(text(el).match(/\b\d+ (issues?|done|planned)\b/)).toBeNull();
  });

  it('says "Cut 2.5 once 2.4 has shipped" while 2.4 is open, instead of the button', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES_OPEN) });
    expect(el.querySelector('.next button')).toBeNull();
    expect(text(el.querySelector('.next .wait'))).toBe('Cut 2.5 once 2.4 has shipped');
  });

  it('by environments with nothing on staging: “No Cut yet” where Cut would be, and how the project releases under the panes, with the way to Settings', async () => {
    const { el, text } = await render({
      'GET /projects/DSP/releases': ok({ ...RELEASES, takes: false }),
    });
    expect(el.querySelector('.next button')).toBeNull();
    expect(text(el.querySelector('.next .wait'))).toBe('No Cut yet: nothing in 2.5 is on staging.');
    expect(text(el.querySelector('.note.every'))).toBe(
      'Dispatch releases by environments: cut from staging, shipped when production gets it. Settings › Code and environments',
    );
    expect(el.querySelector('.note.every a')?.getAttribute('href')).toBe(
      '/projects/DSP/settings/code',
    );
  });

  it('by Done: Ship 2.5, no On dev, the line to Settings; the risk word in the last two days, the days said once', async () => {
    const risky = {
      ...RELEASES_BY_DONE,
      next: { ...RELEASES_BY_DONE.next, target: '2026-12-05' },
    };
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(risky) });
    expect(text(el.querySelector('.next button.go'))).toBe('Ship 2.5');
    expect(el.querySelector('[id^="releases-on-"]')).toBeNull();
    expect(text(el.querySelector('.note.every'))).toBe(
      'To see where each issue is, add environments in Settings › Code and environments.',
    );
    expect(text(el.querySelector('.next .target'))).toBe('Target Sat 5 Dec');
    expect(text(el.querySelector('.next .risk'))).toBe('Not started yet, target in 2 days');
  });

  it('nothing to take and nothing planned: no button, "Nothing planned after the next release."', async () => {
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(RELEASES_EMPTY) });
    expect(el.querySelector('.next button')).toBeNull();
    expect(text(el.querySelector('.side .none'))).toBe('Nothing planned after the next release.');
    expect(text(el.querySelector('.next .share'))).toBe('No issues yet');
  });

  it('a new project by Done stands its next release on the stage; Plan a later release opens the form in the built page with focus in its name', async () => {
    const fresh = {
      ...RELEASES_EMPTY,
      mode: 'done',
      cutFrom: null,
      shipsTo: null,
      open: null,
      earlier: [],
      releases: [],
    } satisfies CodeReleases;
    const { el, text, harness } = await render({ 'GET /projects/DSP/releases': ok(fresh) });
    const stage = el.querySelector('app-empty-state');
    expect([
      stage?.hasAttribute('data-fill'),
      stage?.querySelectorAll('circle.pulse').length,
      stage?.querySelectorAll('app-face').length,
      text(stage?.querySelector('.next-tag')),
      text(stage?.querySelector('h2')),
      text(stage?.querySelector('.wl-lead')),
      stage?.querySelector('a.wl-btn--ink')?.getAttribute('href'),
      [...(stage?.querySelectorAll('.next-ways > *') ?? [])].map((node) => text(node)),
      el.querySelector('.panes'),
    ]).toEqual([
      true,
      6,
      0,
      '2.5',
      '2.5 is next',
      'Issues join 2.5 when they are Done. Ship it when it is ready.',
      '/projects/DSP/releases/2.5',
      ['Set a target day', '·', 'Plan a later release'],
      null,
    ]);
    stage?.querySelector<HTMLButtonElement>('.next-ways button')?.click();
    await harness.fixture.whenStable();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(el.querySelector('form.plan input[name="name"]')),
    );
    expect(el.querySelector('app-empty-state')).toBeNull();
  });

  it('with Customer Service on, the new project’s lead and Ship’s take-out note say how a customer’s request joins (solved-when-shipped design)', async () => {
    const fresh = {
      ...RELEASES_EMPTY,
      mode: 'done',
      cutFrom: null,
      shipsTo: null,
      open: null,
      earlier: [],
      releases: [],
    } satisfies CodeReleases;
    const lead = async (customerService: boolean) => {
      const { el, text, harness } = await render(
        { 'GET /projects/DSP/releases': ok(fresh) },
        'Member',
        customerService,
      );
      const words = text(el.querySelector('app-empty-state .wl-lead'));
      harness.fixture.destroy();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      return words;
    };
    expect(await lead(true)).toBe(
      'Issues join 2.5 when they are Done. A customer’s request joins when code names it or someone plans it. Ship it when it is ready.',
    );
    expect(await lead(false)).toBe('Issues join 2.5 when they are Done. Ship it when it is ready.');

    const outNote = async (customerService: boolean) => {
      const { el, harness } = await render(
        {
          'GET /projects/DSP/releases': ok(RELEASES_BY_DONE),
          'GET /projects/DSP/releases/2.5': ok(RELEASE_25_BY_DONE),
        },
        'Member',
        customerService,
      );
      el.querySelector<HTMLButtonElement>('.next button.go')!.click();
      await harness.fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      const radio = document.querySelector<HTMLInputElement>(
        '[role="dialog"] input[type="radio"][value="out"]',
      )!;
      const words = radio.closest('label')!.querySelector('small')!.textContent!.trim();
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')][0]!.click();
      await harness.fixture.whenStable();
      harness.fixture.destroy();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      return words;
    };
    expect(await outNote(true)).toBe(
      'They join a release again when they are Done (a customer’s request when code names it), or when someone plans them.',
    );
    expect(await outNote(false)).toBe(
      'They join a release again when they are Done, or when someone plans them.',
    );
  });

  it('a Viewer of a new project reads the stage with the way to the release, and no planning', async () => {
    const fresh = {
      ...RELEASES_EMPTY,
      mode: 'done',
      earlier: [],
      releases: [],
    } satisfies CodeReleases;
    const { el, text } = await render({ 'GET /projects/DSP/releases': ok(fresh) }, 'Viewer');
    expect([
      text(el.querySelector('app-empty-state a')),
      el.querySelector('app-empty-state .next-ways'),
    ]).toEqual(['Open 2.5', null]);
  });

  it('a Viewer reads: no Ship, no Plan a later release', async () => {
    const { el } = await render({ 'GET /projects/DSP/releases': ok(RELEASES) }, 'Viewer');
    expect(el.querySelectorAll('.next button, .side button').length).toBe(0);
  });

  it('plans a later release in place: the name by the rule, an optional target, "Planned 2.8." with no Undo', async () => {
    const { el, show, calls, harness } = await render({
      'GET /projects/DSP/releases': ok(RELEASES),
      'POST /projects/DSP/releases': { status: 201, body: { ...RELEASE_27, name: '2.8' } },
    });
    [...el.querySelectorAll<HTMLButtonElement>('.side .head button')][0]!.click();
    await harness.fixture.whenStable();
    const name = el.querySelector<HTMLInputElement>('form input[name="name"]')!;
    expect(name.value).toBe('2.8');
    el.querySelector<HTMLInputElement>('form input[name="target"]')!.value = '2026-12-30';
    el.querySelector<HTMLButtonElement>('form button[type="submit"]')!.click();
    await harness.fixture.whenStable();
    expect(calls.find((call) => call.method === 'POST')?.body).toEqual({
      name: '2.8',
      target: '2026-12-30',
    });
    expect(show).toHaveBeenCalledWith('Planned 2.8.', 'done');
    expect(el.querySelector('form')).toBeNull();
  });

  // Solved-when-shipped design, "The release page and the Ship dialog": who this ship tells.
  describe('the Ship dialog’s customers', () => {
    const words = (node: Element | null | undefined) =>
      node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const open = async (
      release: object,
      list: CodeReleases = RELEASES_BY_DONE,
      choice: 'move' | 'out' = 'move',
    ) => {
      const { el, harness } = await render({
        'GET /projects/DSP/releases': ok(list),
        'GET /projects/DSP/releases/2.5': ok(release),
      });
      el.querySelector<HTMLButtonElement>('.next button.go')!.click();
      await harness.fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      const dialog = document.querySelector('[role="dialog"]')!;
      if (choice === 'out') {
        dialog.querySelector<HTMLInputElement>('input[value="out"]')!.click();
        await harness.fixture.whenStable();
      }
      const part = dialog.querySelector('.customers');
      const said = {
        title: words(dialog.querySelector('h2')),
        after: !!(
          dialog.querySelector('fieldset') &&
          part &&
          dialog.querySelector('fieldset')!.compareDocumentPosition(part) &
            Node.DOCUMENT_POSITION_FOLLOWING
        ),
        part: part !== null,
        list: part?.querySelector('ul') != null,
        actionLook: [...dialog.querySelectorAll('button')].at(-1)!.getAttribute('appbutton'),
        actionWords: words([...dialog.querySelectorAll('button')].at(-1)),
        heading: words(part?.querySelector('h3')),
        rows: [...(part?.querySelectorAll('li') ?? [])].map(words),
        lines: [...(part?.querySelectorAll('p') ?? [])].map(words),
        focused: document.activeElement?.textContent?.trim(),
      };
      [...dialog.querySelectorAll<HTMLButtonElement>('button')][0]!.click();
      await harness.fixture.whenStable();
      harness.fixture.destroy();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      return said;
    };

    it('says who hears, the later-release line and the hidden line, and nothing when nobody hears; Cancel keeps first focus', async () => {
      const ship = await open(RELEASE_25_CUSTOMERS);
      expect(ship.title).toBe('Ship 2.5?');
      expect(ship.heading).toBe('They hear their request is solved');
      // After the unfinished part.
      expect(ship.after).toBe(true);
      expect(ship.rows).toEqual([
        'Northwind DSP-260 Lena P. Request 14, Route export leaves out the last stop',
        'Saltmarsh DSP-261 No one at Saltmarsh gets the email Request 12, Driver app logs out every hour',
      ]);
      expect(ship.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix is also in a later release hear it when that one ships.',
        'Customers of requests you cannot see hear it too.',
      ]);
      expect(ship.focused).toBe('Cancel');
      expect(ship.actionLook).toBe('ink');
      expect(ship.actionWords).toBe('Ship 2.5');

      // One waits for a blocker open again since its Done, not for a later release (owner, 2026-12-22).
      const again = await open({
        ...RELEASE_25_CUSTOMERS,
        customers: CUSTOMERS_25.map((one) =>
          one.hears === 'later' ? { ...one, reopened: 'DSP-243' } : one,
        ),
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      });
      expect(again.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix has an issue open again hear it once that issue is done again and ships.',
      ]);

      // One waits for work the reader cannot read (a later release or a blocker open again): never "a later release".
      const elsewhere = await open({
        ...RELEASE_25_CUSTOMERS,
        customers: CUSTOMERS_25.map((one) =>
          one.hears === 'later' ? { ...one, later: null, reopened: null } : one,
        ),
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      });
      expect(elsewhere.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix also waits for work in another project hear it when that work ships.',
      ]);
      // Another project's environment is no later release (CS D2 review, minor 4).
      const environment = await open({
        ...RELEASE_25_CUSTOMERS,
        customers: CUSTOMERS_25.map((one) =>
          one.hears === 'later'
            ? { ...one, later: 'Yard check dev', laterEnvironment: true, reopened: null }
            : one,
        ),
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      });
      expect(environment.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix also waits for work in another project hear it when that work ships.',
      ]);

      // Nobody hears at this ship: no part at all, later-release line included.
      const nobody = await open({
        ...RELEASE_25_CUSTOMERS,
        customers: CUSTOMERS_25.filter((one) => !['ship', 'nobody'].includes(one.hears)),
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      });
      expect(nobody.part).toBe(false);
      expect(nobody.focused).toBe('Cancel');

      // Only hidden ones: the hidden line alone under its heading, no empty rows (Review Focus 5).
      const hidden = await open({ ...RELEASE_25_CUSTOMERS, customers: [], customersHidden: true });
      expect(hidden.heading).toBe('They hear their request is solved');
      expect(hidden.rows).toEqual([]);
      expect(hidden.list).toBe(false);
      expect(hidden.lines).toEqual(['Customers of requests you cannot see hear it too.']);

      // Cut (by environments) does not change.
      const cut = await open(
        { ...RELEASE_25, customers: CUSTOMERS_25, customersHidden: true },
        RELEASES,
      );
      expect(cut.title).toBe('Cut 2.5?');
      expect(cut.part).toBe(false);
    });

    it('follows Where they go: Take out lists the requests it ends the hold of, some told about 10 minutes later, and the hidden line only when a hidden one hears', async () => {
      // A hidden request hears only once the unfinished issues are taken out (B2).
      const release = {
        ...RELEASE_25_CUSTOMERS,
        customers: [...CUSTOMERS_25, CUSTOMER_BY_PASS],
        hiddenHear: { move: false, out: true },
      };
      const told = [
        'Northwind DSP-260 Lena P. Request 14, Route export leaves out the last stop',
        'Saltmarsh DSP-261 No one at Saltmarsh gets the email Request 12, Driver app logs out every hour',
      ];
      const moved = await open(release);
      expect(moved.rows).toEqual(told);
      expect(moved.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix is also in a later release hear it when that one ships.',
      ]);
      // DSP-263 is in 2.5 and Done, its blocker In progress: taken out, the ship tells it; DSP-265's blocker is all of it in 2.5, so the pass tells it.
      const out = await open(release, RELEASES_BY_DONE, 'out');
      expect(out.rows).toEqual([
        ...told,
        'Northwind DSP-263 Lena P. Request 16, Stop times show in the wrong zone',
        'Northwind DSP-265 Lena P. Request 18, Proof photo uploads twice About 10 minutes after the ship',
      ]);
      expect(out.lines).toEqual([
        'One email each, with a link to their request.',
        'Customers whose fix is also in a later release hear it when that one ships.',
        'Customers of requests you cannot see hear it too.',
      ]);

      // Nobody hears unless they are taken out: the part comes with the choice.
      const only = {
        ...release,
        customers: [CUSTOMERS_25[3]!],
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      };
      expect((await open(only)).part).toBe(false);
      expect((await open(only, RELEASES_BY_DONE, 'out')).rows).toEqual([
        'Northwind DSP-263 Lena P. Request 16, Stop times show in the wrong zone',
      ]);
    });

    it('a customer with nobody to mail is listed with nobody named', async () => {
      const ship = await open({
        ...RELEASE_25_CUSTOMERS,
        customers: [CUSTOMERS_25[1]!],
        customersHidden: false,
        hiddenHear: { move: false, out: false },
      });
      expect(ship.rows).toEqual([
        'Saltmarsh DSP-261 No one at Saltmarsh gets the email Request 12, Driver app logs out every hour',
      ]);
      // No email goes, so no line about one.
      expect(ship.lines).toEqual([]);
    });
  });

  it('Cut 2.5 opens the dialog with the planned issues not on staging, "Move to 2.6" chosen; Cut sends the real name', async () => {
    const { el, calls, harness, show } = await render({
      // Cut, nothing more waits: the button goes.
      'GET /projects/DSP/releases': [ok(RELEASES), ok(RELEASES), ok({ ...RELEASES, takes: false })],
      'GET /projects/DSP/releases/2.5': ok(RELEASE_25),
      'POST /projects/DSP/releases/2.5/ship': ok({
        ...RELEASE_25,
        state: 'open',
        toBranch: 'release/staging',
      }),
    });
    const go = el.querySelector<HTMLButtonElement>('.next button.go')!;
    go.focus();
    go.click();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    const dialog = document.querySelector('[role="dialog"]')!;
    // The dialog's action shows busy; the page's button stays as it was, so Enter after Escape opens it again.
    expect(go.getAttribute('aria-busy')).toBeNull();
    const words = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    expect(words(dialog.querySelector('h2'))).toBe('Cut 2.5?');
    expect(words(dialog.querySelector('p'))).toBe(
      '2.5 takes what is on staging now and ships when it reaches production. These planned issues are not on staging:',
    );
    expect([...dialog.querySelectorAll('li app-issue-key')].map(words)).toEqual([
      'DSP-240',
      'DSP-241',
      'DSP-249',
    ]);
    const radios = [...dialog.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((one) => [one.value, one.checked])).toEqual([
      ['move', true],
      ['out', false],
    ]);
    expect(words(radios[0]!.closest('label')!.querySelector('small'))).toBe(
      'The next release after 2.5, target Fri 18 Dec.',
    );
    expect(document.activeElement?.textContent?.trim()).toBe('Cancel');
    radios[1]!.click();
    [...dialog.querySelectorAll<HTMLButtonElement>('button')].at(-1)!.click();
    await harness.fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      path: '/projects/DSP/releases/2.5/ship',
      body: { unfinished: 'out' },
    });
    expect(show).toHaveBeenCalledWith('Cut 2.5. It ships when it reaches production.', 'done');
    // The button that opened the dialog is gone: focus goes to the page's heading, not the body.
    await harness.fixture.whenStable();
    expect(el.querySelector('.next button.go')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('h1'));
  });
});
