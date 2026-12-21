import type { ProjectDetail, ProjectMember, UserListItem } from '@wilco/contracts';
import { ANNA, PIOTR } from '../session/testing';

/** The people the people and members specs list, invented: Anna K. (Owner, signed in), Jan S. (Admin), Piotr (Member) and Tom R. (Member, disabled 12 Nov). As an Owner or Admin sees them, with emails. */
export const ANNA_ROW: UserListItem = {
  id: ANNA.user.id,
  name: 'Anna K.',
  email: 'anna@example.com',
  image: null,
  avatar: null,
  organisationRole: 'Owner',
  disabledAt: null,
};
export const JAN_ROW: UserListItem = {
  id: '019aa0c0-0000-7000-8000-000000000003',
  name: 'Jan S.',
  email: 'jan@example.com',
  image: null,
  avatar: null,
  organisationRole: 'Admin',
  disabledAt: null,
};
export const PIOTR_ROW: UserListItem = {
  id: PIOTR.user.id,
  name: 'Piotr',
  email: 'piotr@example.com',
  image: null,
  avatar: null,
  organisationRole: 'Member',
  disabledAt: null,
};
export const TOM_ROW: UserListItem = {
  id: '019aa0c0-0000-7000-8000-000000000004',
  name: 'Tom R.',
  email: 'tom@example.com',
  image: null,
  avatar: null,
  organisationRole: 'Member',
  disabledAt: '2026-11-12T10:00:00.000Z',
};
export const PEOPLE: readonly UserListItem[] = [ANNA_ROW, JAN_ROW, PIOTR_ROW, TOM_ROW];

/** The list as a Member gets it: no email key at all (decision 35). */
export const PEOPLE_FOR_MEMBERS: readonly UserListItem[] = PEOPLE.map((person) => {
  const copy = { ...person };
  delete copy.email;
  return copy;
});

export const refused = (status: number, code: string, message = 'Refused.') => ({
  status,
  body: { statusCode: status, code, message },
});

/** Secret (SEC), a private project, as its Admin reads it; Fleet (FLT), an organisation project. The members screen reads only the name, key, visibility and role. */
export const SECRET: ProjectDetail = {
  id: '019aa0c0-0000-7000-8000-000000000200',
  key: 'SEC',
  name: 'Secret',
  description: null,
  visibility: 'private',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
  types: [],
  statuses: [],
  transitions: [],
  fields: [],
  configVersion: 1,
};
export const FLEET_PROJECT: ProjectDetail = {
  ...SECRET,
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  visibility: 'organisation',
  kind: 'delivery',
};

const ref = ({ id, name, image }: UserListItem) => ({ id, name, image });
export const member = (
  person: UserListItem,
  role: ProjectMember['role'],
  email = true,
): ProjectMember => ({
  person: ref(person),
  ...(email && person.email ? { email: person.email } : {}),
  role,
  disabledAt: person.disabledAt,
});
