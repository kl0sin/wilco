import { LAST_OWNER_REASON, OWNER_ONLY_REASON, rowActions } from './row-actions';

const ANNA = 'a';
const person = (
  id: string,
  organisationRole: 'Owner' | 'Admin' | 'Member',
  disabledAt: string | null = null,
) => ({ id, organisationRole, disabledAt });
const all = ['Owner', 'Admin', 'Member'];

describe('rowActions, one case per row of R2 table 3.1', () => {
  it.each([
    [
      'Owner, an active Member',
      'Owner',
      person('p', 'Member'),
      2,
      { roles: all, locked: false, reason: null, disable: true, enable: false },
    ],
    [
      'Owner, own row, another Owner active',
      'Owner',
      person(ANNA, 'Owner'),
      2,
      { roles: all, locked: false, reason: null, disable: false, enable: false },
    ],
    [
      'Owner, own row, last active Owner',
      'Owner',
      person(ANNA, 'Owner'),
      1,
      { roles: all, locked: true, reason: LAST_OWNER_REASON, disable: false, enable: false },
    ],
    [
      'Owner, a disabled person',
      'Owner',
      person('t', 'Member', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: true },
    ],
    [
      'Admin, an active Admin',
      'Admin',
      person('j', 'Admin'),
      1,
      { roles: ['Admin', 'Member'], locked: false, reason: null, disable: true, enable: false },
    ],
    [
      'Admin, own row',
      'Admin',
      person(ANNA, 'Admin'),
      1,
      { roles: ['Admin', 'Member'], locked: false, reason: null, disable: false, enable: false },
    ],
    [
      'Admin, an Owner',
      'Admin',
      person('o', 'Owner'),
      1,
      { roles: [], locked: false, reason: OWNER_ONLY_REASON, disable: false, enable: false },
    ],
    [
      'Admin, a disabled Owner',
      'Admin',
      person('o', 'Owner', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: OWNER_ONLY_REASON, disable: false, enable: false },
    ],
    [
      'Admin, a disabled Member',
      'Admin',
      person('t', 'Member', '2026-11-12T10:00:00.000Z'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: true },
    ],
    [
      'Member, anyone',
      'Member',
      person('p', 'Admin'),
      1,
      { roles: [], locked: false, reason: null, disable: false, enable: false },
    ],
  ] as const)('%s', (_name, role, row, owners, expected) => {
    expect(rowActions({ id: ANNA, role }, row, owners)).toEqual(expected);
  });
});
