import type { Me } from '@wilco/contracts';

/** The person the web specs sign in. */
export const ANNA: Me = {
  user: {
    id: '019aa0c0-0000-7000-8000-000000000001',
    name: 'Anna K.',
    email: 'anna@example.com',
    image: null,
    avatar: null,
  },
  organisationRole: 'Owner',
  rules: [
    { action: ['read', 'nameOwner'], subject: 'Organisation' },
    { action: ['read', 'create'], subject: 'Project' },
    { action: ['read', 'create', 'update', 'transition'], subject: 'Issue' },
  ],
  ideasBoard: null,
  ideasBoards: [],
};

/** A Member. */
export const PIOTR: Me = {
  user: {
    id: '019aa0c0-0000-7000-8000-000000000002',
    name: 'Piotr',
    email: 'piotr@example.com',
    image: null,
    avatar: null,
  },
  organisationRole: 'Member',
  rules: [
    { action: 'read', subject: 'Organisation' },
    { action: 'read', subject: 'User' },
    {
      action: 'read',
      subject: 'Project',
      conditions: { visibility: { $in: ['organisation', 'organisation_read'] } },
    },
    {
      action: 'read',
      subject: 'Issue',
      conditions: { projectVisibility: { $in: ['organisation', 'organisation_read'] } },
    },
    { action: 'plan', subject: 'Project', conditions: { visibility: 'organisation' } },
    {
      action: ['create', 'update', 'transition'],
      subject: 'Issue',
      conditions: { projectVisibility: 'organisation' },
    },
  ],
  ideasBoard: null,
  ideasBoards: [],
};
