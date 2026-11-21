import type { OrganisationRole, ProjectRole } from '@wilco/contracts';

/** The words for the organisation's and a project's roles, shown on selects and badges. */
export const ROLE_NAMES: Record<OrganisationRole | ProjectRole, string> = {
  Owner: $localize`Owner`,
  Admin: $localize`Admin`,
  Member: $localize`Member`,
  Viewer: $localize`Viewer`,
};
