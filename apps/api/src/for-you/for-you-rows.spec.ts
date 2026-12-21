import { type ForYouAct, forYouSchema } from '@wilco/contracts';
import * as z from 'zod/mini';
import { describe, expect, it } from 'vitest';
import { type ActRow, fold, quoteOf } from './for-you-rows.js';

const PIOTR = '019aa0c0-0000-7000-8000-000000000a02';
const ANNA = '019aa0c0-0000-7000-8000-000000000a01';
const COMMENT = '019aa0c0-0000-7000-8000-0000000000c1';

let serial = 0;
const act = (over: Partial<ActRow> = {}): ActRow => ({
  row_id: '019aa0c0-0000-7000-8000-000000000101',
  part: 'needs',
  n: 1,
  row_at: new Date('2026-11-30T08:52:00Z'),
  row_opened: false,
  pending: null,
  moved_to: null,
  event_id: String(++serial),
  kind: 'commented',
  at: new Date(Date.UTC(2026, 10, 30, 8, serial % 60)),
  via_mcp: false,
  via_portal: false,
  field_key: null,
  new_display: null,
  old_display: null,
  health: null,
  actor_id: PIOTR,
  actor_name: 'Piotr',
  actor_image: null,
  new_v: null,
  new_name: null,
  new_image: null,
  old_v: null,
  old_name: null,
  old_image: null,
  custom_name: null,
  comment_id: null,
  body: null,
  on_key: 'DSP-221',
  on_project_id: '019aa0c0-0000-7000-8000-000000000201',
  on_visibility: 'organisation',
  project_key: 'DSP',
  project_id: '019aa0c0-0000-7000-8000-000000000201',
  visibility: 'organisation',
  project_kind: 'delivery',
  key: 'DSP-221',
  title: 'Route sheet prints the old depot',
  type_name: 'Bug',
  type_icon: 'bug',
  status_name: 'Review',
  status_color: 'lavender',
  status_category: 'in_progress',
  customer: null,
  after: null,
  late_target: null,
  ...over,
});

const answer = (rows: ActRow[], cap: number | null = 100) => {
  const folded = { readAt: '2026-11-30T09:00:00.000Z', look: null, ...fold(rows, cap, ANNA) };
  expect(z.safeParse(forYouSchema, folded).success).toBe(true);
  return folded;
};

describe('fold', () => {
  it('makes one row per issue, its acts oldest first, in the order the read gave', () => {
    const other = '019aa0c0-0000-7000-8000-000000000102';
    const { needs, follow } = answer([
      act({ kind: 'moved', new_display: 'Review' }),
      act({ kind: 'commented', comment_id: COMMENT, body: 'Can you read it?' }),
      act({ row_id: other, part: 'follow', key: 'DSP-230', kind: 'created' }),
    ]);
    expect(needs).toHaveLength(1);
    expect(needs[0]?.acts.map((a) => [a.kind, a.status])).toEqual([
      ['moved', 'Review'],
      ['commented', undefined],
    ]);
    expect(needs[0]?.quote).toEqual({ commentId: COMMENT, text: 'Can you read it?' });
    expect(follow.map((item) => item.issue.key)).toEqual(['DSP-230']);
  });

  it('keeps at most twelve acts, the newest, and says there were more', () => {
    const rows = Array.from({ length: 14 }, (_, n) =>
      act({ kind: 'changed', field_key: 'priority', new_display: `P${n}` }),
    );
    const [item] = answer(rows).needs;
    expect(item?.acts).toHaveLength(12);
    expect(item?.acts[0]?.value).toBe('P2');
    expect(item?.more).toBe(true);
  });

  it('leaves out the rows past the cap and says older moves exist, per part', () => {
    const rows = [1, 2, 3].map((n) =>
      act({ row_id: `019aa0c0-0000-7000-8000-00000000010${n}`, key: `DSP-${n}`, n }),
    );
    const folded = answer(rows, 2);
    expect(folded.needs.map((item) => item.issue.key)).toEqual(['DSP-1', 'DSP-2']);
    expect(folded.older).toEqual({ needs: true, follow: false });
    expect(answer(rows, null).needs).toHaveLength(3);
  });

  it('names people, keys and fields as the acts need them', () => {
    const [item] = answer([
      act({
        kind: 'took_off_you',
        field_key: 'assignee',
        old_v: ANNA,
        new_v: PIOTR,
        new_name: 'Piotr',
      }),
      act({ kind: 'changed', field_key: 'assignee', new_v: null, old_v: PIOTR, old_name: 'Piotr' }),
      act({
        kind: 'changed',
        field_key: '019aa0c0-0000-7000-8000-0000000000f1',
        custom_name: 'Reviewer',
      }),
      act({ kind: 'changed', field_key: 'sprint', new_display: null, old_display: 'Sprint 14' }),
      act({ kind: 'blocker_closed', on_key: 'DSP-219' }),
      act({ kind: 'health', health: 'at_risk', comment_id: COMMENT, body: '' }),
      act({ kind: 'took', via_mcp: true, actor_id: ANNA, actor_name: 'Anna K.' }),
    ]).needs;
    const withoutTime = (act: ForYouAct) => {
      const { at, actor, ...rest } = act;
      expect([typeof at, actor === null || typeof actor.name]).toEqual(['string', 'string']);
      return rest;
    };
    expect(item?.acts.map(withoutTime)).toEqual([
      { kind: 'took_off_you', viaMcp: false, person: { id: PIOTR, name: 'Piotr', image: null } },
      {
        kind: 'changed',
        viaMcp: false,
        field: 'assignee',
        value: null,
        person: { id: PIOTR, name: 'Piotr', image: null },
      },
      { kind: 'changed', viaMcp: false, field: 'custom', value: 'Reviewer' },
      { kind: 'changed', viaMcp: false, field: 'sprint', value: null, was: 'Sprint 14' },
      { kind: 'blocker_closed', viaMcp: false, blocker: { key: 'DSP-219' } },
      { kind: 'health', viaMcp: false, health: 'at_risk' },
      { kind: 'took', viaMcp: true },
    ]);
    // An update with no text gives no quote.
    expect(item?.quote).toBeNull();
  });
});

describe('fold, mentions', () => {
  it('says the newest mention that still waits, and the status a mention with a move named', () => {
    const [item] = answer([
      act({ kind: 'mentioned', comment_id: COMMENT, body: 'x', pending: false }),
      act({
        kind: 'mentioned',
        comment_id: COMMENT,
        body: `[@Anna K.](mention:user/${ANNA}), can you read it?`,
        pending: true,
        moved_to: 'Review',
      }),
    ]).needs;
    expect(item?.waits).toEqual({
      since: item?.acts[1]?.at,
      by: { id: PIOTR, name: 'Piotr', image: null },
      commentId: COMMENT,
    });
    expect(item?.acts.map((a) => [a.kind, a.status])).toEqual([
      ['mentioned', undefined],
      ['mentioned', 'Review'],
    ]);
    // The reader's own leading mention is dropped from the quote.
    expect(item?.quote?.text).toBe('can you read it?');
    expect(answer([act({ kind: 'mentioned', pending: false })]).needs[0]?.waits).toBeNull();
  });
});

describe('quoteOf', () => {
  it('drops a leading mention of the reader only, and draws another as its words', () => {
    const other = `[@Piotr](mention:user/${PIOTR})`;
    expect(quoteOf(`[@Anna K.](mention:user/${ANNA}): ask ${other}`, ANNA)).toBe('ask @Piotr');
    expect(quoteOf(`${other} ask`, ANNA)).toBe('@Piotr ask');
  });

  it('draws another person’s mention with their current name, and the stored words for anyone not a reader now', () => {
    const names = new Map([[PIOTR, 'Piotr N.']]);
    expect(quoteOf(`ask [@Piotr](mention:user/${PIOTR}) first`, ANNA, names)).toBe(
      'ask @Piotr N. first',
    );
    expect(quoteOf(`ask [@Tom R.](mention:user/${ANNA.replace(/.$/, 'f')})`, ANNA, names)).toBe(
      'ask @Tom R.',
    );
  });

  it('drops the Markdown marks and keeps the words', () => {
    expect(
      quoteOf(
        '## Plan\n\n**Can** you _read_ `route_sheet` and [the note](https://example.com)?\n\n- one\n> two',
      ),
    ).toBe('Plan Can you read route_sheet and the note? one two');
  });

  it('reads an escaped character as itself, never as a mark, and code as written (flow scan 2026-12-18)', () => {
    const names = new Map([[PIOTR, 'Maja W.']]);
    // The editor escapes the brackets of "[power]"; the quote showed "\[power\]".
    expect(
      quoteOf(`\\[power\\] [@Maja W.](mention:user/${PIOTR}) could you check it?`, ANNA, names),
    ).toBe('[power] @Maja W. could you check it?');
    expect(quoteOf('Use \\*only\\* the \\_main\\_ gate, not \\#3 or a \\\\ b')).toBe(
      'Use *only* the _main_ gate, not #3 or a \\ b',
    );
    expect(quoteOf('Run `a\\*b **c**` first,\\\nthen \\`not code\\`')).toBe(
      'Run a\\*b **c** first, then `not code`',
    );
    // A name is words too: its marks are not taken for emphasis.
    expect(quoteOf(`ask [@x](mention:user/${PIOTR}) now`, ANNA, new Map([[PIOTR, '_Ola_']]))).toBe(
      'ask @_Ola_ now',
    );
    // The editor writes & < > outside code as entities, and code as typed: each reads as its character, once (review 2026-12-18).
    expect(
      quoteOf('a &lt; b &amp; c &gt; d, R&amp;D, &quot;x&quot; &#39;y&#39; &#x2192; &#8212;'),
    ).toBe('a < b & c > d, R&D, "x" \'y\' → —');
    expect(quoteOf('&amp;lt; is written, `&amp;` in code, &amp;*not* a mark')).toBe(
      '&lt; is written, &amp; in code, &not a mark',
    );
  });

  it('cuts at 280 characters at a word, with an ellipsis', () => {
    const quote = quoteOf(`${'word '.repeat(70)}tail`);
    expect(quote.length).toBeLessThanOrEqual(281);
    expect(quote.endsWith('word…')).toBe(true);
    expect(quoteOf('short')).toBe('short');
  });
});
