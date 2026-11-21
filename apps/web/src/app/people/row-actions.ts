import type { OrganisationRole, UserListItem } from '@wilco/contracts';

/** What a people row offers its viewer. `roles` empty: the role shows as a badge, with `reason` as visible text under it when there is one. */
export interface RowActions {
  readonly roles: readonly OrganisationRole[];
  /** The select is shown but cannot be used (the last active Owner's own row). */
  readonly locked: boolean;
  readonly reason: string | null;
  readonly disable: boolean;
  readonly enable: boolean;
}

export const LAST_OWNER_REASON = $localize`You are the only active Owner. Make someone else an Owner before you change your role.`;
export const OWNER_ONLY_REASON = $localize`Only an Owner can change an Owner.`;

const NOTHING: RowActions = {
  roles: [],
  locked: false,
  reason: null,
  disable: false,
  enable: false,
};

/** The controls of one row, for a caller with an organisation role. Mirrors ability.ts (`updateRole`, `disable`, `nameOwner`, the Admin's `cannot` on Owners) and MembershipService (`isLastActiveOwner`, no disabling yourself): change both. Only hides controls; the server decides (decision 38). */
export function rowActions(
  caller: { id: string; role: OrganisationRole },
  person: Pick<UserListItem, 'id' | 'organisationRole' | 'disabledAt'>,
  activeOwners: number,
): RowActions {
  if (caller.role === 'Member') return NOTHING;
  const self = person.id === caller.id;
  const disabled = person.disabledAt !== null;
  if (caller.role === 'Admin' && person.organisationRole === 'Owner')
    return { ...NOTHING, reason: OWNER_ONLY_REASON };
  if (disabled) return { ...NOTHING, enable: true };
  const roles: readonly OrganisationRole[] =
    caller.role === 'Owner' ? ['Owner', 'Admin', 'Member'] : ['Admin', 'Member'];
  const lastOwner = person.organisationRole === 'Owner' && activeOwners <= 1;
  if (lastOwner) return { ...NOTHING, roles, locked: true, reason: LAST_OWNER_REASON };
  return { roles, locked: false, reason: null, disable: !self, enable: false };
}
