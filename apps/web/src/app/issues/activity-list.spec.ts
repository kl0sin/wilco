import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  type ActivityItem,
  activityPageSchema,
  type Comment,
  type HistoryChange,
  type ProjectField,
} from '@wilco/contracts';
import { ANNA } from '../session/testing';
import { ActivityList } from './activity-list';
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
  status,
} from './testing';

const ANNA_REF = { id: ANNA.user.id, name: 'Anna K.', image: null };
/** A change of the stream (comments plan Task 2.6: the list takes items). */
type HistoryEntry = Extract<ActivityItem, { type: 'change' }>;
const entry = (changes: HistoryChange[], extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  type: 'change',
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-19T10:48:00.000Z',
  actor: ANNA_REF,
  via: 'web',
  clientName: null,
  changes,
  ...extra,
});
const change = (
  kind: HistoryChange['kind'],
  field: string | null,
  oldDisplay: string | null = null,
  newDisplay: string | null = null,
  oldId: string | null = null,
  newId: string | null = null,
): HistoryChange => ({ kind, field, oldId, newId, oldDisplay, newDisplay });

async function render(entries: ActivityItem[], fields: readonly ProjectField[] = []) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(ActivityList);
  fixture.componentRef.setInput('items', entries);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('fields', fields);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => node.textContent?.replace(/\s+/g, ' ').trim());
  return { el, text };
}

describe('ActivityList', () => {
  it.each([
    [change('created', null), 'created this issue'],
    [change('deleted', null), 'deleted this issue'],
    [change('restored', null), 'restored this issue'],
    [
      change(
        'transitioned',
        'status',
        'To do',
        'In progress',
        status('To do').id,
        status('In progress').id,
      ),
      'moved this from To do to In progress',
    ],
    [change('field_changed', 'resolution', null, 'Duplicate'), 'set the resolution to Duplicate'],
    [change('field_changed', 'resolution', 'Duplicate', null), 'cleared the resolution'],
    [
      change('field_changed', 'title', 'Sign-in loop', 'Sign-in loop on tablets'),
      'changed the title from “Sign-in loop” to “Sign-in loop on tablets”',
    ],
    [change('field_changed', 'description'), 'changed the description'],
    [change('field_changed', 'type', 'Task', 'Bug'), 'changed the type from Task to Bug'],
    [change('field_changed', 'assignee', null, 'Piotr'), 'assigned this to Piotr'],
    [change('field_changed', 'assignee', 'Piotr', null), 'unassigned this from Piotr'],
    [
      change('field_changed', 'assignee', 'Piotr', 'Jan S.'),
      'reassigned this from Piotr to Jan S.',
    ],
    [
      change('field_changed', 'priority', 'medium', 'high'),
      'changed the priority from Medium to High',
    ],
    [change('field_changed', 'size', null, 'M'), 'set the size to M'],
    [change('field_changed', 'size', 'M', 'L'), 'changed the size from M to L'],
    [change('field_changed', 'size', 'L', null), 'cleared the size'],
    [change('field_changed', 'labels', 'auth', 'auth, tablet'), 'changed the labels'],
  ])('says %j as %j', async (one, line) => {
    expect((await render([entry([one])])).text('.line')).toEqual([line]);
  });
  it('shows who, how and when once per save, one line per change, and the note as a quote', async () => {
    const moved = change(
      'transitioned',
      'status',
      'In QA',
      'Reopened',
      status('In QA').id,
      status('Reopened').id,
    );
    const { el, text } = await render([
      entry(
        [
          { ...moved, note: 'Still loops on the tablet build.' },
          change('field_changed', 'resolution', 'Duplicate', null),
        ],
        { via: 'mcp' },
      ),
    ]);
    expect([text('.who'), text('.line'), text('.via'), text('time'), text('blockquote')]).toEqual([
      ['Anna K.'],
      ['moved this from In QA to Reopened', 'cleared the resolution'],
      ['over MCP'],
      ['Thu 19 Nov, 10:48'],
      ['Still loops on the tablet build.'],
    ]);
    expect(
      [...el.querySelectorAll('.line app-status-glyph svg')].map((glyph) =>
        glyph.getAttribute('data-glyph'),
      ),
    ).toEqual(['st-inqa', 'st-reopened']);
    expect(el.querySelector('ol')?.getAttribute('aria-label')).toBe('Activity');
  });
  it('draws a code rule’s move as wilco’s, the rule and its cause in the small print, with Put back where the page offers it', async () => {
    const moved = change(
      'transitioned',
      'status',
      'In progress',
      'Code review',
      status('In progress').id,
      status('Code review').id,
    );
    const ruled = entry([moved], {
      actor: null,
      via: 'automation',
      rule: { id: 'c0de0000-0000-4000-8000-000000000001', name: 'Ready for review' },
      cause: {
        trigger: 'pr_ready',
        repository: 'dispatch-team/dispatch-web',
        number: 1133,
        title: 'Keep the pad centred',
        url: 'https://github.com/dispatch-team/dispatch-web/pull/1133',
        login: 'maja-w',
        branch: 'main',
        environment: null,
        sha: null,
      },
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(ActivityList);
    fixture.componentRef.setInput('items', [ruled]);
    fixture.componentRef.setInput('statuses', FLEET.statuses);
    fixture.componentRef.setInput('project', 'FLT');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const said = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
    expect(said(el.querySelector('.first'))).toBe(
      'wilco moved this from In progress to Code review by the rule Ready for review · #1133 by maja-w',
    );
    expect(el.querySelector('.face app-mark')).not.toBeNull();
    expect(el.querySelector('.rule a')?.getAttribute('href')).toBe(
      '/projects/FLT/settings/code#rules',
    );
    expect(el.querySelectorAll('.rule a')[1]?.getAttribute('href')).toBe(
      'https://github.com/dispatch-team/dispatch-web/pull/1133',
    );
    // The pull request and the login each stay whole on their line ("#1133", "maja-w"); the rule's name keeps together where it fits and wraps inside itself only when longer than the line.
    const whole = [...el.querySelectorAll('.rule a, .rule .login')];
    expect(
      whole.map((node) => [
        node.textContent?.trim(),
        getComputedStyle(node).whiteSpace,
        getComputedStyle(node).display,
      ]),
    ).toEqual([
      ['Ready for review', 'normal', 'inline'],
      ['#1133', 'nowrap', 'inline'],
      ['maja-w', 'nowrap', 'inline'],
    ]);
    const name = el.querySelector('.rule .name')!;
    expect([
      name.textContent?.replace(/\s+/g, ' ').trim(),
      getComputedStyle(name).display,
      getComputedStyle(name).maxInlineSize,
    ]).toEqual(['Ready for review ·', 'inline-block', '100%']);
    // The login is small print, not the actor's name.
    const login = el.querySelector('.rule .login')!;
    expect(getComputedStyle(login).fontWeight).toBe(
      getComputedStyle(el.querySelector('.rule')!).fontWeight,
    );
    expect(el.querySelector('.put-back')).toBeNull();
    fixture.componentRef.setInput('undoable', ruled.requestId);
    await fixture.whenStable();
    const putBack = vi.fn();
    fixture.componentInstance.putBack.subscribe(putBack);
    el.querySelector<HTMLButtonElement>('.put-back button')!.click();
    expect(putBack).toHaveBeenCalledWith(ruled.requestId);
  });
  it('says a code rule’s small print in one sentence for each shape of its cause', async () => {
    const moved = change(
      'transitioned',
      'status',
      'To do',
      'In QA',
      status('To do').id,
      status('In QA').id,
    );
    const cause = {
      trigger: 'reached' as const,
      repository: 'dispatch-team/dispatch-web',
      number: null,
      title: null,
      url: null,
      login: null,
      branch: null,
      environment: null,
      sha: null,
    };
    let n = 0;
    const ruled = (more: object, name = 'Reached staging') =>
      entry([moved], {
        requestId: `019aa0c0-0000-7000-8000-00000000070${n++}`,
        actor: null,
        via: 'automation',
        rule: { id: 'c0de0000-0000-4000-8000-000000000002', name },
        cause: { ...cause, ...more },
      });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(ActivityList);
    fixture.componentRef.setInput('items', [
      ruled({ environment: 'staging', login: 'jan-s' }),
      ruled({ environment: 'staging' }),
      ruled({ branch: 'feature/flt-221-pad', login: 'maja-w' }, 'Branch'),
      ruled({ login: 'maja-w' }, 'Branch'),
      ruled({ number: 1140, url: 'https://github.com/dispatch-team/dispatch-web/pull/1140' }),
      ruled({}),
    ]);
    fixture.componentRef.setInput('statuses', FLEET.statuses);
    fixture.componentRef.setInput('project', 'FLT');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(
      [...el.querySelectorAll('.rule')].map((node) =>
        node.textContent?.replace(/\s+/g, ' ').trim(),
      ),
    ).toEqual([
      'by the rule Reached staging · staging by jan-s',
      'by the rule Reached staging · staging',
      'by the rule Branch · feature/flt-221-pad by maja-w',
      'by the rule Branch by maja-w',
      'by the rule Reached staging · #1140',
      'by the rule Reached staging',
    ]);
  });
  it('keeps a status glyph and its name on one line', async () => {
    const { el, text } = await render([
      entry([
        change(
          'transitioned',
          'status',
          'In QA',
          'Reopened',
          status('In QA').id,
          status('Reopened').id,
        ),
      ]),
    ]);
    const labels = [...el.querySelectorAll('.line app-status-label')];
    expect([
      labels.map((label) => text('.line app-status-label').at(labels.indexOf(label))),
      labels.map((label) => label.querySelectorAll('app-status-glyph').length),
    ]).toEqual([
      ['In QA', 'Reopened'],
      [1, 1],
    ]);
  });
  it('shows the verb in the quiet colour and the actor and values in the text colour', async () => {
    const { el, text } = await render([
      entry([
        change('field_changed', 'title', 'Sign-in loop', 'Sign-in loop on tablets'),
        change('field_changed', 'type', 'Task', 'Bug'),
        change('field_changed', 'resolution', null, 'Duplicate'),
      ]),
    ]);
    expect([
      text('.who'),
      text('.line .value'),
      [...el.querySelectorAll('.line')].every((line) => line.closest('.body')),
    ]).toEqual([
      ['Anna K.'],
      // a title stays in the sentence's colour (frame 07)
      ['Task', 'Bug', 'Duplicate'],
      true,
    ]);
  });
  it('puts the time in its own column, outside the sentence, with the channel glued to the sentence', async () => {
    const { el, text } = await render([entry([change('created', null)])]);
    expect([
      text('li > time'),
      el.querySelector('.first time, .line time'),
      el.querySelector('li > time')?.classList.contains('mono'),
      el.querySelector('.first')?.textContent?.includes('issue\u00a0web'),
    ]).toEqual([['Thu 19 Nov, 10:48'], null, false, true]);
  });
  it('shows a changed assignee, priority and size with their faces, glyphs and chips', async () => {
    const piotr = '019aa0c0-0000-7000-8000-000000000102';
    const jan = '019aa0c0-0000-7000-8000-000000000103';
    const { el, text } = await render([
      entry([
        change('field_changed', 'assignee', 'Piotr', 'Jan S.', piotr, jan),
        change('field_changed', 'priority', 'high', 'highest'),
        change('field_changed', 'size', 'M', 'L'),
      ]),
    ]);
    expect([
      text('.line'),
      [...el.querySelectorAll('.line app-person-label app-face')].map((face) =>
        face.getAttribute('aria-hidden'),
      ),
      el.querySelectorAll('.line app-priority-label app-priority-glyph').length,
      text('.line app-size-chip'),
    ]).toEqual([
      [
        'reassigned this from Piotr to Jan S.',
        'changed the priority from High to Highest',
        'changed the size from M to L',
      ],
      ['true', 'true'],
      2,
      ['M', 'L'],
    ]);
  });
  it('indents a second change of the same save under the first, and puts the notes after the changes', async () => {
    const moved = change(
      'transitioned',
      'status',
      'In QA',
      'Closed',
      status('In QA').id,
      status('Closed').id,
    );
    const { el } = await render([
      entry([
        { ...moved, note: 'Same loop as FLT-12.' },
        { ...change('field_changed', 'resolution', null, 'Duplicate'), note: 'Kept in FLT-12.' },
      ]),
    ]);
    const body = el.querySelector('li > .body');
    expect(
      [...(body?.children ?? [])].map((child) => [
        child.tagName.toLowerCase(),
        child.className,
        child.tagName === 'BLOCKQUOTE' ? child.textContent : '',
      ]),
    ).toEqual([
      ['p', 'first', ''],
      ['p', 'line', ''],
      ['blockquote', '', 'Same loop as FLT-12.'],
      ['blockquote', '', 'Kept in FLT-12.'],
    ]);
  });
  it('draws wilco’s mark without a ring, and rings a person’s round face with a circle', async () => {
    const { el } = await render([
      entry([change('created', null)], { actor: null, via: 'automation' }),
      entry([change('created', null)], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
    ]);
    expect(
      [...el.querySelectorAll('li > .face')].map((face) => [
        face.classList.contains('mark'),
        getComputedStyle(face).boxShadow === 'none',
      ]),
    ).toEqual([
      [true, true],
      [false, false],
    ]);
  });
  it('runs values inline in the sentence, so a long status name wraps between its words and the channel never stands alone', async () => {
    const long = 'Waiting for the customer’s security review round 2';
    expect(long.length).toBe(50);
    const { el, text } = await render([
      entry([change('transitioned', 'status', 'In QA', long, status('In QA').id, null)]),
    ]);
    const labels = [...el.querySelectorAll<HTMLElement>('.line .value')];
    const name = labels[1]?.querySelector('span') as HTMLElement;
    expect([
      labels.map((label) => getComputedStyle(label).display),
      labels.map((label) => getComputedStyle(label).whiteSpace),
      getComputedStyle(name).whiteSpace,
      text('.line'),
    ]).toEqual([
      ['inline', 'inline'],
      ['nowrap', 'nowrap'],
      'normal',
      [`moved this from In QA to ${long}`],
    ]);
  });
  it('shows the actor’s own photo when the sentence names the actor', async () => {
    const photo = 'https://photos.example.com/anna.png';
    const { el } = await render([
      entry([change('field_changed', 'assignee', null, 'Anna K.', null, ANNA_REF.id)], {
        actor: { ...ANNA_REF, image: photo },
      }),
    ]);
    expect([
      el.querySelector('li > .face app-face img')?.getAttribute('src'),
      el.querySelector('.line app-person-label app-face img')?.getAttribute('src'),
    ]).toEqual([photo, photo]);
  });
  it('lets a size in a sentence be its letters, not an image named "Size M"', async () => {
    const { el, text } = await render([entry([change('field_changed', 'size', 'M', 'L')])]);
    expect([
      el.querySelectorAll('.line [role="img"]').length,
      el.querySelectorAll('.line [aria-label]').length,
      text('.line'),
    ]).toEqual([0, 0, ['changed the size from M to L']]);
  });
  it('lets focus be put on a row, without adding a Tab stop', async () => {
    const { el } = await render([entry([change('created', null)])]);
    expect(el.querySelector('li')?.getAttribute('tabindex')).toBe('-1');
  });
  it('draws the system’s entry with the wilco mark and the automation channel (sprint frame 18)', async () => {
    const { el, text } = await render([
      entry([change('field_changed', 'sprint', 'Sprint 14', 'Sprint 15')], {
        actor: null,
        via: 'automation',
      }),
      entry([change('created', null)], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
    ]);
    const [system, person] = [...el.querySelectorAll('li > .face')];
    expect([
      text('.who'),
      text('.via'),
      text('.first .line'),
      system?.querySelector('app-mark')?.getAttribute('aria-hidden'),
      system?.querySelector('app-mark')?.classList.contains('ink'),
      system?.querySelector('app-face'),
      person?.querySelector('app-face')?.getAttribute('aria-hidden'),
      person?.querySelector('app-mark'),
    ]).toEqual([
      ['wilco', 'Anna K.'],
      ['automation', 'web'],
      ['moved this from Sprint 14 to Sprint 15', 'created this issue'],
      'true',
      true,
      null,
      'true',
      null,
    ]);
  });
  // Epics plan task 1.9: a parent and a colour row parse and render; delivery 2 words them, until then the fallback for a field it does not name.
  it('parses and renders a parent change with its epics and a colour change', async () => {
    const driver = { key: 'FLT-180', title: 'Driver app works offline', color: 'violet' as const };
    const page = activityPageSchema.parse({
      items: [
        entry([
          {
            ...change('field_changed', 'parent', 'FLT-188', 'FLT-180'),
            oldId: '019aa0c0-0000-7000-8000-000000000188',
            newId: '019aa0c0-0000-7000-8000-000000000180',
            newEpic: driver,
          },
          { ...change('field_changed', 'parent', 'FLT-180', null), oldEpic: driver, newEpic: null },
          change('field_changed', 'color', 'violet', 'indigo'),
        ]),
      ],
      nextCursor: null,
    });
    const { text } = await render(page.items);
    expect(text('.line')).toHaveLength(3);
  });
  // Epics plan task 2.9: a parent change names each live epic by its tag (its name said beside it), a no-longer-live one by its key in mono; a colour change by the colours' names.
  describe('epics', () => {
    const driver = {
      key: 'FLT-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    } as const;
    const depot = { key: 'FLT-188', title: 'Depot handover', color: 'moss' } as const;
    const parent = (
      oldKey: string | null,
      newKey: string | null,
      epics: {
        oldEpic?: typeof driver | typeof depot | null;
        newEpic?: typeof driver | typeof depot | null;
      },
    ): HistoryChange => ({ ...change('field_changed', 'parent', oldKey, newKey), ...epics });
    /** What a screen reader hears of each line: the tags are hidden from it. */
    const spoken = (el: HTMLElement) =>
      [...el.querySelectorAll('.line')].map((line) => {
        const copy = line.cloneNode(true) as Element;
        copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
        return copy.textContent?.replace(/\s+/g, ' ').trim();
      });
    const drawn = (el: HTMLElement) =>
      [...el.querySelectorAll('.line')].map((line) =>
        [...line.querySelectorAll('app-epic-tag, app-issue-key')].map((part) =>
          part.tagName === 'APP-EPIC-TAG'
            ? `tag ${part.getAttribute('data-color')} ${part.getAttribute('data-name')}`
            : `key ${part.textContent?.trim()}`,
        ),
      );

    it.each([
      [
        parent(null, 'FLT-180', { newEpic: driver }),
        `put this in ${driver.title}`,
        ['tag violet shown'],
      ],
      [
        parent('FLT-188', 'FLT-180', { oldEpic: depot, newEpic: driver }),
        `moved this from Depot handover to ${driver.title}`,
        ['tag moss shown', 'tag violet shown'],
      ],
      [
        parent('FLT-180', null, { oldEpic: driver }),
        `took this out of ${driver.title}`,
        ['tag violet shown'],
      ],
      // No longer a live epic: absent (or null) in the answer, so its key from the display.
      [parent(null, 'FLT-193', {}), 'put this in FLT-193', ['key FLT-193']],
      [
        parent('FLT-193', 'FLT-180', { oldEpic: null, newEpic: driver }),
        `moved this from FLT-193 to ${driver.title}`,
        ['key FLT-193', 'tag violet shown'],
      ],
      [parent('FLT-193', null, {}), 'took this out of FLT-193', ['key FLT-193']],
    ])('words a parent change: %#', async (row, words, parts) => {
      const { el } = await render([entry([row])]);
      expect([spoken(el), drawn(el)]).toEqual([[words], [parts]]);
    });

    it('words a colour change with the colours’ names', async () => {
      const { text } = await render([
        entry([
          change('field_changed', 'color', 'violet', 'indigo'),
          change('field_changed', 'color', null, 'moss'),
        ]),
      ]);
      expect(text('.line')).toEqual([
        'changed the colour from Violet to Indigo',
        'changed the colour',
      ]);
    });

    it('sets the tag in the line of text as the size chip is', async () => {
      const { el } = await render([entry([parent(null, 'FLT-180', { newEpic: driver })])]);
      const tag = el.querySelector('.line app-epic-tag') as HTMLElement;
      expect(tag.classList.contains('value')).toBe(true);
    });
  });
  // Solved-when-shipped design, "The request page": the row that tells who got the mail.
  it('says a request_told row with and without its release, and with nobody to mail', async () => {
    const told = (release: string | null, people: string[], closed = false): HistoryChange => ({
      ...change('request_told', null, null, release),
      told: { release, people, closed },
    });
    const { el, text } = await render([
      entry([told('1.1', ['Lena P.'])], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
      entry([told(null, ['Lena P.', 'Kasia W.'])], {
        requestId: '019aa0c0-0000-7000-8000-000000000602',
        actor: null,
        via: 'automation',
      }),
      entry([told(null, ['Lena P.'], true)], {
        requestId: '019aa0c0-0000-7000-8000-000000000603',
        actor: null,
        via: 'automation',
      }),
      entry([told('1.2', [])], {
        requestId: '019aa0c0-0000-7000-8000-000000000604',
        actor: null,
        via: 'automation',
      }),
      // The shipper's row, read by someone who cannot read the release's project.
      entry([told(null, ['Lena P.'])], { requestId: '019aa0c0-0000-7000-8000-000000000605' }),
    ]);
    expect(text('.first').map((line) => line?.replace(/\s*(web|automation)$/, ''))).toEqual([
      'Anna K. shipped 1.1. Lena P. got the email that it is solved.',
      'Lena P. and Kasia W. got the email that it is solved.',
      'Lena P. got the email that it is closed.',
      '1.2 shipped. Nobody got the email that it is solved.',
      'Anna K. shipped work in another project. Lena P. got the email that it is solved.',
    ]);
    // A system row draws wilco's mark and names no actor in words.
    expect(el.querySelectorAll('.first b.who').length).toBe(2);
  });
  // A week to answer (solved-when-shipped plan, Task 4.5): Nothing to answer and its Undo.
  it('says marked it: nothing to answer, and its Undo as took back “nothing to answer”', async () => {
    const settled = (undo: boolean): HistoryChange => ({
      ...change('request_settled', null, null, null),
      undo,
    });
    const { text } = await render([
      entry([settled(true)], { requestId: '019aa0c0-0000-7000-8000-000000000611' }),
      entry([settled(false)], { requestId: '019aa0c0-0000-7000-8000-000000000612' }),
    ]);
    expect(text('.first').map((line) => line?.replace(/\s*(web|automation)$/, ''))).toEqual([
      'Anna K. took back “nothing to answer”',
      'Anna K. marked it: nothing to answer',
    ]);
  });
  it('renders nothing for an empty history', async () => {
    const { el } = await render([]);
    expect([
      el.querySelectorAll('li').length,
      el.querySelector('ol')?.getAttribute('aria-label'),
    ]).toEqual([0, 'Activity']);
  });
  it('says a field it does not know was changed, without naming it wrongly', async () => {
    const unknown = {
      ...change('field_changed', null),
      kind: 'archived',
    } as unknown as HistoryChange;
    const { text } = await render([
      entry([change('field_changed', 'component', 'App', 'API'), unknown]),
    ]);
    expect(text('.line')).toEqual(['changed a field', 'changed a field']);
  });
  it('names nobody as wilco, and draws a status it no longer knows as to do', async () => {
    const gone = '019aa0c0-0000-7000-8000-000000000399';
    const { el, text } = await render([
      entry([change('transitioned', 'status', 'Triage', 'To do', gone, status('To do').id)], {
        actor: null,
        via: 'automation',
      }),
    ]);
    expect([text('.who'), text('.line')]).toEqual([['wilco'], ['moved this from Triage to To do']]);
    expect(
      [...el.querySelectorAll('.line app-status-glyph svg')].map((glyph) =>
        glyph.getAttribute('data-glyph'),
      ),
    ).toEqual(['st-todo', 'st-todo']);
  });
  it.each([
    ['web', 'web'],
    ['api', 'API'],
    ['mcp', 'over MCP'],
    ['email', 'by email'],
    ['form', 'through the form'],
    ['automation', 'automation'],
    ['import', 'imported'],
    ['portal', 'through support'],
  ] as const)('names the channel %s as %j', async (via, words) => {
    expect((await render([entry([change('created', null)], { via })])).text('.via')).toEqual([
      words,
    ]);
  });
  it('shows the client of a change over MCP as a detail, as plain text', async () => {
    const { el } = await render([
      entry([change('created', null)], { via: 'mcp', clientName: 'Claude Code' }),
      entry([change('created', null)], {
        via: 'mcp',
        clientName: '<img src=x onerror=alert(1)>',
        requestId: '019aa0c0-0000-7000-8000-000000000601',
      }),
      entry([change('created', null)], { requestId: '019aa0c0-0000-7000-8000-000000000602' }),
    ]);
    const text = el.textContent ?? '';
    expect(text.replace(/\s+/g, ' ')).toContain('over MCP · Claude Code');
    expect(text).toContain('<img src=x onerror=alert(1)>');
    expect(el.querySelector('img')).toBeNull();
    expect(text.match(/·/g)).toHaveLength(2);
    expect([...el.querySelectorAll('.client')].map((node) => node.textContent?.trim())).toEqual([
      'Claude Code',
      '<img src=x onerror=alert(1)>',
    ]);
  });

  describe('custom fields', () => {
    const custom = (
      field: ProjectField,
      oldDisplay: string | null,
      newDisplay: string | null,
      ids: [string | null, string | null] = [null, null],
      fieldName: string | null = field.name,
    ): HistoryChange => ({
      kind: 'field_changed',
      field: field.id,
      oldId: ids[0],
      newId: ids[1],
      oldDisplay,
      newDisplay,
      ...(fieldName === null ? {} : { fieldName }),
    });
    const JAN = '019aa0c0-0000-7000-8000-000000000003';
    it.each([
      [custom(CUSTOMER, null, 'Northwind'), 'set Customer to Northwind'],
      [
        custom(CUSTOMER, 'Northwind', 'Contoso Ltd'),
        'changed Customer from Northwind to Contoso Ltd',
      ],
      [custom(CUSTOMER, 'Northwind', null), 'cleared Customer'],
      [custom(DUE, '2026-12-12', '2026-12-19'), 'changed Due from 12 Dec 2026 to 19 Dec 2026'],
      [custom(ESTIMATE, null, '6'), 'set Estimate hours to 6'],
      [custom(PLATFORMS, 'iOS', 'iOS, Android'), 'changed Platforms from iOS to iOS, Android'],
      [custom(RELEASE_NOTE, null, 'Fixed'), 'set Release note to “Fixed”'],
      [custom(REVIEWER, null, 'Jan S.', [null, JAN]), 'set Reviewer to Jan S.'],
      [custom(REVIEWER, 'Jan S.', null, [JAN, null]), 'cleared Reviewer'],
      // History keeps no words for a checkbox: the change alone is said.
      [custom(NEEDS_DESIGN, null, null), 'changed Needs design'],
    ])('words a custom field change with the field’s name: %#', async (one, words) => {
      const { text } = await render([entry([one])], FLEET_FIELDS);
      expect(text('.line')).toEqual([words]);
    });

    it('draws a person’s face beside their name', async () => {
      const { el } = await render(
        [entry([custom(REVIEWER, null, 'Jan S.', [null, JAN])])],
        FLEET_FIELDS,
      );
      expect(el.querySelector('.line app-person-label app-face')).not.toBeNull();
    });

    it('uses "a field" when the field has no name any more, and words it as text when the project no longer shows it', async () => {
      const gone = custom(CUSTOMER, null, 'Northwind', [null, null], null);
      const { text } = await render([entry([gone, custom(DUE, null, '2026-12-12')])], []);
      expect(text('.line')).toEqual(['set a field to Northwind', 'set Due to 2026-12-12']);
    });

    it('keeps a date display that is no date as it is, so one odd row leaves the activity readable', async () => {
      const { text } = await render(
        [
          entry([custom(DUE, 'soon', '2026-12-19')]),
          entry([custom(ESTIMATE, null, '6')], { requestId: 'r2' }),
        ],
        FLEET_FIELDS,
      );
      expect(text('.line')).toEqual([
        'changed Due from soon to 19 Dec 2026',
        'set Estimate hours to 6',
      ]);
    });
  });

  describe('order and sprints', () => {
    const sprint = (from: string | null, to: string | null) =>
      change('field_changed', 'sprint', from, to);
    const rank = (place: string | null) => change('field_changed', 'rank', null, place);
    const at = (n: number, minutes: number, extra: Partial<HistoryEntry> = {}) =>
      entry([rank('after FLT-512')], {
        requestId: `019aa0c0-0000-7000-8000-0000000007${String(n).padStart(2, '0')}`,
        occurredAt: new Date(Date.UTC(2026, 10, 20, 9, 0) + minutes * 60_000).toISOString(),
        ...extra,
      });

    it.each([
      [sprint(null, 'Sprint 15'), 'moved this to Sprint 15'],
      [sprint('Sprint 14', 'Sprint 15'), 'moved this from Sprint 14 to Sprint 15'],
      [sprint('Sprint 14', null), 'moved this from Sprint 14 to the backlog'],
      [sprint(null, null), 'moved this to the backlog'],
      [change('field_changed', 'release', null, '2.6'), 'moved this to 2.6'],
      [change('field_changed', 'release', '2.5', '2.6'), 'moved this from 2.5 to 2.6'],
      [change('field_changed', 'release', '2.5', null), 'took this out of 2.5'],
    ])('says a move into, between and out of sprints and releases: %o', async (shown, words) => {
      const { el, text } = await render([entry([shown])]);
      expect([text('.line'), [...el.querySelectorAll('.line .value')].length]).toEqual([
        [words],
        [shown.oldDisplay, shown.newDisplay].filter((side) => side !== null).length,
      ]);
    });

    it.each([
      ['after FLT-512', 'moved this in the order, after FLT-512'],
      ['before FLT-530', 'moved this in the order, before FLT-530'],
      ['top of the backlog', 'moved this in the order, to the top of the backlog'],
      ['bottom of the backlog', 'moved this in the order, to the bottom of the backlog'],
      ['top of Sprint 15', 'moved this in the order, to the top of Sprint 15'],
      ['bottom of Sprint 15', 'moved this in the order, to the bottom of Sprint 15'],
      ['somewhere new', 'moved this in the order, somewhere new'],
      [null, 'moved this in the order'],
    ])('says a move in the order with its place: %s', async (place, words) => {
      const { text } = await render([entry([rank(place)])]);
      expect(text('.line')).toEqual([words]);
    });

    it('draws the key of a place with the key atom, never broken inside', async () => {
      const { el } = await render([entry([rank('after FLT-512')])]);
      const key = el.querySelector('.line app-issue-key') as HTMLElement;
      expect([key.textContent?.replace(/\s+/g, ''), getComputedStyle(key).whiteSpace]).toEqual([
        'FLT-512',
        'nowrap',
      ]);
    });

    it('hides the rank line of an entry that moved the issue to another status (plan decision 12)', async () => {
      const moved = change(
        'transitioned',
        'status',
        'Reopened',
        'Code review',
        status('Reopened').id,
        status('Code review').id,
      );
      const { text } = await render([
        entry([moved, rank('after FLT-502')]),
        entry([rank('before FLT-530')], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
      ]);
      expect(text('.line')).toEqual([
        'moved this from Reopened to Code review',
        'moved this in the order, before FLT-530',
      ]);
    });

    it('says both rows of a move into a sprint at a place, sprint first, under one entry', async () => {
      const { text } = await render([
        entry([sprint(null, 'Sprint 15'), rank('bottom of Sprint 15')]),
      ]);
      expect(text('.line')).toEqual([
        'moved this to Sprint 15',
        'moved this in the order, to the bottom of Sprint 15',
      ]);
    });

    it('folds eight order moves by one person into one line with the last place, and keeps moves by two people or split by a comment apart', async () => {
      const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
      // Newest first, as history answers: eight moves by Anna K. within ten minutes, the newest to the top.
      const eight = [7, 6, 5, 4, 3, 2, 1, 0].map((n) => at(n, n));
      eight[0] = { ...eight[0]!, changes: [rank('top of the backlog')] };
      const folded = await render([...eight, entry([change('created', null)])]);
      const split = await render([
        at(3, 3),
        at(2, 2, { actor: PIOTR }),
        at(1, 1),
        entry([change('field_changed', 'title', 'A', 'B')], {
          requestId: '019aa0c0-0000-7000-8000-000000000799',
          occurredAt: '2026-11-20T09:00:30.000Z',
        }),
        at(0, 0),
      ]);
      expect([folded.text('.first .line'), split.text('.who')]).toEqual([
        ['moved this in the order, to the top of the backlog', 'created this issue'],
        ['Anna K.', 'Piotr', 'Anna K.', 'Anna K.', 'Anna K.'],
      ]);
    });
  });

  describe('comments among the changes', () => {
    const comment = (
      n: number,
      occurredAt: string,
      extra: Partial<Comment> = {},
    ): ActivityItem => ({
      type: 'comment',
      id: `019aa0c0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
      issueKey: 'DSP-14',
      author: ANNA_REF,
      occurredAt,
      via: 'web',
      clientName: null,
      body: `Comment ${n}`,
      version: 1,
      editedAt: null,
      deleted: null,
      health: null,
      ...extra,
    });

    it('draws a status update as one change line with its health, never as a comment, and a deleted one as its line (Ideas plan call 5)', async () => {
      const PIOTR_REF = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
      const { el, text } = await render([
        comment(1, '2026-11-19T11:00:00.000Z', { health: 'at_risk', body: 'Photos pile up.' }),
        comment(2, '2026-11-19T10:30:00.000Z', {
          health: 'on_track',
          body: '',
          via: 'mcp',
          clientName: 'Shift helper',
        }),
        comment(3, '2026-11-19T10:00:00.000Z', {
          health: 'off_track',
          body: '',
          deleted: { at: '2026-11-19T10:10:00.000Z', by: PIOTR_REF, via: 'web', clientName: null },
        }),
        comment(4, '2026-11-19T09:00:00.000Z'),
      ]);
      const rows = [...el.querySelectorAll('ol.wl-entries > li')];
      expect(rows.map((row) => row.hasAttribute('appCommentEntry'))).toEqual([
        false,
        false,
        false,
        true,
      ]);
      expect(text('ol.wl-entries > li:not([appCommentEntry]) .first')).toEqual([
        'Anna K. posted a status update: At risk web',
        'Anna K. posted a status update: On track over MCP · Shift helper',
        'Piotr deleted a status update web',
      ]);
      expect(text('.first .line .value')).toEqual(['At risk', 'On track']);
      // The sentence of an update is the stream's, never Activity's.
      expect(el.textContent).not.toContain('Photos pile up.');
      expect(rows.slice(0, 3).map((row) => row.getAttribute('tabindex'))).toEqual([
        '-1',
        '-1',
        '-1',
      ]);
    });

    it('draws comment rows and change rows as rows of the one list, in the stream’s order', async () => {
      const { el } = await render([
        comment(1, '2026-11-19T11:00:00.000Z'),
        entry([change('field_changed', 'title', 'A', 'B')]),
        comment(2, '2026-11-19T10:00:00.000Z'),
      ]);
      const rows = [...el.querySelectorAll('ol.wl-entries > li')];
      expect([
        el.querySelectorAll('ol').length - el.querySelectorAll('.prose ol').length,
        rows.map((row) => (row.hasAttribute('appCommentEntry') ? row.id : 'change')),
        rows.map((row) => row.getAttribute('tabindex')),
      ]).toEqual([
        1,
        [
          'comment-019aa0c0-0000-7000-8000-000000000901',
          'change',
          'comment-019aa0c0-0000-7000-8000-000000000902',
        ],
        ['-1', '-1', '-1'],
      ]);
    });

    it('gives each comment its link and passes Copy link’s answer and a time link’s click up', async () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
      });
      const fixture = TestBed.createComponent(ActivityList);
      fixture.componentRef.setInput('items', [comment(1, '2026-11-19T11:00:00.000Z')]);
      fixture.componentRef.setInput('statuses', FLEET.statuses);
      fixture.componentRef.setInput(
        'link',
        (id: string) => `https://wilco.example/issues/DSP-14#comment-${id}`,
      );
      const followed: string[] = [];
      fixture.componentInstance.follow.subscribe((id) => followed.push(id));
      await fixture.whenStable();
      const link = (fixture.nativeElement as HTMLElement).querySelector(
        'a.when',
      ) as HTMLAnchorElement;
      link.click();
      expect([link.getAttribute('href'), followed]).toEqual([
        'https://wilco.example/issues/DSP-14#comment-019aa0c0-0000-7000-8000-000000000901',
        ['019aa0c0-0000-7000-8000-000000000901'],
      ]);
    });

    it('keeps two order moves apart when a comment stands between them, and folds them without it', async () => {
      const move = (n: number, minute: number) =>
        entry([change('field_changed', 'rank', null, `after FLT-5${n}`)], {
          requestId: `019aa0c0-0000-7000-8000-0000000008${n}0`,
          occurredAt: `2026-11-20T09:0${minute}:00.000Z`,
        });
      const between = comment(1, '2026-11-20T09:01:30.000Z');
      const split = await render([move(2, 2), between, move(1, 1)]);
      const folded = await render([move(2, 2), move(1, 1)]);
      expect([
        split.el.querySelectorAll('ol.wl-entries > li').length,
        folded.el.querySelectorAll('ol.wl-entries > li').length,
      ]).toEqual([3, 1]);
    });
  });
  describe('files', () => {
    it.each([
      [
        change(
          'attachment_added',
          null,
          null,
          'pad-after-fix.png',
          null,
          '019ad2c0-0000-7000-8000-000000000001',
        ),
        'added pad-after-fix.png',
      ],
      [
        change(
          'attachment_removed',
          null,
          'pad-sizes.csv',
          null,
          '019ad2c0-0000-7000-8000-000000000002',
        ),
        'removed pad-sizes.csv',
      ],
    ])('says %j as %j, the name plain text', async (one, line) => {
      const { el, text } = await render([entry([one])]);
      expect([text('.line'), el.querySelectorAll('.line a').length]).toEqual([[line], 0]);
    });
  });
  describe('links', () => {
    const DPF_41 = { key: 'DPF-41', title: 'Scanner drops reads at the loading bay' };
    const linked = (
      kind: 'link_added' | 'link_removed',
      as: NonNullable<HistoryChange['link']>['as'],
      issue = DPF_41,
    ): HistoryChange => ({ ...change(kind, null), link: { as, issue } });
    it.each([
      [linked('link_added', 'blocked_by'), 'linked this issue: blocked by DPF-41'],
      [linked('link_added', 'blocks'), 'linked this issue: blocks DPF-41'],
      [linked('link_added', 'duplicates'), 'linked this issue: duplicates DPF-41'],
      [linked('link_added', 'duplicated_by'), 'linked this issue: is duplicated by DPF-41'],
      [linked('link_added', 'relates'), 'linked this issue: relates to DPF-41'],
      [linked('link_removed', 'blocked_by'), 'removed a link: blocked by DPF-41'],
      [linked('link_removed', 'blocks'), 'removed a link: blocks DPF-41'],
      [linked('link_removed', 'duplicates'), 'removed a link: duplicates DPF-41'],
      [linked('link_removed', 'duplicated_by'), 'removed a link: is duplicated by DPF-41'],
      [linked('link_removed', 'relates'), 'removed a link: relates to DPF-41'],
      // The Ideas board's wordings (Ideas design, "The delivers link"), as MCP's history says them.
      [linked('link_added', 'delivers'), 'linked this issue: delivers the idea DPF-41'],
      [linked('link_added', 'delivered_by'), 'linked this issue: is delivered by DPF-41'],
      [linked('link_removed', 'delivers'), 'removed a link: delivers the idea DPF-41'],
      [linked('link_removed', 'delivered_by'), 'removed a link: is delivered by DPF-41'],
    ])('says %j as %j', async (one, line) => {
      expect((await render([entry([one])])).text('.line')).toEqual([line]);
    });

    it('says one link from each end: blocked by on one issue, blocks on the other, over MCP with the client', async () => {
      const shown = async (one: HistoryChange) => {
        const { text } = await render([entry([one], { via: 'mcp', clientName: 'Shift helper' })]);
        return [text('.line'), text('.via')];
      };
      expect([
        await shown(linked('link_added', 'blocked_by', DPF_41)),
        await shown(
          linked('link_added', 'blocks', { key: 'DSP-214', title: 'Crew app loses the route' }),
        ),
      ]).toEqual([
        [['linked this issue: blocked by DPF-41'], ['over MCP · Shift helper']],
        [['linked this issue: blocks DSP-214'], ['over MCP · Shift helper']],
      ]);
    });

    it("links the other issue's key to its page, its title on hover", async () => {
      const { el } = await render([entry([linked('link_removed', 'relates')])]);
      const link = el.querySelector<HTMLAnchorElement>('.line a') as HTMLAnchorElement;
      expect([link.textContent?.trim(), link.getAttribute('href'), link.title]).toEqual([
        'DPF-41',
        '/issues/DPF-41',
        'Scanner drops reads at the loading bay',
      ]);
    });

    // Issue preview plan, task 4a.2: a key in Activity is a reading place of its own, in no list, so it never walks.
    it('marks the other issue’s key as a reading place, outside any walked list', async () => {
      const { el } = await render([entry([linked('link_added', 'blocks')])]);
      const link = el.querySelector<HTMLAnchorElement>('.line a')!;
      expect([link.dataset['peek'], link.closest('[data-peek-list]')]).toEqual(['DPF-41', null]);
    });

    it('draws the key in the issue key look at the sentence size, as the order sentence does, not as a text link', async () => {
      const { el } = await render([entry([linked('link_added', 'blocks')])]);
      const link = el.querySelector<HTMLAnchorElement>('.line a') as HTMLAnchorElement;
      const key = link.querySelector('app-issue-key');
      expect([key?.getAttribute('data-size'), link.classList.contains('wl-link')]).toEqual([
        'sm',
        false,
      ]);
    });
  });
});
