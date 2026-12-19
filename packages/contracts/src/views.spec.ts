import { describe, expect, it } from 'vitest';
import {
  changeViewSchema,
  createViewSchema,
  FILTER_VALUES_CAP,
  reorderViewsSchema,
  VIEW_KEYS,
  viewQuerySchema,
} from './index.js';

const ID = '019aa0c0-0000-7000-8000-000000000001';
const parse = (page: Parameters<typeof viewQuerySchema>[0], query: string) =>
  viewQuerySchema(page).safeParse(query);

describe('saved views', () => {
  it('names each page its own keys, in the address order', () => {
    expect(VIEW_KEYS).toEqual({
      issues: ['status', 'type', 'assignee', 'priority', 'label', 'epic', 'sprint', 'customer'],
      backlog: ['type', 'assignee', 'priority', 'label', 'epic', 'customer'],
      board: ['type', 'assignee', 'priority', 'label', 'epic', 'scope', 'customer'],
      ideas: ['health', 'owner', 'stage'],
    });
  });

  it("keeps customers' requests only as customer=1, once", () => {
    expect(parse('board', 'customer=1&type=Bug').data).toBe('type=Bug&customer=1');
    expect(parse('issues', 'customer=2').success).toBe(false);
    expect(parse('issues', 'customer=1&customer=1').success).toBe(false);
    expect(parse('ideas', 'customer=1').success).toBe(false);
  });

  it('keeps a query in the page key order, as URLSearchParams writes it', () => {
    expect(parse('board', 'scope=sprint&label=customer reported&type=Bug').data).toBe(
      'type=Bug&label=customer+reported&scope=sprint',
    );
    expect(parse('issues', 'sprint=14&status=To+do&assignee=me').data).toBe(
      'status=To+do&assignee=me&sprint=14',
    );
    expect(parse('ideas', `f-${ID}=${ID}&stage=Now&health=at_risk`).data).toBe(
      `health=at_risk&stage=Now&f-${ID}=${ID}`,
    );
  });

  it('keeps a well-formed value that names nothing: a view never widens', () => {
    expect(parse('board', 'label=old-android').data).toBe('label=old-android');
    expect(parse('issues', 'status=Gone&epic=DSP-999').data).toBe('status=Gone&epic=DSP-999');
  });

  it('refuses an unknown key, a key of another page and every transient key', () => {
    for (const query of [
      'colour=red',
      'status=Done',
      'sprint=3',
      'text=pump',
      'peek=DSP-1',
      'changed=1',
      'view=x',
      'tab=brief',
    ])
      expect(parse('board', query).success, query).toBe(false);
    expect(parse('issues', 'scope=open').success).toBe(false);
    // Beside a key it keeps, an unknown key is still refused, never dropped.
    expect(parse('board', 'type=Bug&text=x').success).toBe(false);
    expect(parse('backlog', 'status=Done').success).toBe(false);
    expect(parse('ideas', 'label=x').success).toBe(false);
  });

  it('refuses a malformed value, never dropping it', () => {
    for (const query of [
      'priority=urgent',
      'assignee=somebody',
      'epic=not a key',
      'scope=all',
      'label=',
    ])
      expect(parse('board', query).success, query).toBe(false);
    expect(parse('issues', 'sprint=0').success).toBe(false);
    expect(parse('issues', 'sprint=1&sprint=2').success).toBe(false);
    expect(parse('ideas', 'health=fine').success).toBe(false);
    expect(parse('ideas', 'f-nope=x').success).toBe(false);
    expect(parse('ideas', `f-${ID}=not-an-id`).success).toBe(false);
  });

  it('refuses a key over the cap and a query with no value', () => {
    const many = Array.from({ length: FILTER_VALUES_CAP + 1 }, (_, i) => `label=l${i}`).join('&');
    expect(parse('board', many).success).toBe(false);
    expect(parse('board', '').success).toBe(false);
    expect(parse('board', 'scope=sprint').success).toBe(true);
  });

  it('takes a name of one to sixty characters, trimmed', () => {
    expect(createViewSchema.parse({ page: 'board', name: '  Bugs ', query: 'type=Bug' }).name).toBe(
      'Bugs',
    );
    expect(
      createViewSchema.safeParse({ page: 'board', name: ' ', query: 'type=Bug' }).success,
    ).toBe(false);
    expect(
      createViewSchema.safeParse({ page: 'board', name: 'x'.repeat(61), query: 'type=Bug' })
        .success,
    ).toBe(false);
    expect(createViewSchema.safeParse({ page: 'roadmap', name: 'x', query: 'a=b' }).success).toBe(
      false,
    );
  });

  it('collapses inner white space, a no-break space too, so two names never look alike', () => {
    for (const name of ['Customer  bugs', 'Customer\u00a0bugs', ' Customer \t bugs '])
      expect(createViewSchema.parse({ page: 'board', name, query: 'type=Bug' }).name, name).toBe(
        'Customer bugs',
      );
  });

  it('changes a name or a query with the version it was read at', () => {
    expect(changeViewSchema.safeParse({ version: 1, name: 'Bugs' }).success).toBe(true);
    expect(changeViewSchema.safeParse({ version: 1 }).success).toBe(false);
    expect(changeViewSchema.safeParse({ name: 'Bugs' }).success).toBe(false);
  });

  it('orders by every id once', () => {
    expect(reorderViewsSchema.safeParse({ ids: [ID] }).success).toBe(true);
    expect(reorderViewsSchema.safeParse({ ids: [ID, ID] }).success).toBe(false);
    expect(reorderViewsSchema.safeParse({ ids: [] }).success).toBe(false);
  });
});
