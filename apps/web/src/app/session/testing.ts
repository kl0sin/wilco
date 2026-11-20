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
  rules: [{ action: ['read', 'nameOwner'], subject: 'Organisation' }],
};
