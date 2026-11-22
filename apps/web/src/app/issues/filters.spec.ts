import {
  canonicalFilters,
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
    });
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
  const only = (patch: Partial<typeof NO_FILTERS>) => ({ ...NO_FILTERS, ...patch });

  it('matches an issue on status, type, priority, assignee (me, none, an id) and text, and never on a label', () => {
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
    ]);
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
    ]);
  });
});
