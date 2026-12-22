import type { PortalMe, PortalProject, PortalRequest, PortalRequestRow } from '@wilco/contracts';

/** The portal's invented data for specs and the styleguide (Customer Service web plan, Global Constraints): Harbor Systems answers Northwind Logistics about Dispatch, Depot floor and Yard check. */
export const NORTHWIND_ID = '019aa0c0-0000-7000-8000-00000000c001';
export const LENA_ID = '019aa0c0-0000-7000-8000-00000000c101';
export const DISPATCH_ID = '019aa0c0-0000-7000-8000-00000000d001';
export const DEPOT_ID = '019aa0c0-0000-7000-8000-00000000d002';
export const YARD_ID = '019aa0c0-0000-7000-8000-00000000d003';

export const LENA_ME: PortalMe = {
  person: { id: LENA_ID, name: 'Lena P.', image: null },
  email: 'lena@northwind.example',
  company: {
    name: 'Northwind Logistics',
    alone: false,
    others: ['Marek D.', 'Ola S.'],
    more: false,
  },
  organisation: { name: 'Harbor Systems' },
  preview: null,
  maxBytes: 25 * 1024 * 1024,
  mail: true,
};
/** Anna K.'s preview of Northwind as Lena P. sees it. */
export const PREVIEW_ME: PortalMe = { ...LENA_ME, email: null, preview: { cut: false } };
/** Iza K., a company of one. */
export const IZA_ME: PortalMe = {
  person: { id: '019aa0c0-0000-7000-8000-00000000c102', name: 'Iza K.', image: null },
  email: 'iza@iza.example',
  company: { name: 'Iza K.', alone: true, others: [], more: false },
  organisation: { name: 'Harbor Systems' },
  preview: null,
  maxBytes: 25 * 1024 * 1024,
  mail: true,
};

const kind = (id: string, label: string, description: string) => ({ id, label, description });
export const KINDS = [
  kind(
    '019aa0c0-0000-7000-8000-00000000e001',
    'Something is broken',
    'It worked before, or it should work and does not.',
  ),
  kind(
    '019aa0c0-0000-7000-8000-00000000e002',
    'I have a question',
    'How to do something, or what something means.',
  ),
  kind(
    '019aa0c0-0000-7000-8000-00000000e003',
    'I’d like something new',
    'An idea that would help your work.',
  ),
];

export const DISPATCH: PortalProject = {
  id: DISPATCH_ID,
  name: 'Dispatch',
  info: 'Route planning and the driver app for your vans.',
  supportHours: 'Mon to Fri, 8:00 to 18:00 CET',
  contact: 'Vans stopped on the road? Call the duty line, 22 555 01 20.',
  link: 'https://status.harbor.example',
  kinds: KINDS,
};
export const DEPOT: PortalProject = {
  id: DEPOT_ID,
  name: 'Depot floor',
  info: 'Scanning, sorting and loading in your depots.',
  supportHours: 'Every day, 6:00 to 22:00 CET',
  contact: 'A line stopped? Call the depot desk, 22 555 01 40.',
  link: null,
  kinds: KINDS.slice(0, 1),
};
export const YARD: PortalProject = {
  id: YARD_ID,
  name: 'Yard check',
  info: 'Gate and trailer checks in the yard.',
  supportHours: 'Mon to Fri, 9:00 to 17:00 CET',
  contact: 'We answer within one working day.',
  link: null,
  kinds: KINDS,
};
export const PRODUCTS: readonly PortalProject[] = [DISPATCH, DEPOT, YARD];
/** Eight products: beyond three, each is one row that opens. */
export const EIGHT: readonly PortalProject[] = [
  ...PRODUCTS,
  ...['Fleet care', 'Cold room', 'Returns', 'Parcel tracking', 'Invoicing'].map((name, i) => ({
    ...YARD,
    id: `019aa0c0-0000-7000-8000-00000000d01${i}`,
    name,
    info: `${name} for your depots.`,
  })),
];

const row = (
  number: number,
  title: string,
  project: PortalProject,
  state: PortalRequestRow['state'],
  raisedBy: string,
  lastBy: string,
  lastAt: string,
): PortalRequestRow => ({
  number,
  title,
  project: { id: project.id, name: project.name },
  raisedBy,
  raisedByYou: raisedBy === 'Lena P.',
  state,
  lastBy,
  lastByYou: lastBy === 'Lena P.',
  lastByTeam: !['Lena P.', 'Marek D.', 'Ola S.'].includes(lastBy),
  lastAt,
});
export const ROWS: readonly PortalRequestRow[] = [
  row(
    15,
    'Holiday routes do not open for Mon 21 Dec',
    DISPATCH,
    'with_team',
    'Lena P.',
    'Lena P.',
    '2026-12-16T11:40:00.000Z',
  ),
  row(
    14,
    'Route export leaves out the last stop',
    DISPATCH,
    'team_replied',
    'Marek D.',
    'Piotr',
    '2026-12-16T08:30:00.000Z',
  ),
  row(
    13,
    'Scanner beeps twice on a good label',
    DEPOT,
    'team_replied',
    'Lena P.',
    'Tom R.',
    '2026-12-15T14:05:00.000Z',
  ),
  row(
    12,
    'Ask for the seal number at the gate check',
    YARD,
    'with_team',
    'Lena P.',
    'Lena P.',
    '2026-12-09T09:10:00.000Z',
  ),
  row(
    9,
    'Drivers see yesterday’s stops after midnight',
    DISPATCH,
    'solved',
    'Marek D.',
    'Piotr',
    '2026-12-01T10:00:00.000Z',
  ),
  row(
    7,
    'A van’s plate is spelled wrong',
    DISPATCH,
    'closed',
    'Marek D.',
    'Jan S.',
    '2026-11-24T16:20:00.000Z',
  ),
];

/** Request 14 as Marek D. raised it, Piotr's reply, and Lena P.'s message after it. */
export const REQUEST_14: PortalRequest = {
  number: 14,
  title: 'Route export leaves out the last stop',
  project: { id: DISPATCH_ID, name: 'Dispatch' },
  raisedBy: 'Marek D.',
  raisedByYou: false,
  kind: 'Something is broken',
  follows: null,
  state: 'team_replied',
  finishedAt: null,
  fixedAt: null,
  closed: false,
  writeUntil: null,
  withUpdate: false,
  messages: [
    {
      id: '019aa0c0-0000-7000-8000-00000000f101',
      by: { name: 'Marek D.', image: null, team: false, you: false },
      at: '2026-12-14T08:12:00.000Z',
      text: 'Since Friday the route export leaves out the last stop of each route.\nWe export at 6:00 for the morning vans. Today’s export is attached.',
      files: [
        {
          id: '019aa0c0-0000-7000-8000-0000000f0001',
          name: 'route-export-14-12.csv',
          kind: 'csv',
          size: 18_400,
        },
      ],
    },
    {
      id: '019aa0c0-0000-7000-8000-00000000f102',
      by: { name: 'Piotr', image: null, team: true, you: false },
      at: '2026-12-14T10:40:00.000Z',
      text: 'Thanks, Marek. We see it too: a stop after **18:00** drops out of the export. Until then, the [PDF export](https://help.harbor.example/pdf) has every stop.',
      files: [],
    },
    {
      id: '019aa0c0-0000-7000-8000-00000000f103',
      by: { name: 'Lena P.', image: null, team: false, you: true },
      at: '2026-12-14T12:05:00.000Z',
      text: 'Same at the Gdańsk depot: both morning routes miss their last stop.',
      files: [],
    },
  ],
};
