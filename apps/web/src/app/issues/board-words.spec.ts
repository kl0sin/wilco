import type { LastChange } from '@wilco/contracts';
import { moveMessage } from './board-messages';
import { actorName, copyLine, lastChangeWords } from './board-words';
import { PEOPLE } from './testing';

const change = (overrides: Partial<LastChange>): LastChange => ({
  kind: 'field_changed',
  field: null,
  newDisplay: null,
  actor: PEOPLE.anna,
  via: 'web',
  clientName: null,
  at: '2026-11-23T06:00:00.000Z',
  ...overrides,
});

describe('lastChangeWords', () => {
  it('says a customer’s acts as the portal’s (review I4)', () => {
    expect(lastChangeWords(change({ kind: 'created', via: 'portal' }))).toBe(
      'raised it in the portal',
    );
    expect(lastChangeWords(change({ kind: 'commented', via: 'portal' }))).toBe(
      'wrote in the portal',
    );
  });

  it('words a move, a creation and each field as the activity does, shortened', () => {
    const cases: [Partial<LastChange>, string][] = [
      [
        { kind: 'transitioned', field: 'status', newDisplay: 'Code review' },
        'moved this to Code review',
      ],
      [{ kind: 'created' }, 'created this'],
      [{ kind: 'restored' }, 'restored this'],
      [{ field: 'title', newDisplay: 'A new title' }, 'changed the title'],
      [{ field: 'description' }, 'changed the description'],
      [{ field: 'type', newDisplay: 'Bug' }, 'changed the type'],
      [{ field: 'priority', newDisplay: 'High' }, 'changed the priority'],
      [{ field: 'size', newDisplay: 'M' }, 'set the size'],
      [{ field: 'size', newDisplay: null }, 'cleared the size'],
      [{ field: 'labels', newDisplay: 'auth' }, 'changed the labels'],
      [{ field: 'resolution', newDisplay: "Won't do" }, "set the resolution to Won't do"],
      [{ field: 'resolution', newDisplay: null }, 'cleared the resolution'],
      [{ field: 'sprint', newDisplay: 'Sprint 15' }, 'moved this to Sprint 15'],
      [{ field: 'sprint', newDisplay: null }, 'moved this to the backlog'],
      [{ field: 'release', newDisplay: '2.6' }, 'moved this to 2.6'],
      [{ field: 'release', newDisplay: null }, 'took this out of its release'],
      // Epics plan task 2.9: a parent change and a colour change, never "changed a field".
      [{ field: 'parent', newDisplay: 'FLT-180' }, 'put this in FLT-180'],
      [{ field: 'parent', newDisplay: null }, 'took this out of its epic'],
      [{ field: 'color', newDisplay: 'indigo' }, 'changed the colour'],
      [{ field: '019aa0c0-0000-7000-8000-000000000701' }, 'changed a field'],
    ];
    for (const [overrides, words] of cases) expect(lastChangeWords(change(overrides))).toBe(words);
  });

  it('says assigned or unassigned from whether the card has an assignee now', () => {
    expect(lastChangeWords(change({ field: 'assignee' }), true)).toBe('assigned this');
    expect(lastChangeWords(change({ field: 'assignee' }), false)).toBe('unassigned this');
  });

  it('words a kind it does not know as "changed this"', () => {
    expect(lastChangeWords(change({ kind: 'commented' }))).toBe('changed this');
  });
});

describe('actorName and copyLine', () => {
  it('names the person, or wilco for the system', () => {
    expect(actorName(change({}))).toBe('Anna K.');
    expect(actorName(change({ actor: null }))).toBe('wilco');
  });

  it('copies the line for the assistant exactly', () => {
    expect(copyLine('FLT-501')).toBe(
      'Start FLT-501 in wilco: call start_issue with key FLT-501, then work from its brief.',
    );
  });
});

describe('moveMessage', () => {
  it('says each refusal in its own words, naming the card and the statuses', () => {
    const card = { key: 'FLT-449' };
    const say = (reason: Parameters<typeof moveMessage>[0]) =>
      moveMessage(reason, card, { name: 'In QA' }, { name: 'Reopened' });
    expect(say('changed')).toBe('Somebody moved FLT-449 meanwhile. The board was loaded again.');
    expect(say('not_allowed')).toBe(
      'Moving FLT-449 to In QA is not allowed from Reopened. The board was loaded again.',
    );
    expect(say('anchor')).toBe('The board changed meanwhile. It was loaded again.');
    expect(say('forbidden')).toBe('You can no longer move cards in this project.');
    expect(say('archived')).toBe('This project is archived. Its board is read-only.');
    expect(say('not_saved')).toBe('Your move was not saved. Try again.');
  });
});
