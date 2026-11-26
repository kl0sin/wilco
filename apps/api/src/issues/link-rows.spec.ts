import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { DB } from '../db/db.types.js';
import { fillLinks, wordingFrom } from './link-rows.js';

// A database that answers every query with no rows: the fill finds nothing, as it would after a drift.
const empty = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const bindings = [{ scopeType: 'organisation' as const, scopeId: ORG, role: 'Owner' as const }];
const caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session' as const, id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web' as const,
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};
const owner: Access = { caller, bindings, ability: defineAbilityFor(caller, bindings) };

describe('the wording of a stored link, read from one end', () => {
  it.each([
    ['blocks', true, 'blocks'],
    ['blocks', false, 'blocked_by'],
    ['duplicates', true, 'duplicates'],
    ['duplicates', false, 'duplicated_by'],
    ['relates', true, 'relates'],
    ['relates', false, 'relates'],
  ] as const)('%s read from the from end (%s) is %s', (kind, fromEnd, as) => {
    expect(wordingFrom(kind, fromEnd)).toBe(as);
  });
});

describe('fillLinks', () => {
  it('answers nothing and asks nothing for a page without link events', async () => {
    expect(await fillLinks(empty, owner, [])).toEqual(new Map());
  });

  it('fails loudly on a link event it cannot find, rather than leaving the entry without its other end', async () => {
    await expect(
      fillLinks(empty, owner, [
        {
          link_id: '019aa0c0-0000-7000-8000-0000000000f1',
          issue_id: '019aa0c0-0000-7000-8000-0000000000f2',
        },
      ]),
    ).rejects.toThrow(/disagree on issue 019aa0c0-0000-7000-8000-0000000000f1/);
  });
});
