import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { HistoryChange, HistoryEntry, ProjectField } from '@wilco/contracts';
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
const entry = (changes: HistoryChange[], extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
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

async function render(entries: HistoryEntry[], fields: readonly ProjectField[] = []) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(ActivityList);
  fixture.componentRef.setInput('entries', entries);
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
  it('rings the System’s rounded-square face with a rounded square, and a person’s round face with a circle', async () => {
    const { el } = await render([
      entry([change('created', null)], { actor: null, via: 'automation' }),
      entry([change('created', null)], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
    ]);
    expect(
      [...el.querySelectorAll('li > .face')].map((face) => [
        face.classList.contains('rule'),
        getComputedStyle(face).borderRadius === '26%',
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
  it('draws the System with the rule face and every person with a decorative face', async () => {
    const { el } = await render([
      entry([change('created', null)], { actor: null, via: 'automation' }),
      entry([change('created', null)], { requestId: '019aa0c0-0000-7000-8000-000000000601' }),
    ]);
    expect(
      [...el.querySelectorAll('li > .face app-face')].map((face) => [
        face.getAttribute('aria-hidden'),
        face.querySelector('svg')?.getAttribute('data-face') === 'rule',
      ]),
    ).toEqual([
      ['true', true],
      ['true', false],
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
  it('names nobody as System, and draws a status it no longer knows as to do', async () => {
    const gone = '019aa0c0-0000-7000-8000-000000000399';
    const { el, text } = await render([
      entry([change('transitioned', 'status', 'Triage', 'To do', gone, status('To do').id)], {
        actor: null,
        via: 'automation',
      }),
    ]);
    expect([text('.who'), text('.line')]).toEqual([
      ['System'],
      ['moved this from Triage to To do'],
    ]);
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
});
