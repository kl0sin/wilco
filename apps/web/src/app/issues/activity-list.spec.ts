import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { HistoryChange, HistoryEntry } from '@wilco/contracts';
import { ANNA } from '../session/testing';
import { ActivityList } from './activity-list';
import { FLEET, status } from './testing';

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

async function render(entries: HistoryEntry[]) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(ActivityList);
  fixture.componentRef.setInput('entries', entries);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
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
});
