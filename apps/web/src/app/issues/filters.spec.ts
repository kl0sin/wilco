import {
  canonicalFilters,
  filterPairs,
  filterParams,
  filtersKey,
  hasFilters,
  matches,
  NO_FILTERS,
  parseFilters,
  summary,
} from './filters';
import { fleetIssue, listItem, status, type } from './testing';

const url = (query: string) => {
  const search = new URLSearchParams(query);
  return { getAll: (name: string) => search.getAll(name) };
};
const ANNA = '019aa0c0-0000-7000-8000-000000000001';
const PIOTR = '019aa0c0-0000-7000-8000-000000000002';

describe('parseFilters and filterParams', () => {
  it('reads repeated keys, trims, sorts and deduplicates without project data', () => {
    expect(
      parseFilters(
        url(
          `status=Code%20review&status=%20In%20progress&status=code%20REVIEW&assignee=${ANNA}&assignee=none&assignee=me&priority=low&priority=highest&text=%20sso%20`,
        ),
      ),
    ).toEqual({
      text: 'sso',
      status: ['Code review', 'In progress'],
      type: [],
      assignee: ['me', 'none', ANNA],
      priority: ['highest', 'low'],
      label: [],
      epic: [],
      sprint: [],
      customer: [],
    });
  });

  it('reads the epic filter: keys upper-cased, "none" first, then keys by number, after the label and before the sprint, at most 20', () => {
    expect(
      parseFilters(url('epic=flt-212&epic=none&epic=FLT-180&epic=FLT-9&epic=flt-180')).epic,
    ).toEqual(['none', 'FLT-9', 'FLT-180', 'FLT-212']);
    for (const bad of ['', 'Billing export', '180', 'FLT-', 'NONE-1-2']) {
      expect(parseFilters(url(`epic=${bad}`)).epic).toEqual([]);
    }
    // The address's key is `epic`; a `parent` key is not a filter of the web's.
    expect(parseFilters(url('parent=FLT-180')).epic).toEqual([]);
    const many = Array.from({ length: 25 }, (_, i) => `epic=FLT-${i + 1}`).join('&');
    expect(parseFilters(url(many)).epic.length).toBe(20);
    const filters = parseFilters(url('sprint=14&epic=FLT-180&label=b'));
    expect(Object.entries(filterParams(filters)).filter(([, v]) => v !== null)).toEqual([
      ['label', ['b']],
      ['epic', ['FLT-180']],
      ['sprint', ['14']],
    ]);
    expect(hasFilters(parseFilters(url('epic=none')))).toBe(true);
  });

  it('reads one sprint, the backlog or a number, last in the address', () => {
    expect(parseFilters(url('sprint=14')).sprint).toEqual(['14']);
    expect(parseFilters(url('sprint=%20backlog%20')).sprint).toEqual(['backlog']);
    expect(parseFilters(url('sprint=14&sprint=backlog&sprint=3')).sprint).toEqual(['backlog']);
    expect(parseFilters(url('sprint=14&sprint=3')).sprint).toEqual(['3']);
    for (const bad of ['0', '014', 'Sprint%2014', 'current', '']) {
      expect(parseFilters(url(`sprint=${bad}`)).sprint).toEqual([]);
    }
    const filters = parseFilters(url('sprint=14&label=b&text=a'));
    expect(Object.entries(filterParams(filters)).filter(([, v]) => v !== null)).toEqual([
      ['text', 'a'],
      ['label', ['b']],
      ['sprint', ['14']],
    ]);
    expect(hasFilters(parseFilters(url('sprint=backlog')))).toBe(true);
  });

  it('answers the filters as the address will hold them once written', () => {
    expect(
      canonicalFilters({
        ...NO_FILTERS,
        status: ['In progress', 'To do', 'to DO'],
        assignee: [PIOTR, 'me'],
        priority: ['low', 'highest'],
      }),
    ).toEqual({
      ...NO_FILTERS,
      status: ['In progress', 'To do'],
      assignee: ['me', PIOTR],
      priority: ['highest', 'low'],
    });
  });

  it('drops malformed values and caps each key at 20', () => {
    const many = Array.from({ length: 25 }, (_, i) => `label=l${String(i).padStart(2, '0')}`).join(
      '&',
    );
    const parsed = parseFilters(
      url(
        `priority=urgent&assignee=ME&assignee=not-a-uuid&text=${'x'.repeat(101)}&status=&${many}`,
      ),
    );
    expect([
      parsed.priority,
      parsed.assignee,
      parsed.text,
      parsed.status,
      parsed.label.length,
    ]).toEqual([[], [], null, [], 20]);
  });

  it('round-trips to one canonical address, key order text first, defaults left out', () => {
    const filters = parseFilters(url('label=b&type=Bug&text=a&status=Done'));
    expect(Object.entries(filterParams(filters)).filter(([, v]) => v !== null)).toEqual([
      ['text', 'a'],
      ['status', ['Done']],
      ['type', ['Bug']],
      ['label', ['b']],
    ]);
    expect(filtersKey(parseFilters(url('type=Bug&text=a&status=Done&label=b')))).toBe(
      filtersKey(filters),
    );
    expect([hasFilters(NO_FILTERS), hasFilters(filters)]).toEqual([false, true]);
  });
});

describe('matches', () => {
  const bug = listItem(
    fleetIssue({
      title: 'Sign-in loop with single sign-on',
      type: type('Bug'),
      status: status('To do'),
      priority: 'high',
      assignee: { id: ANNA, name: 'Anna K.', image: null },
    }),
  );
  const nobody = { ...bug, assignee: null };
  const OFFLINE = {
    key: 'FLT-180',
    title: 'Driver app works offline in tunnels and car parks',
    color: 'violet',
  } as const;
  const inEpic = { ...bug, parent: OFFLINE };
  const epic = listItem(fleetIssue({ type: type('Epic'), epicColor: 'plum' }));
  const only = (patch: Partial<typeof NO_FILTERS>) => ({ ...NO_FILTERS, ...patch });

  it('matches an issue on status, type, priority, assignee (me, none, an id) and text, and never on a label or a sprint (the page reads the list again)', () => {
    expect([
      matches(bug, NO_FILTERS, ANNA),
      matches(bug, only({ status: ['to DO'] }), ANNA),
      matches(bug, only({ status: ['Done'] }), ANNA),
      matches(bug, only({ type: ['Task', 'bug'] }), ANNA),
      matches(bug, only({ priority: ['low'] }), ANNA),
      matches(bug, only({ assignee: ['me'] }), ANNA),
      matches(bug, only({ assignee: ['me'] }), PIOTR),
      matches(bug, only({ assignee: [PIOTR, ANNA] }), PIOTR),
      matches(nobody, only({ assignee: ['none'] }), ANNA),
      matches(bug, only({ assignee: ['none'] }), ANNA),
      matches(bug, only({ text: 'LOOP' }), ANNA),
      matches(bug, only({ text: 'flt-4' }), ANNA),
      matches(bug, only({ text: '449' }), ANNA),
      matches(bug, only({ label: ['auth'] }), ANNA),
      matches(bug, only({ sprint: ['backlog'] }), ANNA),
    ]).toEqual([
      true,
      true,
      false,
      true,
      false,
      true,
      false,
      true,
      true,
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it('matches a created issue on its epic: in the epic filtered, without one under "none", never an epic itself', () => {
    expect([
      matches(inEpic, only({ epic: ['FLT-180'] }), ANNA),
      matches(inEpic, only({ epic: ['flt-180'] }), ANNA),
      matches(inEpic, only({ epic: ['FLT-212'] }), ANNA),
      matches(inEpic, only({ epic: ['FLT-212', 'FLT-180'] }), ANNA),
      matches(inEpic, only({ epic: ['none'] }), ANNA),
      matches(bug, only({ epic: ['none'] }), ANNA),
      matches(bug, only({ epic: ['FLT-180'] }), ANNA),
      matches(bug, only({ epic: ['none', 'FLT-180'] }), ANNA),
      matches(epic, only({ epic: ['none'] }), ANNA),
      matches(epic, only({ epic: ['FLT-180'] }), ANNA),
      matches(epic, NO_FILTERS, ANNA),
    ]).toEqual([true, true, false, true, false, true, false, true, false, false, true]);
  });
});

describe('summary', () => {
  const names: Record<string, string> = { [PIOTR]: 'Piotr' };
  const nameOf = (id: string) => names[id] ?? null;
  const say = (query: string) => summary(parseFilters(url(query)), nameOf);

  it('says what the list shows in one whole sentence, never a total', () => {
    expect([
      say(''),
      say('assignee=me'),
      say('assignee=none'),
      say(`assignee=${PIOTR}`),
      say(`assignee=${ANNA}`),
      say('label=legacy-sync'),
      say('text=%20tachograph%20'),
      say('status=Done'),
      say('assignee=me&type=Bug'),
      say('text=sso&label=auth'),
      say('sprint=backlog'),
    ]).toEqual([
      'Showing all issues.',
      'Showing issues assigned to you.',
      'Showing issues nobody is assigned to.',
      'Showing issues assigned to Piotr.',
      'Showing issues matching your filters.',
      'Showing issues labelled legacy-sync.',
      'Showing issues matching “tachograph”.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
    ]);
  });

  it('names the epics shown: one, several, none, and falls back while a name is unknown or other filters are on', () => {
    const epics: Record<string, string> = {
      'FLT-180': 'Driver app works offline',
      'FLT-193': 'Billing export',
    };
    const of = (query: string) =>
      summary(parseFilters(url(query)), nameOf, (key) => epics[key] ?? null);
    expect([
      of('epic=FLT-180'),
      of('epic=none'),
      of('epic=FLT-193&epic=FLT-180'),
      of('epic=FLT-999'),
      of('epic=none&epic=FLT-180'),
      of('epic=FLT-180&label=auth'),
      of('epic=FLT-180&text=sync'),
      say('epic=FLT-180'),
    ]).toEqual([
      'Showing the issues of Driver app works offline.',
      'Showing issues without an epic.',
      'Showing the issues of Driver app works offline, Billing export.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
      'Showing issues matching your filters.',
    ]);
  });
});

describe('the From customers filter', () => {
  it('round-trips customer=1 last in the address, one value at most, dropping anything else', () => {
    const filters = parseFilters(url('customer=1&customer=1&status=Done'));
    expect(filters.customer).toEqual(['1']);
    expect(new URLSearchParams(filterPairs(filters)).toString()).toBe('status=Done&customer=1');
    expect(parseFilters(url('customer=yes')).customer).toEqual([]);
    expect(summary({ ...NO_FILTERS, customer: ['1'] }, () => null)).toBe(
      'Showing issues raised by customers.',
    );
  });

  it('matches only a request', () => {
    const team = listItem(fleetIssue());
    const request = {
      ...team,
      customer: { company: 'Northwind', state: 'with_team' as const, clock: null },
    };
    const only = { ...NO_FILTERS, customer: ['1'] };
    expect([matches(team, only, null), matches(request, only, null)]).toEqual([false, true]);
  });
});
