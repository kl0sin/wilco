import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type {
  CodeIssueEnvironments,
  Issue,
  IssueRequest,
  PersonRef,
  SprintList,
} from '@wilco/contracts';
import { provideRouter } from '@angular/router';
import {
  CODE_NOW,
  DSP_216_WHERE,
  DSP_221_WHERE,
  DSP_224_WHERE,
  DSP_247_WHERE,
} from '../code/testing';
import { declared } from '../ui/atoms/testing';
import { NOW } from '../ui/format/now';
import { DetailsRail } from './details-rail';
import { By } from '@angular/platform-browser';
import type { Me } from '@wilco/contracts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA as ANNA_ME, PIOTR as PIOTR_ME } from '../session/testing';
import { ADD_BOARD_OPTIONS, ADD_ORGANISATION_OPTIONS } from './add-options';
import { CustomFieldProperty } from './custom-field-property';
import {
  CUSTOMER,
  DUE,
  ESTIMATE,
  FLEET,
  FLEET_FIELDS,
  NEEDS_DESIGN,
  PLATFORMS,
  RELEASE_NOTE,
  REVIEWER,
  HANDOVER,
  OFFLINE,
  SEVERITY,
  SPRINTS,
  fleetIssue,
  status,
  type,
} from './testing';

const ANNA_REF = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const LONG = {
  id: '019aa0c0-0000-7000-8000-000000000005',
  name: 'Jan S. – test account for the maintenance crew',
  image: null,
};
const issue = fleetIssue({
  assignee: PIOTR,
  priority: 'high',
  size: 'M',
  labels: ['auth', 'tablet'],
});

/** The text a screen reader takes from a node: aria-hidden parts left out. */
const spoken = (node: Node | null | undefined): string => {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  const element = node as Element;
  if (element.getAttribute?.('aria-hidden') === 'true') return '';
  return [...node.childNodes].map(spoken).join('');
};
/** What a button is called: aria-label, else the referenced elements' text, else its own. */
const nameOf = (button: Element) =>
  (
    button.getAttribute('aria-label') ??
    (button.getAttribute('aria-labelledby')
      ? (button.getAttribute('aria-labelledby') ?? '')
          .split(' ')
          .map((id) => [...(document.getElementById(id)?.childNodes ?? [])].map(spoken).join(''))
          .join(' ')
      : spoken(button))
  )
    .replace(/\s+/g, ' ')
    .trim();
/** What a sighted person reads: the text outside visually hidden parts. */
const seen = (node: Node | null | undefined): string => {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if ((node as Element).classList?.contains('tw:sr-only')) return '';
  // Words with their keys in runs of their own read as one text.
  if ((node as Element).tagName === 'APP-WHOLE-KEYS') return node.textContent ?? '';
  return [...node.childNodes].map(seen).join(' ');
};
const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const listbox = () => document.querySelector<HTMLElement>('[role="listbox"]');
const options = () => [...(listbox()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];

async function render(
  shown: Issue = issue,
  {
    canUpdate = true,
    people = [ANNA_REF, PIOTR] as readonly PersonRef[],
    sprints = null as SprintList | null,
    project = FLEET,
    narrow = false,
    me = null as Me | null,
  } = {},
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      ...(me ? [{ provide: SessionClient, useValue: { me: () => Promise.resolve(me) } }] : []),
    ],
  });
  if (me) await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(DetailsRail);
  fixture.componentRef.setInput('issue', shown);
  fixture.componentRef.setInput('project', project);
  fixture.componentRef.setInput('epics', [OFFLINE, HANDOVER]);
  fixture.componentRef.setInput('people', people);
  fixture.componentRef.setInput('canUpdate', canUpdate);
  fixture.componentRef.setInput('sprints', sprints);
  fixture.componentRef.setInput('narrow', narrow);
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  const planned = vi.fn();
  fixture.componentInstance.planned.subscribe(planned);
  const parented = vi.fn();
  fixture.componentInstance.parented.subscribe(parented);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...el.querySelectorAll('dt')].map((dt) => [tidy(seen(dt)), tidy(seen(dt.nextElementSibling))]);
  const control = (term: string) =>
    [...el.querySelectorAll('dt')]
      .find((dt) => dt.textContent?.trim() === term)
      ?.nextElementSibling?.querySelector('button') as HTMLButtonElement;
  const open = async (term: string) => {
    control(term).click();
    await fixture.whenStable();
  };
  return { fixture, el, changed, planned, parented, rows, control, open };
}

describe('DetailsRail', () => {
  afterEach(() => {
    document.querySelector('.cdk-overlay-container')?.replaceChildren();
    vi.unstubAllGlobals();
  });

  it('says where the issue’s code is after Sprint, and the release that holds it; without environments the release alone', async () => {
    const at = async (where: typeof DSP_221_WHERE | null) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: NOW, useValue: () => CODE_NOW },
          { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        ],
      });
      const fixture = TestBed.createComponent(DetailsRail);
      fixture.componentRef.setInput('issue', issue);
      fixture.componentRef.setInput('project', FLEET);
      fixture.componentRef.setInput('people', [ANNA_REF, PIOTR]);
      fixture.componentRef.setInput('environments', where);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const rows = [...el.querySelectorAll('dt')].map((dt) => [
        tidy(seen(dt)),
        tidy(seen(dt.nextElementSibling)),
      ]);
      return { el, rows: rows.slice(6, 9) };
    };
    const on = await at(DSP_221_WHERE);
    expect(on.rows).toEqual([
      ['Sprint', 'Backlog'],
      ['Environment', 'staging · since yesterday'],
      ['Release', '2.4 · open'],
    ]);
    // One button, the word dotted, the hover card behind it; the release links to its page.
    expect(tidy(on.el.querySelector('app-where-card button')?.textContent ?? '')).toBe(
      'staging · since yesterday',
    );
    expect(on.el.querySelector('dd a')?.getAttribute('href')).toBe('/projects/FLT/releases/2.4');
    expect((await at(DSP_224_WHERE)).rows.slice(1)).toEqual([
      ['Environment', 'None yet'],
      ['Release', 'None'],
    ]);
    expect((await at(DSP_216_WHERE)).rows[2]).toEqual(['Release', '2.3.1 · shipped']);
    expect((await at(null)).rows[1]?.[0]).toBe('Parent');
    // Every delivery issue has a Release row (release planning design, "The issue").
    expect((await at({ ...DSP_224_WHERE, environments: [] })).rows[1]).toEqual(['Release', 'None']);
    expect((await at({ ...DSP_216_WHERE, environments: [] })).rows).toEqual([
      ['Sprint', 'Backlog'],
      ['Release', '2.3.1 · shipped'],
      ['Parent', expect.any(String)],
    ]);
  });

  it('draws a request’s customer as a customer with the company’s short name, the request’s state and kind, and who sees it (details-request option A)', async () => {
    const lena = { id: '019aa0c0-0000-7000-8000-000000000911', name: 'Lena P.', image: null };
    const marek = { id: '019aa0c0-0000-7000-8000-000000000912', name: 'Marek D.', image: null };
    const request = {
      number: 14,
      kind: 'Something is broken',
      state: 'with_team' as const,
      requester: lena,
      company: {
        id: '019aa0c0-0000-7000-8000-000000000990',
        name: 'Northwind Logistics',
        mark: 'Northwind',
      },
      title: 'Gate 3 scanner offline',
      message: 'Gate 3 scanner offline.',
      emailed: [lena],
      seenBy: [lena, marek],
      files: [],
      sentAt: '2026-12-17T09:20:00.000Z',
      follows: null,
      followedBy: [],
      clock: null,
      waitingSince: '2026-12-17T09:20:00.000Z',
      waitingBy: 'Lena P.',
      firstReplyDueAt: null,
      firstRepliedAt: null,
      firstReplyMinutes: null,
      firstReplyTargetMinutes: null,
      solveDueAt: null,
      solveMinutes: null,
      solveTargetMinutes: null,
      dayMinutes: 480,
      live: true,
      done: false,
      toldAt: null,
      toldWith: null,
      toldTo: [],
      solvedWhen: 'ships' as const,
      fix: [],
      writeUntil: null,
      after: null,
    };
    const requestIssue = (shown: IssueRequest) =>
      fleetIssue({
        id: '019aa0c0-0000-7000-8000-000000000555',
        key: 'FLT-14',
        reporter: lena,
        request: shown,
        customer: { company: 'Northwind', state: shown.state, clock: null },
      });
    const { el, rows, fixture } = await render(requestIssue(request));
    const viewed = vi.fn();
    fixture.componentInstance.viewedAs.subscribe(viewed);
    // Right under Reporter, in a group of their own before Type and the project's fields (design review I2). No "Requested by": the reporter is the customer who asked.
    const terms = rows().map(([term]) => term);
    expect(terms.slice(terms.indexOf('Reporter'), terms.indexOf('Reporter') + 4)).toEqual([
      'Reporter',
      'Request',
      'Visible to',
      'Type',
    ]);
    expect(rows()).toEqual(
      expect.arrayContaining([
        // The dashed face's initial, the name, then the company's short name.
        ['Reporter', 'L Lena P. · Northwind'],
        // The state in the team's words, the kind under it; the number is the key line's.
        ['Request', 'Waiting for the team Something is broken'],
        ['Visible to', 'Everyone at Northwind'],
      ]),
    );
    expect(
      [...el.querySelectorAll('dl > div.group')].map((row) => row.querySelector('dt')?.textContent),
    ).toContain('Request');
    // The customer's face, never a colleague's, in Reporter.
    expect(el.querySelectorAll('dd app-customer-face')).toHaveLength(1);
    const link = [...el.querySelectorAll('a')].find((a) =>
      a.textContent?.includes('View as customer'),
    )!;
    expect(link.getAttribute('target')).toBe('_blank');
    link.addEventListener('click', (event) => event.preventDefault());
    link.click();
    expect(viewed).toHaveBeenCalledTimes(1);
    // Without a kind the state stands alone; once it is not live only the team sees it.
    const off = await render(
      requestIssue({ ...request, kind: null, state: 'solved', live: false, seenBy: [] }),
    );
    expect(off.rows()).toEqual(
      expect.arrayContaining([
        ['Request', 'Solved'],
        ['Visible to', 'Only the team'],
      ]),
    );
  });

  it('lists the rows in the mockup’s order with their values', async () => {
    const { el, rows } = await render();
    expect(rows()).toEqual([
      ['Status', 'To do'],
      ['Assignee', 'Piotr'],
      ['Reporter', 'Anna K.'],
      ['Type', 'Bug'],
      ['Priority', 'High'],
      ['Size', 'M'],
      ['Sprint', 'Backlog'],
      // A standard issue of a project with an epic-level type (epics design, "The web: the Parent row").
      ['Parent', 'None'],
      ['Labels', 'auth tablet'],
      ['Created', 'Tue 10 Nov'],
    ]);
    // Two hairlines group who, what and when.
    expect(
      [...el.querySelectorAll('dl > div.group')].map((row) => row.querySelector('dt')?.textContent),
    ).toEqual(['Type', 'Created']);
    // On a sheet 640 to 960 wide the plan and the dates open the right column, from Sprint.
    expect(
      [...el.querySelectorAll('dl > div.column-start')].map(
        (row) => row.querySelector('dt')?.textContent,
      ),
    ).toEqual(['Sprint']);
  });

  it('names each control after its field and value', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('aside button')].map(nameOf)).toEqual([
      'Assignee: Piotr',
      'Type: Bug',
      'Priority: High',
      'Size: Medium',
      'Parent: None',
      'Edit labels',
    ]);
  });

  // Integration 4: the trigger draws the size's chip alone, so where its letters are not in the words the name holds them too (the label in the name, WCAG 2.5.3; axe's label-content-name-mismatch on a seeded XL epic). The others keep "Size: Medium" as before.
  it('names the Size trigger with the chip’s letters where the words lack them', async () => {
    const names: string[] = [];
    for (const size of ['XS', 'S', 'M', 'L', 'XL'] as const) {
      const { el } = await render({ ...issue, size });
      names.push(nameOf([...el.querySelectorAll('aside button')][3]!));
    }
    expect(names).toEqual([
      'Size: XS, Extra small',
      'Size: Small',
      'Size: Medium',
      'Size: Large',
      'Size: XL, Extra large',
    ]);
  });

  it('emits changed only for a different value', async () => {
    const { open, changed, fixture } = await render();
    await open('Priority');
    options()[1]?.click(); // High, the value it has
    await fixture.whenStable();
    const stillOpen = listbox() !== null;
    if (!stillOpen) await open('Priority');
    options()[3]?.click();
    await fixture.whenStable();
    expect([stillOpen, changed.mock.calls]).toEqual([expect.any(Boolean), [[{ priority: 'low' }]]]);
  });

  it('offers the people with search, Unassigned first, the chosen one selected', async () => {
    const { open, fixture } = await render();
    await open('Assignee');
    const search = document.querySelector<HTMLInputElement>('.cdk-overlay-container input');
    const offered = options().map((option) => [
      tidy(spoken(option)),
      option.getAttribute('aria-selected'),
    ]);
    if (search) {
      search.value = 'xyz';
      search.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await fixture.whenStable();
    expect([
      search?.getAttribute('aria-label') ?? search?.labels?.[0]?.textContent?.trim(),
      offered,
      tidy(document.querySelector('.cdk-overlay-container')?.textContent ?? ''),
    ]).toEqual([
      'Find a person',
      [
        ['Unassigned', 'false'],
        ['Anna K.', 'false'],
        ['Piotr', 'true'],
      ],
      expect.stringContaining('Nobody matches “xyz”. Check the spelling.'),
    ]);
  });

  it('offers you right after Unassigned, marked “(you)” in the list only, as the command menu’s Assign does (flow scan 2026-12-18)', async () => {
    const { open, control } = await render(fleetIssue({ assignee: PIOTR }), {
      people: [ANNA_REF, LONG, PIOTR],
      me: PIOTR_ME,
    });
    await open('Assignee');
    expect(options().map((option) => tidy(spoken(option)))).toEqual([
      'Unassigned',
      'Piotr (you)',
      'Anna K.',
      LONG.name,
    ]);
    // The trigger names the assignee as every other person is named, said and drawn (review m5).
    expect(tidy(spoken(control('Assignee')))).not.toContain('(you)');
    expect(tidy(control('Assignee')?.querySelector('.drawn')?.textContent ?? '')).toBe('Piotr');
  });

  it('shows a person no longer offered as the assignee, and offers Unassigned alone without people', async () => {
    const { open, control } = await render(issue, { people: [] });
    const name = nameOf(control('Assignee'));
    await open('Assignee');
    expect([name, options().map((option) => tidy(spoken(option)))]).toEqual([
      'Assignee: Piotr',
      ['Unassigned'],
    ]);
  });

  it('shows plain values without controls for a person who may not update', async () => {
    const { el, rows } = await render(issue, { canUpdate: false });
    expect([el.querySelectorAll('button').length, rows()]).toEqual([
      0,
      [
        ['Status', 'To do'],
        ['Assignee', 'Piotr'],
        ['Reporter', 'Anna K.'],
        ['Type', 'Bug'],
        ['Priority', 'High'],
        ['Size', 'M'],
        ['Sprint', 'Backlog'],
        ['Parent', 'None'],
        ['Labels', 'auth tablet'],
        ['Created', 'Tue 10 Nov'],
      ],
    ]);
  });

  it('says Unassigned, None and no labels as words, not blanks', async () => {
    const { rows } = await render(fleetIssue());
    expect(rows().filter(([term]) => ['Assignee', 'Size', 'Labels'].includes(term ?? ''))).toEqual([
      ['Assignee', 'Unassigned'],
      ['Size', 'None'],
      ['Labels', 'None'],
    ]);
  });

  it('ellipsizes a long value and keeps it whole in the name', async () => {
    const label = 'periodic tachograph inspection and tractor licence';
    const { el, control } = await render(fleetIssue({ assignee: LONG, labels: [label] }), {
      people: [LONG],
    });
    const name = control('Assignee').querySelector('app-person-label .name') as HTMLElement;
    const chip = el.querySelector('app-chip') as HTMLElement;
    expect([
      nameOf(control('Assignee')),
      getComputedStyle(name).textOverflow,
      chip.textContent?.trim(),
      chip.getAttribute('title'),
    ]).toEqual([`Assignee: ${LONG.name}`, 'ellipsis', label, label]);
  });

  // Its host says when (issue preview plan, task 1b.4): the page under a 640 px window, never a preview.
  it('folds into a closed Details disclosure that summarises the values when narrow', async () => {
    const { el, fixture } = await render(issue, { narrow: true });
    const toggle = el.querySelector<HTMLButtonElement>('aside button[aria-expanded]');
    const summary = el.querySelector('.summary');
    const closed = [
      el.querySelector('aside')?.getAttribute('aria-label'),
      toggle?.textContent?.trim(),
      toggle?.getAttribute('aria-expanded'),
      summary?.getAttribute('aria-hidden'),
      tidy(seen(summary)),
      el.querySelector('dl')?.closest('[hidden]') !== null,
    ];
    toggle?.click();
    await fixture.whenStable();
    expect([
      ...closed,
      el.querySelector('dl')?.closest('[hidden]'),
      el.querySelector('.summary'),
    ]).toEqual(['Details', 'Details', 'false', 'true', 'To do Piotr Bug High M', true, null, null]);
  });

  // Integration 4, the rebase's conflict in the summary: an epic's Type keeps its colour in the narrow window's summary too.
  it('draws an epic’s Type in its colour in the narrow summary', async () => {
    const { el } = await render(
      fleetIssue({ type: type('Epic'), epicColor: 'violet', size: null }),
      { narrow: true },
    );
    expect(
      el
        .querySelector<SVGElement>('.summary app-type-label svg')
        ?.style.getPropertyValue('--type-icon-tone'),
    ).toBe('var(--epic-violet-ink)');
  });

  it('stays open on a narrow window unless its host says narrow, as in a preview', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(width < 640px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { el } = await render();
    expect([
      el.querySelector('app-disclosure'),
      el.querySelector('aside')?.getAttribute('aria-labelledby'),
      el.querySelector('aside h2')?.id,
    ]).toEqual([null, 'details-heading', 'details-heading']);
  });

  describe('custom fields', () => {
    const withFields = (fields = FLEET_FIELDS) => ({ ...FLEET, fields: [...fields, SEVERITY] });
    const valued = fleetIssue({
      customValues: {
        [CUSTOMER.id]: CUSTOMER.options[0]!.id,
        [DUE.id]: '2026-12-12',
        [ESTIMATE.id]: 6,
        [NEEDS_DESIGN.id]: true,
        [PLATFORMS.id]: [PLATFORMS.options[0]!.id, PLATFORMS.options[1]!.id],
        [REVIEWER.id]: PIOTR.id,
        [RELEASE_NOTE.id]: 'Sign-in now survives the background',
      },
    });

    it('shows the project’s fields for the issue’s type after Labels, before Created, in their own group', async () => {
      const { fixture, el, rows } = await render(valued);
      fixture.componentRef.setInput('project', withFields());
      await fixture.whenStable();
      expect(rows().slice(9)).toEqual([
        ['Customer', 'Northwind'],
        ['Due', '12 Dec 2026'],
        ['Estimate hours', '6'],
        ['Needs design', 'Yes'],
        ['Platforms', 'iOS Android'],
        ['Reviewer', 'Piotr'],
        ['Release note', 'Sign-in now survives the background'],
        // Severity is shown for Bug alone: this issue is a Bug.
        ['Severity', 'None'],
        ['Created', 'Tue 10 Nov'],
      ]);
      const terms = [...el.querySelectorAll('dl > div')];
      expect(terms[9]?.classList.contains('group')).toBe(true);
      // The long names keep to one line in a column 112 wide with the fields (the mockups report's ruling C1-I18).
      expect(el.querySelector('.rail')?.classList.contains('with-fields')).toBe(true);
      expect(terms[9]?.querySelector('dt')?.getAttribute('title')).toBe('Customer');
    });

    it('leaves out a field shown for other types only, and shows it after a change to its type', async () => {
      const task = fleetIssue({ type: FLEET.types[0]! });
      const { fixture, rows } = await render(task);
      fixture.componentRef.setInput('project', withFields([]));
      await fixture.whenStable();
      expect(rows().map(([term]) => term)).not.toContain('Severity');
      fixture.componentRef.setInput('issue', { ...task, type: FLEET.types[1]! });
      await fixture.whenStable();
      expect(rows().map(([term]) => term)).toContain('Severity');
    });

    it('tells an Owner or Admin, and only them, where an empty list field’s options are added', async () => {
      const said = async (me: Me) => {
        const { fixture } = await render(valued, { project: withFields(), me });
        return fixture.debugElement
          .queryAll(By.directive(CustomFieldProperty))
          .map((part) => (part.componentInstance as CustomFieldProperty).emptyOptions());
      };
      // Owners and Admins define the organisation's fields (decision 18).
      const owner: Me = {
        ...ANNA_ME,
        rules: [...ANNA_ME.rules, { action: 'defineFields', subject: 'Organisation' }],
      };
      expect(new Set(await said(owner))).toEqual(new Set([ADD_ORGANISATION_OPTIONS]));
      expect(new Set(await said(PIOTR_ME))).toEqual(new Set([undefined]));
    });

    it('draws nothing more when the project shows no fields', async () => {
      const { el, rows } = await render();
      expect(rows().map(([term]) => term)).not.toContain('Customer');
      expect(el.querySelector('.rail')?.classList.contains('with-fields')).toBe(false);
    });

    it('sends customValues for one field through changed', async () => {
      const { fixture, changed, control } = await render(valued);
      fixture.componentRef.setInput('project', withFields());
      await fixture.whenStable();
      control('Needs design').click();
      await fixture.whenStable();
      expect(changed).toHaveBeenCalledWith({ customValues: { [NEEDS_DESIGN.id]: false } });
    });

    it('sends the version a field in place opened on when a live read changed its value meanwhile, so the save meets the conflict (review 2026-12-11)', async () => {
      const { fixture, el, changed, control } = await render(valued);
      fixture.componentRef.setInput('project', withFields());
      await fixture.whenStable();
      const edit = async (value: string) => {
        control('Estimate hours').click();
        await fixture.whenStable();
        const input = el.querySelector<HTMLInputElement>('app-custom-field-property input')!;
        input.value = value;
        input.dispatchEvent(new Event('input'));
        return input;
      };
      // Untouched meanwhile: the store's version, as before.
      (await edit('7')).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
      await fixture.whenStable();
      expect(changed.mock.calls.at(-1)).toEqual([{ customValues: { [ESTIMATE.id]: 7 } }]);
      const input = await edit('9');
      fixture.componentRef.setInput('issue', {
        ...valued,
        version: valued.version + 1,
        customValues: { ...valued.customValues, [ESTIMATE.id]: 8 },
      });
      await fixture.whenStable();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await fixture.whenStable();
      expect(changed.mock.calls.at(-1)).toEqual([
        { customValues: { [ESTIMATE.id]: 9 }, version: valued.version },
      ]);
    });

    it('shows a field’s error under its row', async () => {
      const { fixture, el } = await render(valued);
      fixture.componentRef.setInput('project', withFields());
      fixture.componentRef.setInput('fieldErrors', {
        [CUSTOMER.id]: 'Choose a value for Customer; it is required.',
      });
      await fixture.whenStable();
      const row = [...el.querySelectorAll('dl > div')].find(
        (div) => div.querySelector('dt')?.textContent?.trim() === 'Customer',
      );
      expect(row?.querySelector('.wl-error')?.textContent?.trim()).toBe(
        'Choose a value for Customer; it is required.',
      );
    });
  });

  describe('the Sprint row', () => {
    const sprintRow = (rows: () => string[][]) => rows().find(([term]) => term === 'Sprint');
    const done = fleetIssue({ status: status('Done'), resolvedAt: '2026-11-20T09:00:00.000Z' });

    it('shows the issue’s sprint, or Backlog for an open issue and None for a done one', async () => {
      const said = async (shown: Issue) => {
        const { rows } = await render(shown);
        return [
          sprintRow(rows),
          rows()
            .map(([term]) => term)
            .slice(5, 8),
        ];
      };
      const inSprint = await said(fleetIssue({ sprint: { number: 15, name: 'Sprint 15' } }));
      const open = await said(fleetIssue({ sprint: null }));
      const doneNone = await said(done);
      const doneInSprint = await said({ ...done, sprint: { number: 14, name: 'Sprint 14' } });
      expect([
        inSprint[0],
        open[0],
        doneNone[0],
        doneInSprint[0],
        // After Size, before Labels (sprint frame 17).
        open[1],
      ]).toEqual([
        ['Sprint', 'Sprint 15'],
        ['Sprint', 'Backlog'],
        ['Sprint', 'None'],
        ['Sprint', 'Sprint 14'],
        ['Size', 'Sprint', 'Parent'],
      ]);
    });

    it('is not drawn in a project with sprints off, Parent following Size (sprints switch design)', async () => {
      // The API leaves the sprint out of an issue of such a project.
      const hidden: Issue = fleetIssue({});
      delete hidden.sprint;
      delete hidden.endedSprint;
      const { rows, el } = await render(hidden, {
        project: { ...FLEET, sprints: false },
        sprints: { today: '2026-11-21', sprints: [], lastEnded: null, ended: [] },
      });
      expect(sprintRow(rows)).toBeUndefined();
      expect(
        rows()
          .map(([term]) => term)
          .slice(5, 7),
      ).toEqual(['Size', 'Parent']);
      expect(el.textContent).not.toMatch(/sprint/i);
    });

    it('names the ended sprint a done issue stays in, and an open one there shows in the backlog (flow scan 2026-12-18)', async () => {
      const ended = { number: 1, name: 'Sprint 1' };
      const doneThere = await render({ ...done, sprint: null, endedSprint: ended });
      expect(sprintRow(doneThere.rows)).toEqual(['Sprint', 'Sprint 1 · ended']);
      const reopened = await render(fleetIssue({ sprint: null, endedSprint: ended }));
      expect(sprintRow(reopened.rows)).toEqual(['Sprint', 'Backlog']);
    });

    it('offers the Sprint row as plain text to a Viewer and for a done issue', async () => {
      const said = async (
        shown: Issue,
        options: { canUpdate?: boolean; sprints: SprintList | null },
      ) => {
        const { rows, control } = await render(shown, options);
        return [control('Sprint'), sprintRow(rows)];
      };
      const viewer = await said(fleetIssue({ sprint: { number: 15, name: 'Sprint 15' } }), {
        canUpdate: false,
        sprints: SPRINTS,
      });
      const finished = await said(done, { sprints: SPRINTS });
      // Until the sprints are read there is nothing to offer: plain text too.
      const loading = await said(fleetIssue(), { sprints: null });
      expect([...viewer, ...finished, ...loading]).toEqual([
        null,
        ['Sprint', 'Sprint 15'],
        null,
        ['Sprint', 'None'],
        null,
        ['Sprint', 'Backlog'],
      ]);
    });

    it('emits the chosen sprint, or the backlog as null', async () => {
      const { control, open, planned, fixture } = await render(
        fleetIssue({ sprint: { number: 15, name: 'Sprint 15' } }),
        { sprints: SPRINTS },
      );
      const name = nameOf(control('Sprint'));
      await open('Sprint');
      const offered = options().map((option) => [
        tidy(spoken(option)),
        tidy(seen(option)),
        option.getAttribute('aria-selected'),
      ]);
      options()[1]?.click();
      await fixture.whenStable();
      await open('Sprint');
      options()[0]?.click();
      await fixture.whenStable();
      await open('Sprint');
      options()[2]?.click(); // the sprint it is in: nothing to send
      await fixture.whenStable();
      expect([name, offered, planned.mock.calls]).toEqual([
        'Sprint: Sprint 15',
        [
          ['Backlog', 'Backlog', 'false'],
          ['Sprint 14 · active', 'Sprint 14 · active', 'false'],
          ['Sprint 15', 'Sprint 15', 'true'],
        ],
        [[14], [null]],
      ]);
    });

    it('shows a sprint the list does not hold as the value it has', async () => {
      const { control } = await render(fleetIssue({ sprint: { number: 16, name: 'Sprint 16' } }), {
        sprints: SPRINTS,
      });
      expect(nameOf(control('Sprint'))).toBe('Sprint: Sprint 16');
    });

    it('ellipsizes a long sprint name in the row and lets it wrap in the options (sprint frame 17)', async () => {
      const long = 'Sprint 15: tachograph reviews and Lagerverwaltungssoftware 2';
      const sprints: SprintList = {
        ...SPRINTS,
        sprints: SPRINTS.sprints.map((sprint) =>
          sprint.number === 15 ? { ...sprint, name: long } : sprint,
        ),
      };
      const { control, open } = await render(fleetIssue({ sprint: { number: 15, name: long } }), {
        sprints,
      });
      const drawn = control('Sprint').querySelector('.drawn > span') as HTMLElement;
      const inRow = getComputedStyle(drawn);
      const row = [inRow.whiteSpace, inRow.overflow, inRow.textOverflow];
      await open('Sprint');
      const option = options()[2]?.querySelector('.drawn > span') as HTMLElement;
      expect([nameOf(control('Sprint')), row, getComputedStyle(option).whiteSpace]).toEqual([
        `Sprint: ${long}`,
        ['nowrap', 'hidden', 'ellipsis'],
        'normal',
      ]);
    });
  });

  describe('the Parent row (epics design, "The web: the Parent row")', () => {
    it('shows the key then the tag after Sprint and before Labels, named whole', async () => {
      const { el, rows, control } = await render(fleetIssue({ parent: OFFLINE }));
      const terms = rows().map(([term]) => term);
      const value = control('Parent').querySelector('.drawn');
      expect([
        terms.slice(terms.indexOf('Sprint'), terms.indexOf('Sprint') + 3),
        [...(value?.querySelectorAll('.key, app-epic-tag') ?? [])].map((part) =>
          part.tagName.toLowerCase(),
        ),
        nameOf(control('Parent')),
        el.querySelectorAll('dl > div.group').length,
      ]).toEqual([
        ['Sprint', 'Parent', 'Labels'],
        ['span', 'app-epic-tag'],
        `Parent: FLT-180, ${OFFLINE.title}`,
        2,
      ]);
    });

    it('has no Parent row on an epic, nor in a project with no epic-level type', async () => {
      const epic = await render(fleetIssue({ type: type('Epic') }));
      const onEpic = epic.rows().map(([term]) => term);
      const plain = await render(issue, {
        project: { ...FLEET, types: FLEET.types.filter((each) => each.level !== 'epic') },
      });
      expect([
        onEpic.includes('Parent'),
        plain
          .rows()
          .map(([term]) => term)
          .includes('Parent'),
      ]).toEqual([false, false]);
    });

    it('emits the epic picked, or null for No epic', async () => {
      const { open, parented, fixture } = await render(fleetIssue({ parent: OFFLINE }));
      await open('Parent');
      options()[2]?.click();
      await fixture.whenStable();
      await open('Parent');
      options()[0]?.click();
      await fixture.whenStable();
      expect(parented.mock.calls).toEqual([['FLT-212'], [null]]);
    });

    it('reads as text with the key and the tag for a person who may not update', async () => {
      const { el, control } = await render(fleetIssue({ parent: OFFLINE }), { canUpdate: false });
      const value = [...el.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === 'Parent',
      )?.nextElementSibling;
      expect([
        control('Parent'),
        [...(value?.querySelectorAll('.key, app-epic-tag') ?? [])].length,
        tidy(spoken(value)),
      ]).toEqual([null, 2, `FLT-180, ${OFFLINE.title}`]);
    });
  });

  describe('the Colour row (epics design, "The web: the epic page", Details)', () => {
    const epic = fleetIssue({
      type: type('Epic'),
      epicColor: 'violet',
      size: null,
      children: { todo: 1, inProgress: 0, done: 0 },
    });
    const terms = (rows: string[][]) => rows.map(([term]) => term);

    it('draws the epic’s Type in its own colour, in the select and as text, and the other types in their tone', async () => {
      const tone = (root: Element | null | undefined) =>
        root?.querySelector<SVGElement>('svg')?.style.getPropertyValue('--type-icon-tone');
      const typeValue = (el: HTMLElement) =>
        [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === 'Type')
          ?.nextElementSibling;
      const editor = await render(epic);
      const edited = tone(typeValue(editor.el));
      await editor.open('Type');
      const offered = options().map((option) => [
        option.querySelector('svg')?.getAttribute('data-icon'),
        tone(option),
      ]);
      const reader = await render(epic, { canUpdate: false });
      expect([edited, tone(typeValue(reader.el)), offered]).toEqual([
        'var(--epic-violet-ink)',
        'var(--epic-violet-ink)',
        [
          ['task', ''],
          ['bug', ''],
          ['epic', 'var(--epic-violet-ink)'],
        ],
      ]);
    });

    it('stands in place of Parent on an epic; Sprint always, Size only when the epic has one', async () => {
      const bare = await render(epic);
      const bareTerms = terms(bare.rows());
      const sized = await render({ ...epic, size: 'L' });
      expect([bareTerms, terms(sized.rows()).includes('Size')]).toEqual([
        [
          'Status',
          'Assignee',
          'Reporter',
          'Type',
          'Priority',
          'Sprint',
          'Colour',
          'Labels',
          'Created',
        ],
        true,
      ]);
    });

    it('is a property select of the five for a project Admin, each the tag’s glyph on its tint and the name', async () => {
      const { control, open } = await render(epic);
      const trigger = control('Colour');
      const drawn = trigger.querySelector('app-epic-tag');
      expect([
        nameOf(trigger),
        drawn?.getAttribute('data-color'),
        drawn?.getAttribute('data-name'),
        tidy(seen(trigger)),
      ]).toEqual(['Colour: Violet', 'violet', 'hidden', 'Violet']);
      await open('Colour');
      expect(
        options().map((each) => [
          tidy(seen(each)),
          each.querySelector('app-epic-tag')?.getAttribute('data-color'),
          each.querySelector('app-epic-tag')?.getAttribute('data-name'),
          each.getAttribute('aria-selected'),
        ]),
      ).toEqual([
        ['Indigo', 'indigo', 'hidden', 'false'],
        ['Violet', 'violet', 'hidden', 'true'],
        ['Plum', 'plum', 'hidden', 'false'],
        ['Olive', 'olive', 'hidden', 'false'],
        ['Moss', 'moss', 'hidden', 'false'],
      ]);
    });

    it('emits the colour picked as epicColor, and nothing for the one it has', async () => {
      const { open, changed, fixture } = await render(epic);
      await open('Colour');
      options()[1]?.click(); // Violet, the colour it has
      await fixture.whenStable();
      if (listbox() === null) await open('Colour');
      options()[4]?.click();
      await fixture.whenStable();
      expect(changed.mock.calls).toEqual([[{ epicColor: 'moss' }]]);
    });

    it('reads as the glyph and the name, with no control, for a Member and for anyone who may not update', async () => {
      const member = await render(epic, { project: { ...FLEET, role: 'Member' } });
      const memberRow = member.rows().find(([term]) => term === 'Colour');
      const memberControl = member.control('Colour');
      const memberTag = member.el.querySelector('app-epic-tag');
      const viewer = await render(epic, { canUpdate: false });
      expect([
        memberRow,
        memberControl,
        memberTag?.getAttribute('data-color'),
        viewer.control('Colour'),
        viewer.rows().find(([term]) => term === 'Colour'),
      ]).toEqual([['Colour', 'Violet'], null, 'violet', null, ['Colour', 'Violet']]);
    });
  });
});

// Ideas plan task 4.2: an idea's Details, the rows its part gives (ideas design, "Details").
describe('DetailsRail, on an idea', () => {
  const idea = {
    ...issue,
    projectKind: 'ideas' as const,
    customValues: { [CUSTOMER.id]: CUSTOMER.options[0]!.id },
  };
  const project = { ...FLEET, fields: [CUSTOMER, DUE] };
  const groups = [
    ['health', 'stage', 'owner', 'raised'],
    [
      { field: CUSTOMER.id, readOnly: true },
      { field: DUE.id, readOnly: false },
    ],
    ['key'],
  ] as const;

  it('draws the given rows in their groups, without the issue’s Type, Priority, Size, Sprint, Parent, Labels or Created', async () => {
    const { fixture, el, rows } = await render(idea, { project });
    fixture.componentRef.setInput('ideaGroups', groups);
    await fixture.whenStable();
    expect(rows().map(([term]) => term)).toEqual([
      'Health',
      'Stage',
      'Owner',
      'Raised by',
      'Customer',
      'Due',
      'Key',
    ]);
    const grouped = [...el.querySelectorAll('dl > div.group dt')].map((dt) => tidy(seen(dt)));
    expect(grouped).toEqual(['Customer', 'Key']);
    // Integration 4, point (e): an idea's list is its own, so its long terms wrap ("Customer segments"); a delivery issue's rail has none (the frozen-page spec).
    expect([...el.querySelectorAll('aside dl')].map((list) => list.className)).toEqual(['idea']);
    expect(el.querySelector('.key')?.textContent?.trim()).toBe(issue.key);
  });

  it('opens the right column, on a sheet 640 to 960 wide, at the first group after who and what (`ideaLeft`)', async () => {
    const { fixture, el } = await render(idea, { project });
    fixture.componentRef.setInput('ideaGroups', groups);
    await fixture.whenStable();
    const opens = () =>
      [...el.querySelectorAll('dl > div.column-start dt')].map((dt) => tidy(seen(dt)));
    expect(opens()).toEqual(['Customer']);
    fixture.componentRef.setInput('ideaLeft', 2);
    await fixture.whenStable();
    expect(opens()).toEqual(['Key']);
  });

  it('tells the people who edit an idea that options are added under Columns; a field shared with another project sends Owners and Admins to the organisation’s fields', async () => {
    const said = async (me: Me) => {
      const { fixture } = await render(idea, { project, me });
      fixture.componentRef.setInput('ideaGroups', [
        [
          { field: CUSTOMER.id, readOnly: false, shared: true },
          { field: DUE.id, readOnly: false },
        ],
      ]);
      await fixture.whenStable();
      return fixture.debugElement
        .queryAll(By.directive(CustomFieldProperty))
        .map((part) => (part.componentInstance as CustomFieldProperty).emptyOptions());
    };
    expect(await said(PIOTR_ME)).toEqual([undefined, ADD_BOARD_OPTIONS]);
    const owner: Me = {
      ...ANNA_ME,
      rules: [...ANNA_ME.rules, { action: 'defineFields', subject: 'Organisation' }],
    };
    expect(await said(owner)).toEqual([ADD_ORGANISATION_OPTIONS, ADD_BOARD_OPTIONS]);
  });

  it('reads a read-only field without a control, and leaves an empty one quiet', async () => {
    const { fixture, control, el } = await render(idea, { project });
    fixture.componentRef.setInput('ideaGroups', groups);
    await fixture.whenStable();
    expect(control('Customer')).toBeFalsy();
    // Ideas review 4: an idea's option reads as its word, without the status glyph a delivery issue's rail draws.
    const customer = el.querySelector('app-custom-field-property')!;
    expect([customer.querySelector('app-status-glyph'), tidy(customer.textContent ?? '')]).toEqual([
      null,
      'Northwind',
    ]);
    const due = [...el.querySelectorAll('app-custom-field-property')][1]!;
    expect(due.classList).toContain('quiet-empty');
    expect(tidy(due.querySelector('.none')?.textContent ?? '')).toBe('Set');
  });

  it('picks the release among the planned ones and None, which takes it out for good; shows the code’s suggestion under "From the code"', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: NOW, useValue: () => CODE_NOW },
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      ],
    });
    const fixture = TestBed.createComponent(DetailsRail);
    fixture.componentRef.setInput('issue', issue);
    fixture.componentRef.setInput('project', FLEET);
    fixture.componentRef.setInput('people', [ANNA_REF, PIOTR]);
    fixture.componentRef.setInput('canUpdate', true);
    fixture.componentRef.setInput('environments', DSP_247_WHERE);
    const released = vi.fn();
    fixture.componentInstance.released.subscribe(released);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const release = [...el.querySelectorAll('dt')].find(
      (dt) => dt.textContent?.trim() === 'Release',
    )!.nextElementSibling!;
    expect(tidy(seen(release))).toBe('2.6 · Fri 18 Dec');
    release.querySelector('button')!.click();
    await fixture.whenStable();
    expect(options().map((option) => tidy(seen(option)))).toEqual([
      '2.5 next · Fri 11 Dec',
      '2.6 Fri 18 Dec',
      '2.7 no target yet',
      'None stays out until someone plans it',
    ]);
    options()[3]!.click();
    await fixture.whenStable();
    expect(released).toHaveBeenCalledWith(null);
    // The same release is no change for a planned issue, but plans one that is in it by fact (release planning design: "a change too").
    released.mockClear();
    release.querySelector('button')!.click();
    await fixture.whenStable();
    options()[1]!.click();
    await fixture.whenStable();
    expect(released).not.toHaveBeenCalled();
    fixture.componentRef.setInput('environments', {
      ...DSP_247_WHERE,
      release: { ...DSP_247_WHERE.release!, byFact: true },
    });
    await fixture.whenStable();
    release.querySelector('button')!.click();
    await fixture.whenStable();
    options()[1]!.click();
    await fixture.whenStable();
    expect(released).toHaveBeenCalledWith('2.6');
    fixture.componentRef.setInput('environments', DSP_247_WHERE);
    await fixture.whenStable();
    const from = el.querySelector('.from-code')!;
    expect(tidy(from.querySelector('h3')?.textContent ?? '')).toBe('From the code');
    expect(tidy(from.querySelector('.say')?.textContent ?? '')).toBe(
      'Planned for 2.6, but its code is on staging. Cutting 2.5 takes the code, not the issue.',
    );
    expect([...from.querySelectorAll('button')].map((b) => tidy(b.textContent ?? ''))).toEqual([
      'Move to 2.5',
      'Keep in 2.6',
    ]);
  });

  it('says how an issue in no release joins the next one: by staging, or when Done', async () => {
    const none = async (where: CodeIssueEnvironments) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: NOW, useValue: () => CODE_NOW },
          { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        ],
      });
      const fixture = TestBed.createComponent(DetailsRail);
      fixture.componentRef.setInput('issue', issue);
      fixture.componentRef.setInput('project', FLEET);
      fixture.componentRef.setInput('people', [ANNA_REF, PIOTR]);
      fixture.componentRef.setInput('canUpdate', true);
      fixture.componentRef.setInput('environments', where);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      [...el.querySelectorAll('dt')]
        .find((dt) => dt.textContent?.trim() === 'Release')!
        .nextElementSibling!.querySelector('button')!
        .click();
      await fixture.whenStable();
      const said = tidy(seen(options().at(-1)));
      fixture.destroy();
      return said;
    };
    const free = { ...DSP_247_WHERE, release: null, suggestion: null };
    expect(await none(free)).toBe('None joins the next release when it reaches staging');
    expect(await none({ ...free, environments: free.environments.slice(0, 1) })).toBe(
      'None joins the next release when Done',
    );
  });

  // Solved-when-shipped design, "Details' Release row": a request in no release says where its fix is.
  it('says None · its fix, DSP-255, is in 2.5 on a request in no release', async () => {
    const lena = { id: '019aa0c0-0000-7000-8000-000000000911', name: 'Lena P.', image: null };
    const request = (fix: NonNullable<Issue['request']>['fix']): NonNullable<Issue['request']> => ({
      number: 14,
      kind: 'Something is broken',
      state: 'with_team',
      requester: lena,
      company: {
        id: '019aa0c0-0000-7000-8000-000000000990',
        name: 'Northwind Logistics',
        mark: 'Northwind',
      },
      emailed: [lena],
      seenBy: [lena],
      sentAt: '2026-12-01T09:20:00.000Z',
      follows: null,
      followedBy: [],
      clock: null,
      waitingSince: null,
      waitingBy: null,
      firstReplyDueAt: null,
      firstRepliedAt: null,
      firstReplyMinutes: null,
      firstReplyTargetMinutes: null,
      solveDueAt: null,
      solveMinutes: null,
      solveTargetMinutes: null,
      dayMinutes: 480,
      live: true,
      done: false,
      toldAt: null,
      toldWith: null,
      toldTo: [],
      solvedWhen: 'ships',
      fix,
      writeUntil: null,
      after: null,
    });
    const inRelease = {
      key: 'DSP-255',
      self: false,
      release: { name: '2.5', target: '2026-12-11', project: null },
      environment: null,
      reopened: false,
    };
    const row = async (fix: NonNullable<Issue['request']>['fix'], canUpdate: boolean) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: NOW, useValue: () => CODE_NOW },
          { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        ],
      });
      const fixture = TestBed.createComponent(DetailsRail);
      fixture.componentRef.setInput('issue', { ...issue, request: request(fix) });
      fixture.componentRef.setInput('project', FLEET);
      fixture.componentRef.setInput('people', [ANNA_REF, PIOTR]);
      fixture.componentRef.setInput('canUpdate', canUpdate);
      fixture.componentRef.setInput('environments', {
        ...DSP_247_WHERE,
        environments: DSP_247_WHERE.environments.slice(0, 1),
        release: null,
        suggestion: null,
      });
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      const dd = [...el.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === 'Release',
      )!.nextElementSibling!;
      const said = tidy(seen(dd));
      // Whole words: the trigger's one-line label (an ellipsis when narrow) is not used for it; each key in one piece.
      const clipped = dd.querySelector('.line') !== null;
      const keys = [...dd.querySelectorAll('app-whole-keys .key')].map((key) => key.textContent);
      // The words wrap anywhere rather than run out of the rail (a long release name), for the reader who cannot change it too (CS D3 review).
      const wraps = declared(dd.querySelector('app-whole-keys')!.parentElement!, 'overflow-wrap');
      fixture.destroy();
      expect(wraps).toBe('anywhere');
      expect(keys).toEqual(said.match(/\b[A-Z][A-Z0-9]+-\d+\b/g) ?? []);
      return clipped ? `${said} (clipped)` : said;
    };
    // The picker's trigger for a person who plans, the words for one who reads.
    expect(await row([inRelease], true)).toBe('None · its fix, DSP-255, is in 2.5');
    expect(await row([inRelease], false)).toBe('None · its fix, DSP-255, is in 2.5');
    expect(await row([{ hidden: true }], false)).toBe(
      'None · its fix is in work in another project',
    );
    expect(
      await row(
        [
          inRelease,
          {
            key: 'DPF-31',
            self: false,
            release: { name: '1.4', target: null, project: 'Depot floor' },
            environment: null,
            reopened: false,
          },
        ],
        true,
      ),
    ).toBe('None · its fix, DSP-255 and DPF-31, is in 2.5 and Depot floor 1.4');
    // A blocker open again since the request's Done (owner, 2026-12-22): said as open again, never as in a release.
    const again = { key: 'DSP-256', self: false, release: null, environment: null, reopened: true };
    expect(await row([again], false)).toBe('None · its fix, DSP-256, is open again');
    expect(await row([inRelease, again], true)).toBe(
      'None · its fix, DSP-255, is in 2.5 and DSP-256 is open again',
    );
    expect(await row([{ hidden: true }, again], false)).toBe(
      'None · its fix is in work in another project and DSP-256 is open again',
    );
    // Mixed: a release the reader reads and work they cannot (CS D3 review).
    expect(await row([inRelease, { hidden: true }], false)).toBe(
      'None · its fix, DSP-255, is in 2.5 and work in another project',
    );
    // A fix not in any release, and an issue that is no request: None alone.
    expect(await row([{ ...inRelease, release: null, environment: 'dev' }], false)).toBe('None');
  });
});
