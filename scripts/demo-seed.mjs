#!/usr/bin/env node
// Fills a running development wilco with invented demo data through its public API only: names the organisation Saltmarsh Haulage while it still has the name a new instance starts with (wilco); "Dispatch" (DSP, scrum, with an ended, an active and a planned sprint), "Depot floor" (DPF, kanban, with its own statuses and a narrowed workflow) and the Ideas board (IDEA: twenty-one ideas with owners, fields, status updates and the Dispatch and Depot floor work that delivers them). It signs in as seven invented people through the development sign-in, so every issue has a real history written by several people; Ewa N. is in the organisation but not on the board. It also puts invented files on four of their issues, and gives Dispatch releases (1.0 shipped, 1.1 next with a target, 1.2 and 1.3 planned) once it has none (pictures in a description and in a comment, a PDF, a video, a CSV, a ZIP), each uploaded by a plausible person. It refuses an instance without the development sign-in (never on in production) and skips a project whose key already exists, a board that already holds its ideas and an issue that already has files and a Dispatch that has releases, so a second run creates nothing. Run it with `pnpm demo:seed`; `WILCO_URL` names the instance (default http://127.0.0.1:3000).

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const PEOPLE = {
  anna: { email: 'anna@example.com', name: 'Anna K.' },
  piotr: { email: 'piotr@example.com', name: 'Piotr' },
  jan: { email: 'jan@example.com', name: 'Jan S.' },
  tom: { email: 'tom@example.com', name: 'Tom R.' },
  maja: { email: 'maja@example.com', name: 'Maja W.' },
  olek: { email: 'olek@example.com', name: 'Olek B.' },
  // In the organisation, not on the Ideas board: the reader its not-on-board form is checked with.
  ewa: { email: 'ewa@example.com', name: 'Ewa N.' },
};

export const CUSTOMERS = [
  'Rivermouth Freight',
  'Northgate Parcels',
  'Blue Heron Logistics',
  'Kestrel Couriers',
  'Oakline Haulage',
];
const OPTION_COLOURS = ['st-progress', 'st-review', 'st-readyqa', 'st-inqa', 'st-done'];

// A step of an issue's life: [status, who moves it, { note, resolution }].
// `plan` places the issue: `past` (Sprint 1, ended early), `active` (Sprint 2), `next` (Sprint 3), `backlog`. An Epic has its `color`; `epic` puts an issue in the epic of that title.
export const DISPATCH = {
  key: 'DSP',
  name: 'Dispatch',
  template: 'software',
  description: 'A web console where dispatchers plan routes and follow drivers.',
  members: { piotr: 'Admin', jan: 'Member', tom: 'Member', maja: 'Member', olek: 'Member' },
  sprints: {
    past: 'Dispatchers can plan a day’s routes without a spreadsheet',
    active: 'Drivers see route changes within a minute',
    next: 'Billing runs from the console, no exports by hand',
  },
  issues: [
    {
      plan: 'past',
      title: 'Drag stops between two routes in the planner',
      type: 'Task',
      by: 'piotr',
      assignee: 'jan',
      priority: 'high',
      size: 'L',
      labels: ['routing'],
      customer: 'Rivermouth Freight',
      description: `Dispatchers rebalance routes by hand every morning. Today they delete a stop on one route and add it again on the other, which loses the time window and the notes.

**What we want**

- Drag a stop from one route column to another
- The stop keeps its time window, notes and contact
- Both routes recalculate their distance and ETAs after the drop

> “Half my morning is moving stops around.” — dispatcher at the Rivermouth depot`,
      steps: [
        ['In progress', 'jan'],
        ['Code review', 'jan'],
        ['Ready for QA', 'piotr', { note: 'Reviewed, two small naming fixes went in.' }],
        ['In QA', 'maja'],
        ['Done', 'maja', { note: 'Checked on staging with forty stops over three routes.' }],
      ],
    },
    {
      plan: 'past',
      title: 'Map tiles stay blank after switching depots',
      type: 'Bug',
      by: 'maja',
      assignee: 'tom',
      priority: 'medium',
      size: 'S',
      labels: ['map'],
      description: `**Steps to reproduce**

1. Open the console on the Northgate depot
2. Switch to another depot in the header
3. Pan the map

**Expected:** the map shows the new depot's area.
**Actual:** grey tiles until the page is reloaded.

The tile cache key seems to keep the old depot: \`tiles/{depot}/{z}/{x}/{y}\` is built once on load.`,
      edits: [['maja', { priority: 'highest' }]],
      steps: [
        ['In progress', 'tom'],
        ['Code review', 'tom'],
        ['Done', 'piotr', { note: 'Small fix, verified in review.' }],
      ],
    },
    {
      plan: 'past',
      title: 'Export the day’s manifest as CSV',
      epic: 'Billing export',
      type: 'Task',
      by: 'anna',
      assignee: 'olek',
      priority: 'medium',
      size: 'M',
      labels: ['billing', 'api'],
      customer: 'Northgate Parcels',
      description: `Northgate's accounts team needs one file per day with every delivered stop.

Columns: route, driver, stop, customer reference, delivered at, signature yes/no.`,
      steps: [
        ['In progress', 'olek'],
        ['Code review', 'olek'],
        ['Ready for QA', 'jan'],
        ['In QA', 'maja'],
        ['Done', 'maja'],
      ],
    },
    {
      plan: 'past',
      title: 'Show each driver’s shift window on the timeline',
      epic: 'Depot handover',
      type: 'Task',
      by: 'jan',
      assignee: 'maja',
      priority: 'medium',
      size: 'M',
      labels: ['drivers'],
      steps: [
        ['In progress', 'maja'],
        ['Code review', 'maja'],
        ['Done', 'anna', { note: 'Looks good on the wide timeline too.' }],
      ],
    },
    {
      plan: 'past',
      title: 'Recalculate ETAs when a stop is skipped',
      type: 'Task',
      by: 'piotr',
      assignee: 'jan',
      priority: 'high',
      size: 'XL',
      labels: ['routing', 'performance'],
      description: `When a driver skips a stop, every later ETA on the route is wrong until the dispatcher refreshes.

- Recalculate from the driver's current position
- Only the remaining stops, not the whole route
- Under one second for a route of 60 stops

Carried over from Sprint 1: the recalculation works, the timing does not yet.`,
      steps: [['In progress', 'jan']],
    },
    {
      plan: 'active',
      title: 'Push notification arrives twice when a route is reassigned',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Bug',
      by: 'tom',
      assignee: 'tom',
      priority: 'high',
      size: 'S',
      labels: ['mobile', 'notifications'],
      description: `**Steps to reproduce**

1. Reassign a route from one driver to another in the console
2. Watch the new driver's phone

**Actual:** two identical notifications, a few seconds apart.

Both come from the reassign handler: one for the route, one for its first stop.`,
      steps: [
        ['In progress', 'tom'],
        ['Code review', 'tom'],
      ],
    },
    {
      plan: 'active',
      title: 'Live driver positions refresh every 15 seconds',
      type: 'Task',
      by: 'piotr',
      assignee: 'jan',
      priority: 'high',
      size: 'L',
      labels: ['map', 'drivers', 'performance'],
      customer: 'Blue Heron Logistics',
      due: 5,
      description: `Positions refresh once a minute today. Blue Heron's dispatchers want to see a van turn into the yard, not a minute later.

- Poll every 15 seconds while the map is visible
- Pause when the tab is hidden
- Keep the server load flat: one request for all drivers, not one each`,
      edits: [['anna', { priority: 'highest' }]],
      steps: [['In progress', 'jan']],
    },
    {
      plan: 'active',
      title: 'Reassign a route from the driver’s card',
      epic: 'Depot handover',
      type: 'Task',
      by: 'anna',
      assignee: 'maja',
      priority: 'high',
      size: 'M',
      labels: ['drivers', 'routing'],
      due: 3,
      steps: [
        ['In progress', 'maja'],
        ['Code review', 'maja'],
        ['Ready for QA', 'piotr'],
      ],
    },
    {
      plan: 'active',
      title: 'Stop list jumps to the top after marking a delivery',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Bug',
      by: 'maja',
      assignee: 'olek',
      priority: 'medium',
      size: 'S',
      labels: ['mobile'],
      description: `On a long route the driver marks stop 23 as delivered and the list scrolls back to stop 1.

Happens on both phone sizes we test with. The list is re-rendered from scratch after every update.`,
      steps: [
        ['In progress', 'olek'],
        ['Code review', 'olek'],
        ['Ready for QA', 'jan'],
        ['In QA', 'maja'],
      ],
    },
    {
      plan: 'active',
      title: 'Webhook for route changes',
      type: 'Task',
      by: 'jan',
      assignee: 'piotr',
      priority: 'medium',
      size: 'M',
      labels: ['api'],
      customer: 'Kestrel Couriers',
      description: `Kestrel wants their own system to hear about route changes instead of polling.

\`POST {their url}\` with the route id, the change and the time, signed with a shared secret.`,
      steps: [
        ['In progress', 'piotr'],
        ['Code review', 'piotr'],
      ],
    },
    {
      plan: 'active',
      title: 'Highlight late stops in amber on the timeline',
      type: 'Task',
      by: 'maja',
      assignee: 'maja',
      priority: 'low',
      size: 'S',
      labels: ['routing'],
      steps: [
        ['In progress', 'maja'],
        ['Code review', 'maja'],
        ['Done', 'jan'],
      ],
    },
    {
      plan: 'active',
      title: 'Signature photo uploads fail on slow connections',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Bug',
      by: 'tom',
      assignee: 'tom',
      priority: 'high',
      size: 'M',
      labels: ['mobile'],
      customer: 'Oakline Haulage',
      due: 2,
      description: `Drivers at Oakline's rural drops cannot finish a delivery: the signature photo upload times out and the stop stays open.

- Retry in the background
- Let the driver close the stop while the photo is queued`,
      steps: [
        ['In progress', 'tom'],
        ['Code review', 'tom'],
        ['Done', 'piotr'],
        ['Reopened', 'maja', { note: 'Still fails on a weak signal at the depot gate.' }],
      ],
    },
    {
      plan: 'active',
      title: 'Offline queue for proof of delivery in the driver app',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Task',
      by: 'piotr',
      assignee: 'olek',
      priority: 'high',
      size: 'L',
      labels: ['mobile', 'drivers'],
      steps: [['In progress', 'olek']],
    },
    {
      plan: 'active',
      title: 'Filter the map by vehicle type',
      type: 'Task',
      by: 'jan',
      assignee: null,
      priority: 'low',
      size: 'S',
      labels: ['map'],
    },
    {
      plan: 'active',
      title: 'Audit trail for manual ETA overrides',
      type: 'Task',
      by: 'piotr',
      assignee: 'anna',
      priority: 'medium',
      size: null,
      labels: ['api'],
    },
    {
      plan: 'active',
      title: 'Morning summary of late deliveries for depot managers',
      epic: 'Depot handover',
      type: 'Task',
      by: 'maja',
      assignee: 'anna',
      priority: 'medium',
      size: 'S',
      labels: ['notifications'],
      description: `One message at 07:00 per depot: yesterday's late stops, the drivers, and how late.

Depot managers ask for this every Monday in the ops call.`,
    },
    {
      plan: 'active',
      title: 'Route distance counts the return leg twice',
      type: 'Bug',
      by: 'olek',
      assignee: 'jan',
      priority: 'medium',
      size: 'XS',
      labels: ['routing'],
      steps: [
        ['Closed', 'piotr', { resolution: 'Duplicate', note: 'Same cause as DSP-5, fixed there.' }],
      ],
    },
    {
      plan: 'next',
      title: 'Invoice lines per delivered stop',
      epic: 'Billing export',
      type: 'Task',
      by: 'anna',
      assignee: 'olek',
      priority: 'high',
      size: 'L',
      labels: ['billing'],
      customer: 'Northgate Parcels',
      due: 18,
      description: `Each delivered stop becomes one invoice line with the customer's reference, so accounts can match them without the CSV.

- Failed deliveries are not billed
- Waiting time over 15 minutes is a separate line`,
    },
    {
      plan: 'next',
      title: 'Customer-specific price lists',
      epic: 'Billing export',
      type: 'Task',
      by: 'piotr',
      assignee: 'piotr',
      priority: 'medium',
      size: 'M',
      labels: ['billing'],
      customer: 'Rivermouth Freight',
    },
    {
      plan: 'next',
      title: 'Fuel surcharge rounds down on monthly invoices',
      epic: 'Billing export',
      type: 'Bug',
      by: 'maja',
      assignee: 'olek',
      priority: 'high',
      size: 'S',
      labels: ['billing'],
      customer: 'Kestrel Couriers',
      description: `A surcharge that should be 55.51 shows as 55.50 on the monthly invoice, and the difference adds up over a year.

**Steps to reproduce**

1. Run the monthly invoice for Kestrel
2. Compare the surcharge line with the spreadsheet

Probably floating point: amounts should be whole cents.`,
    },
    {
      plan: 'next',
      title: 'Credit notes for failed deliveries',
      epic: 'Billing export',
      type: 'Task',
      by: 'anna',
      assignee: null,
      priority: 'medium',
      size: 'M',
      labels: ['billing'],
      edits: [['olek', { assignee: 'olek' }]],
    },
    {
      plan: 'next',
      title: 'Send the invoice run summary to the dispatcher',
      epic: 'Billing export',
      type: 'Task',
      by: 'jan',
      assignee: 'jan',
      priority: 'low',
      size: 'S',
      labels: ['billing', 'notifications'],
    },
    {
      plan: 'next',
      title: 'Lock routes once they are billed',
      epic: 'Billing export',
      type: 'Task',
      by: 'piotr',
      assignee: null,
      priority: 'medium',
      size: 'S',
      labels: ['routing', 'billing'],
    },
    {
      plan: 'next',
      title: 'API: list invoices by customer',
      epic: 'Billing export',
      type: 'Task',
      by: 'jan',
      assignee: 'piotr',
      priority: 'low',
      size: 'M',
      labels: ['api', 'billing'],
      customer: 'Blue Heron Logistics',
    },
    {
      plan: 'backlog',
      title: 'Depot handover',
      type: 'Epic',
      color: 'moss',
      by: 'anna',
      assignee: 'anna',
      priority: 'medium',
      size: 'XL',
      labels: ['routing'],
      description: `Oakline runs two depots that share vans. At shift change one depot hands its routes, vans and open stops to the other, and today that is a phone call.

Part of this:

- One planner view across depots
- Vans that belong to a depot but can be lent
- A handover note the next shift reads first`,
    },
    {
      plan: 'backlog',
      title: 'Plan routes across two depots in one view',
      epic: 'Depot handover',
      type: 'Task',
      by: 'piotr',
      assignee: null,
      priority: 'high',
      size: 'L',
      labels: ['routing', 'map'],
      customer: 'Oakline Haulage',
      description: `The first step of multi-depot planning: both depots' routes side by side, with a depot colour on each route.

- Read only at first: no moving stops between depots yet
- The map shows both depot areas`,
      edits: [
        ['piotr', { assignee: 'jan' }],
        ['jan', { assignee: 'maja' }],
      ],
    },
    {
      plan: 'backlog',
      title: 'Timeline scrolls back to 06:00 after every save',
      type: 'Bug',
      by: 'maja',
      assignee: 'tom',
      priority: 'medium',
      size: 'S',
      labels: ['performance'],
      description: `Editing an afternoon stop and saving puts the timeline back at the start of the day. Annoying with routes that end at 22:00.`,
    },
    {
      plan: 'backlog',
      title: 'Keyboard shortcuts for the route planner',
      type: 'Task',
      by: 'jan',
      assignee: 'jan',
      priority: 'low',
      size: 'M',
      labels: ['routing'],
      description: `Ideas: \`N\` new stop, \`R\` recalculate, arrows to move between stops.`,
    },
    {
      plan: 'backlog',
      title: 'Driver app works offline in tunnels and car parks',
      type: 'Epic',
      color: 'violet',
      by: 'tom',
      assignee: 'tom',
      priority: 'medium',
      size: 'XL',
      labels: ['mobile'],
      description: `Drivers lose the signal in tunnels, underground car parks and the industrial estate behind the Rivermouth depot. The app should keep working there: queue what the driver does and send it when the signal comes back.`,
    },
    {
      plan: 'backlog',
      title: 'Billing export',
      type: 'Epic',
      color: 'plum',
      by: 'piotr',
      assignee: 'piotr',
      priority: 'high',
      size: 'XL',
      labels: ['billing'],
      description: `Invoices go out from the console: lines per stop, each customer's prices, surcharges and credit notes, and an export the accounting system reads without anyone retyping it.`,
    },
    {
      plan: 'backlog',
      title: 'Stop sheet redesign',
      type: 'Epic',
      color: 'indigo',
      by: 'maja',
      assignee: 'maja',
      priority: 'low',
      size: 'L',
      labels: ['drivers'],
      description: `The printed stop sheet drivers keep in the cab: bigger time windows, the contact first, room for notes. Nothing planned yet.`,
    },
    {
      plan: 'backlog',
      title: 'Break reminders after four and a half hours of driving',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Task',
      by: 'maja',
      assignee: null,
      priority: 'high',
      size: 'M',
      labels: ['drivers', 'mobile'],
      customer: 'Kestrel Couriers',
    },
    {
      plan: 'backlog',
      title: 'Dark map style for night shifts',
      epic: 'Driver app works offline in tunnels and car parks',
      type: 'Task',
      by: 'tom',
      assignee: null,
      priority: 'low',
      size: 'S',
      labels: ['map'],
    },
    {
      plan: 'backlog',
      title: 'Search ignores accented street names',
      type: 'Bug',
      by: 'olek',
      assignee: null,
      priority: 'medium',
      size: 'S',
      labels: ['map', 'api'],
      description: `Searching "Mullerstrasse" does not find "Müllerstraße".`,
    },
    {
      plan: 'backlog',
      title: 'Bulk import stops from a spreadsheet',
      epic: 'Depot handover',
      type: 'Task',
      by: 'anna',
      assignee: null,
      priority: 'medium',
      size: null,
      labels: ['routing'],
      customer: 'Blue Heron Logistics',
    },
    {
      plan: 'backlog',
      title: 'Share a live tracking link with the receiver',
      type: 'Task',
      by: 'piotr',
      assignee: null,
      priority: 'low',
      size: null,
      labels: ['api'],
    },
    {
      plan: 'backlog',
      title: 'Weather warnings on the map?',
      type: 'Task',
      by: 'jan',
      assignee: null,
      priority: 'lowest',
      size: null,
      labels: ['map'],
    },
    {
      plan: 'backlog',
      title: 'Vehicle capacity in pallets, not only kg',
      epic: 'Depot handover',
      type: 'Task',
      by: 'olek',
      assignee: null,
      priority: 'lowest',
      size: null,
      labels: [],
      description: 'Raised at the Thursday dispatch meeting.',
    },
    {
      plan: 'backlog',
      title: 'Fax confirmations for collections',
      type: 'Task',
      by: 'tom',
      assignee: null,
      priority: 'low',
      size: 'S',
      labels: [],
      steps: [['Closed', 'anna', { resolution: "Won't do", note: 'No customer still uses fax.' }]],
    },
    // Two deleted issues for Settings, Deleted issues (deleted issues plan, call 6): deleted through the API by the Admin named, so their history rows are real. The deleted epic is one of its own, with no issues: the four live epics keep theirs.
    {
      plan: 'backlog',
      title: 'Route screen forgets the route after a phone call',
      type: 'Bug',
      by: 'jan',
      assignee: 'piotr',
      priority: 'high',
      size: 'S',
      labels: ['mobile'],
      description: 'After a phone call the route screen shows the depot instead of the next stop.',
      deleted: 'anna',
    },
    {
      plan: 'backlog',
      title: 'Route replay for dispatchers',
      type: 'Epic',
      color: 'olive',
      by: 'piotr',
      assignee: 'piotr',
      priority: 'low',
      size: 'L',
      labels: [],
      description: 'Play back a driver’s day on the map. Dropped for now.',
      deleted: 'piotr',
    },
  ],
};

// Depot floor's own flow (kanban): the simple template's three statuses renamed and extended. Statuses not named here are reachable from any status.
export const DEPOT_STATUSES = [
  { name: 'To do', category: 'todo', color: 'st-todo' },
  { name: 'Doing', category: 'in_progress', color: 'st-progress' },
  { name: 'Waiting for parts', category: 'in_progress', color: 'st-readyqa' },
  { name: 'Review', category: 'in_progress', color: 'st-review' },
  { name: 'Done', category: 'done', color: 'st-done', resolutions: ['Fixed', 'Replaced'] },
  { name: 'Closed', category: 'done', color: 'st-closed', resolutions: ['Duplicate', "Won't do"] },
];
export const DEPOT_WORKFLOW = {
  'Waiting for parts': ['Doing'],
  Review: ['Doing'],
  Done: ['Review'],
};

const doing = (who) => [['Doing', who]];
const waiting = (who, note) => [...doing(who), ['Waiting for parts', who, { note }]];
const review = (who) => [...doing(who), ['Review', who]];
const done = (who, reviewer, resolution, note) => [
  ...review(who),
  ['Done', reviewer, { resolution, note }],
];

export const DEPOT = {
  key: 'DPF',
  name: 'Depot floor',
  template: 'simple',
  description: 'Requests and fixes for the depot’s scanners, printers and handhelds.',
  members: { maja: 'Admin', olek: 'Member', tom: 'Member', jan: 'Member' },
  issues: [
    {
      title: 'Dock 4 scanner reads every barcode twice',
      type: 'Fault',
      by: 'maja',
      assignee: null,
      priority: 'high',
      size: 'S',
      labels: ['scanner'],
      description: `**Steps to reproduce**

1. Scan any parcel at dock 4
2. Look at the goods-in list

**Actual:** the parcel is booked in twice. Started after Monday's update.`,
    },
    {
      title: 'Label printer for the returns bench',
      type: 'Request',
      by: 'olek',
      assignee: 'anna',
      priority: 'medium',
      size: 'M',
      labels: ['printer', 'labels'],
    },
    {
      title: 'Handheld chargers in bay C trip the breaker',
      type: 'Fault',
      by: 'tom',
      assignee: 'tom',
      priority: 'highest',
      size: 'S',
      labels: ['safety', 'handheld'],
      description: `Twice this week the breaker for bay C went off when the night shift plugged in all twelve chargers.

> Please do not use the bay C charging rack until this is fixed. Use the office rack instead.

Electrician booked for Thursday.`,
      top: true,
    },
    {
      title: 'Wireless dead spot behind racking row 12',
      type: 'Request',
      by: 'jan',
      assignee: 'jan',
      priority: 'high',
      size: 'M',
      labels: ['network'],
      description: `Handhelds lose the connection between rows 12 and 14, so pickers walk back to the aisle to sync.

- Survey the signal on both shifts
- Propose where a second access point would go`,
    },
    {
      title: 'Spare battery packs for the night shift handhelds',
      type: 'Request',
      by: 'olek',
      assignee: null,
      priority: 'medium',
      size: 'XS',
      labels: ['handheld'],
    },
    {
      title: 'Shipping labels print with the address cut off',
      type: 'Fault',
      by: 'maja',
      assignee: 'tom',
      priority: 'high',
      size: 'S',
      labels: ['printer', 'labels'],
      description: `Only on the long labels: the last line of the address is missing. The label size in the driver says 100 x 150 mm, the rolls are 100 x 200 mm.`,
    },
    {
      title: 'Wall mount for the goods-in scanner',
      type: 'Request',
      by: 'tom',
      assignee: null,
      priority: 'low',
      size: 'XS',
      labels: ['scanner'],
    },
    {
      title: 'Cracked screen protector on handheld H-17',
      type: 'Request',
      by: 'olek',
      assignee: null,
      priority: 'low',
      size: 'XS',
      labels: ['handheld'],
    },
    {
      title: 'Second access point for the loading yard',
      type: 'Request',
      by: 'jan',
      assignee: null,
      priority: 'medium',
      size: 'L',
      labels: ['network'],
    },
    {
      title: 'Laminated quick guide for the new label layout',
      type: 'Request',
      by: 'maja',
      assignee: 'anna',
      priority: 'lowest',
      size: 'XS',
      labels: ['labels'],
    },
    {
      title: 'Label printer 2 jams on the first label of every roll',
      type: 'Fault',
      by: 'maja',
      assignee: 'tom',
      priority: 'high',
      size: 'M',
      labels: ['printer'],
      steps: doing('tom'),
    },
    {
      title: 'Set up six handhelds for the seasonal staff',
      type: 'Request',
      by: 'anna',
      assignee: 'olek',
      priority: 'medium',
      size: 'L',
      labels: ['handheld'],
      description: `Seasonal staff start on the first of next month.

- Six devices from the spare shelf
- Picking profile, no admin menu
- Labelled S-01 to S-06`,
      steps: doing('olek'),
    },
    {
      title: 'Gate 2 scanner drops off the network every hour',
      type: 'Fault',
      by: 'tom',
      assignee: 'jan',
      priority: 'high',
      size: 'M',
      labels: ['scanner', 'network'],
      steps: doing('jan'),
    },
    {
      title: 'Move the returns printer to the new bench',
      type: 'Request',
      by: 'olek',
      assignee: 'tom',
      priority: 'low',
      size: 'S',
      labels: ['printer'],
      steps: doing('tom'),
    },
    {
      title: 'Trigger button stuck on handheld H-09',
      type: 'Fault',
      by: 'jan',
      assignee: 'olek',
      priority: 'medium',
      size: 'S',
      labels: ['handheld'],
      steps: waiting('olek', 'Replacement trigger assembly ordered, about a week.'),
    },
    {
      title: 'Worn thermal head on label printer 1',
      type: 'Fault',
      by: 'maja',
      assignee: 'tom',
      priority: 'high',
      size: 'M',
      labels: ['printer', 'labels'],
      steps: waiting('tom', 'New print head on order.'),
    },
    {
      title: 'Rugged cases for the yard handhelds',
      type: 'Request',
      by: 'tom',
      assignee: 'maja',
      priority: 'low',
      size: 'S',
      labels: ['handheld', 'safety'],
      steps: waiting('maja', 'The supplier is out of stock until next month.'),
    },
    {
      title: 'Scanner profiles for the new pallet labels',
      type: 'Request',
      by: 'maja',
      assignee: 'jan',
      priority: 'medium',
      size: 'M',
      labels: ['scanner', 'labels'],
      steps: review('jan'),
    },
    {
      title: 'Handhelds lose the time after a full discharge',
      type: 'Fault',
      by: 'olek',
      assignee: 'olek',
      priority: 'medium',
      size: 'S',
      labels: ['handheld'],
      steps: review('olek'),
    },
    {
      title: 'Document the network switch in the depot office',
      type: 'Request',
      by: 'anna',
      assignee: 'jan',
      priority: 'low',
      size: 'S',
      labels: ['network'],
      steps: review('jan'),
    },
    {
      title: 'Printer 3 prints blank labels after a paper change',
      type: 'Fault',
      by: 'tom',
      assignee: 'tom',
      priority: 'high',
      size: 'S',
      labels: ['printer'],
      steps: done(
        'tom',
        'maja',
        'Fixed',
        'Sensor recalibrated, printed a full roll without a blank.',
      ),
    },
    {
      title: 'Frayed cable on the goods-in scanner',
      type: 'Request',
      by: 'jan',
      assignee: 'olek',
      priority: 'medium',
      size: 'XS',
      labels: ['scanner'],
      steps: done('olek', 'jan', 'Replaced'),
    },
    {
      title: 'Handheld H-04 will not boot',
      type: 'Fault',
      by: 'olek',
      assignee: 'olek',
      priority: 'medium',
      size: 'S',
      labels: ['handheld'],
      steps: done('olek', 'maja', 'Replaced', 'Swapped for a spare, H-04 goes back for repair.'),
    },
    {
      title: 'Emergency stop sign by the conveyor scanner',
      type: 'Request',
      by: 'maja',
      assignee: 'tom',
      priority: 'high',
      size: 'XS',
      labels: ['safety'],
      steps: done('tom', 'anna', 'Fixed'),
    },
    {
      title: 'Gate 2 scanner offline again',
      type: 'Fault',
      by: 'olek',
      assignee: null,
      priority: 'medium',
      size: null,
      labels: ['scanner', 'network'],
      steps: [['Closed', 'jan', { resolution: 'Duplicate', note: 'Same fault as DPF-13.' }]],
    },
    {
      title: 'Colour label printer for marketing samples',
      type: 'Request',
      by: 'tom',
      assignee: null,
      priority: 'lowest',
      size: null,
      labels: ['printer'],
      steps: [
        [
          'Closed',
          'maja',
          { resolution: "Won't do", note: 'Not a depot need, marketing orders its own.' },
        ],
      ],
    },
    // Depot floor's one epic, with the three network issues in it: one of the two epics that deliver the idea "Drivers can work a whole shift without signal".
    {
      title: 'Handhelds sync again the moment a van is back in the yard',
      type: 'Epic',
      by: 'maja',
      assignee: 'jan',
      priority: 'high',
      size: 'L',
      labels: ['network'],
      children: [
        'Wireless dead spot behind racking row 12',
        'Second access point for the loading yard',
        'Gate 2 scanner drops off the network every hour',
      ],
      description: `Proof of delivery collected underground reaches the console at the gate, not when the driver remembers to sync.`,
    },
  ],
};

// ----- the Ideas board (Ideas design, "The demo seed"; the prototype's twenty-one ideas) -----

// The board's Members: each of them owns or posts something. Ewa N. stays off the board.
export const IDEA_MEMBERS = ['olek', 'piotr', 'jan', 'tom', 'maja'];

// The demo company's areas and customer segments: the template starts both fields empty (a template carries no company's words), so the seed adds these to its board, as a person does through the field's Options.
export const IDEA_OPTIONS = {
  area: ['Driver app', 'Customer portal', 'Planning', 'Billing', 'Depot'],
  segments: ['Parcel carriers', 'Grocery', 'Retail', 'Pharma'],
};

// The ideas in our order. `stage`: the template's statuses (New, waiting to be looked at; Being worked out; Being built; Shipped; Not doing). `horizon`: the template's option labels; `area`: one of `IDEA_OPTIONS.area`; `impact`, `effort`: 1 to 5 on the scale. `updates`: [who, health, sentence], posted in this order, so the last is the idea's health. `done`: [who moves it, the note]. `delivery`: the work that builds it, by project key and title.
export const IDEAS = [
  {
    title: 'Drivers can work a whole shift without signal',
    pitch:
      'The driver app keeps the day’s stops, photos and signatures, and sends them the moment signal is back.',
    by: 'olek',
    owner: 'jan',
    stage: 'Being built',
    horizon: 'Now',
    impact: 5,
    effort: 4,
    area: 'Driver app',
    updates: [
      ['jan', 'on_track', 'The offline queue works on the bench; the tunnel test is next.'],
      [
        'jan',
        'at_risk',
        'Photos queue up underground, but signatures time out after twenty minutes without signal.',
      ],
      ['jan', 'on_track', 'Tunnel test passed at the Northgate depot; car parks are next week.'],
    ],
    delivery: [
      ['DSP', 'Driver app works offline in tunnels and car parks'],
      ['DPF', 'Handhelds sync again the moment a van is back in the yard'],
    ],
  },
  {
    title: 'Depot handover on a tablet, no paper',
    pitch:
      'Depots sign the day’s parcels over to drivers on a tablet, and the record is there when a customer asks.',
    by: 'anna',
    owner: 'piotr',
    stage: 'Being built',
    horizon: 'Now',
    impact: 4,
    effort: 3,
    area: 'Depot',
    updates: [
      [
        'piotr',
        'at_risk',
        'The signature pad draws off-centre on the small tablets; a fix is in review.',
      ],
    ],
    delivery: [
      ['DSP', 'Depot handover'],
      ['DSP', 'Map tiles stay blank after switching depots'],
    ],
  },
  {
    title: 'Invoices leave the console without an export by hand',
    pitch:
      'Finance stops copying the monthly export into the invoicing system; invoices go out in each customer’s time zone.',
    by: 'maja',
    owner: 'tom',
    stage: 'Being built',
    horizon: 'Now',
    impact: 4,
    effort: 4,
    area: 'Billing',
    updates: [
      [
        'tom',
        'at_risk',
        'The time zone is missing on older stops; we are filling it in from the depots’ addresses.',
      ],
      [
        'maja',
        'off_track',
        'Finance needs the customer’s time zone on every stop first; we are two weeks behind the date we gave.',
      ],
    ],
    delivery: [['DSP', 'Billing export']],
  },
  {
    title: 'Driver app speaks Polish and Ukrainian',
    pitch:
      'Many of our drivers read Polish or Ukrainian first; the app follows the language of the phone.',
    by: 'olek',
    owner: 'maja',
    stage: 'Being built',
    horizon: 'Now',
    impact: 3,
    effort: 1,
    area: 'Driver app',
    updates: [
      [
        'maja',
        'on_track',
        'Polish is with the drivers at two depots; the Ukrainian texts come back from the translator on Monday.',
      ],
    ],
  },
  {
    title: 'One stop sheet a driver reads in two seconds',
    pitch:
      'One screen per stop: the name, the door, the parcels and what the customer asked for, in type that reads at arm’s length.',
    by: 'jan',
    owner: 'anna',
    stage: 'Being built',
    horizon: 'Now',
    impact: 3,
    effort: 2,
    area: 'Driver app',
    updates: [
      [
        'anna',
        'on_track',
        'Designs agreed with three drivers; building starts when the offline work lands.',
      ],
    ],
    delivery: [['DSP', 'Stop sheet redesign']],
  },
  {
    title: 'Customers see a live arrival window',
    pitch:
      'The customer gets a 30-minute window that tightens as the van comes closer, instead of “between 8 and 6”.',
    by: 'olek',
    owner: 'olek',
    stage: 'Being worked out',
    horizon: 'Now',
    impact: 5,
    effort: 5,
    area: 'Customer portal',
    updates: [
      ['olek', 'on_track', 'Two grocery customers will try a 30-minute window with us in January.'],
    ],
  },
  {
    title: 'One planner for two depots',
    pitch:
      'A planner who runs Northgate and Riverside plans both from one screen and moves a van between them.',
    by: 'anna',
    owner: 'maja',
    stage: 'Being worked out',
    horizon: 'Next',
    impact: 4,
    effort: 4,
    area: 'Planning',
    updates: [
      [
        'maja',
        'at_risk',
        'The depots disagree on who owns a shared van; we need that rule before we build.',
      ],
    ],
  },
  {
    title: 'Depot floor shows which bay a van is in',
    pitch:
      'Loaders see on the floor screen which bay each van stands in, so nobody walks the yard to look.',
    by: 'piotr',
    owner: 'piotr',
    stage: 'Being built',
    horizon: 'Next',
    impact: 2,
    effort: 2,
    area: 'Depot',
    updates: [
      [
        'piotr',
        'on_track',
        'The first floor screen is up at Riverside; bay numbers come from the gate camera next.',
      ],
    ],
    delivery: [['DPF', 'Scanner profiles for the new pallet labels']],
  },
  {
    title: 'Pharma deliveries keep a temperature record',
    pitch:
      'Each cool box reports its temperature along the route, and the record goes with the delivery note.',
    by: 'olek',
    owner: 'tom',
    stage: 'Being worked out',
    horizon: 'Next',
    impact: 4,
    effort: 5,
    area: 'Driver app',
    updates: [
      [
        'tom',
        'on_track',
        'The sample sensor boxes arrive on 7 December; we test them on one pharma round.',
      ],
    ],
  },
  {
    title: 'Returns booked by the driver at the door',
    pitch:
      'The driver takes a return at the door and the label prints at the depot before the van is back.',
    by: 'olek',
    owner: 'piotr',
    stage: 'New, waiting to be looked at',
    horizon: 'Next',
    impact: 3,
    effort: 3,
    area: 'Driver app',
  },
  {
    title: 'Second delivery day booked by the customer',
    pitch:
      'When nobody is home, the customer picks the next day from the card’s link instead of calling us.',
    by: 'olek',
    owner: 'olek',
    stage: 'New, waiting to be looked at',
    horizon: 'Next',
    impact: 4,
    effort: 3,
    area: 'Customer portal',
  },
  {
    title: 'Customs papers travel with cross-border loads',
    pitch:
      'The customs documents are attached to the load in the console and reach the border with the driver.',
    by: 'maja',
    owner: 'tom',
    stage: 'Being worked out',
    horizon: 'Later',
    impact: 3,
    effort: 4,
    area: 'Planning',
    updates: [
      [
        'tom',
        'at_risk',
        'Waiting on the customs broker’s new file format; nothing to build before March.',
      ],
    ],
  },
  {
    title: 'Carbon report per customer, every month',
    pitch:
      'Each customer gets the emissions of their deliveries for the month, worked out from the routes we drove.',
    by: 'olek',
    owner: 'olek',
    stage: 'Being worked out',
    horizon: 'Later',
    impact: 3,
    effort: 3,
    area: 'Billing',
    updates: [
      [
        'olek',
        'on_track',
        'Two customers asked for it in tenders; we are waiting on the fuel data.',
      ],
    ],
  },
  {
    title: 'Fuel cards matched against routes',
    pitch:
      'Finance sees which fuel was bought off the route without checking the receipts by hand.',
    by: 'tom',
    owner: 'tom',
    stage: 'New, waiting to be looked at',
    horizon: 'Later',
    impact: 3,
    effort: 2,
    area: 'Billing',
  },
  {
    title: 'Drivers swap shifts in the app',
    pitch: 'A driver offers a shift, a colleague takes it, and the planner approves with one tap.',
    by: 'piotr',
    owner: 'maja',
    stage: 'New, waiting to be looked at',
    horizon: 'Later',
    impact: 2,
    effort: 3,
    area: 'Driver app',
  },
  {
    title: 'Dispatchers see a van’s load before it leaves',
    pitch:
      'Dispatch sees how full each van is before it leaves the depot, and moves a stop when one is overloaded.',
    by: 'tom',
    owner: 'piotr',
    stage: 'New, waiting to be looked at',
    horizon: 'Later',
    impact: 3,
    effort: 3,
    area: 'Planning',
  },
  {
    title: 'A dark screen for the night shift at the depot',
    pitch:
      'The floor screens and the scanners switch to a dark screen after eight so loaders are not dazzled.',
    by: 'piotr',
    owner: 'anna',
    stage: 'New, waiting to be looked at',
    impact: 1,
    effort: 1,
    area: 'Depot',
  },
  {
    title: 'Weekly delivery summary for each customer',
    pitch:
      'Every Monday each customer gets last week’s deliveries, failures and reasons in one email.',
    by: 'olek',
    owner: null,
    stage: 'New, waiting to be looked at',
  },
  {
    title: 'Routes come in from the planner without a spreadsheet',
    pitch:
      'The next day’s routes arrive from the planning system on their own; nobody pastes a spreadsheet at six in the morning.',
    by: 'anna',
    owner: 'tom',
    stage: 'Shipped',
    horizon: 'Now',
    impact: 4,
    effort: 3,
    area: 'Planning',
    updates: [['tom', 'on_track', 'Live at two depots; the last three follow on Monday.']],
    done: ['tom', 'Live at every depot; the spreadsheet is retired.'],
    delivery: [['DSP', 'Drag stops between two routes in the planner']],
  },
  {
    title: 'Photos of damaged parcels reach the customer by themselves',
    pitch:
      'When a driver photographs a damaged parcel, the customer gets the photo with the delivery note.',
    by: 'olek',
    owner: 'maja',
    stage: 'Shipped',
    horizon: 'Now',
    impact: 3,
    effort: 2,
    area: 'Customer portal',
    updates: [['maja', 'on_track', 'With the first customers; claims are answered a day sooner.']],
    done: ['maja', 'Delivered to every customer; claims are answered a day sooner.'],
  },
  {
    title: 'Delivery notes printed at the depot',
    pitch: 'Each depot prints the delivery notes for the day so drivers carry paper copies.',
    by: 'piotr',
    owner: 'anna',
    stage: 'Not doing',
    area: 'Depot',
    done: [
      'anna',
      'Every customer we asked takes the digital note; printers at five depots would cost more than they save.',
    ],
  },
];
// The order the ideas are made in: the third is the first of our order, so it is IDEA-3 on a new board, as in the prototype.
// Dispatch's own Ideas (Ideas per project design, "The demo seed"): started by Anna, three ideas put in by Jan S. and Piotr; one with an At risk update by Jan, one delivered by Dispatch's issue of that title. Dispatch stays open to the organisation, so everyone who reads it reads them.
export const DISPATCH_IDEAS = [
  {
    by: 'jan',
    title: 'Dispatchers see which drivers are about to run out of hours',
    pitch:
      'The console warns a dispatcher before a driver passes their legal hours, so no route is planned that cannot be driven.',
  },
  {
    by: 'piotr',
    title: 'Skipped stops come back on the next day’s route by themselves',
    pitch: 'A stop the driver skips today lands on tomorrow’s plan without anyone retyping it.',
    updates: [
      [
        'jan',
        'at_risk',
        'The planning import drops the skipped flag on Mondays; we are looking at it with the depot.',
      ],
    ],
  },
  {
    by: 'jan',
    title: 'Customers get an arrival time that moves with the route',
    pitch: 'When a stop is skipped the remaining arrival times move, and customers are told.',
    delivery: 'Recalculate ETAs when a stop is skipped',
  },
];

export const IDEA_CREATION = [1, 2, 0, ...IDEAS.keys()].filter(
  (index, at, all) => all.indexOf(index) === at,
);

/** Whether `steps` (from To do) only take moves a workflow allows: `workflow` maps a status to the statuses it may be reached from; a status it does not name is reachable from any. */
export function followsWorkflow(steps, workflow, from = 'To do') {
  for (const [to] of steps) {
    if (workflow[to] && !workflow[to].includes(from)) return false;
    from = to;
  }
  return true;
}

// Files on four seeded issues (attachments design), all telling the signature pad's story at the Riverside depot. The files are the flows' invented ones in e2e/fixtures/attachments/, read from there so the repository keeps one copy; a PDF's or video's poster, which the uploader's browser makes in the app, comes from scripts/demo-files/ (page one and the first frame, made once with sips and ffmpeg). `description` puts pictures in the issue's text (held, then taken by its uploader's save, as a paste is); `strip` attaches files to the issue; a comment carries a picture in its text or a `file` as a row. An issue that has files already is skipped.
export const FIXTURES = new URL('../e2e/fixtures/attachments/', import.meta.url);
export const POSTERS = new URL('./demo-files/', import.meta.url);
export const posterOf = (name) =>
  /\.(pdf|mp4)$/.test(name) ? name.replace(/\.\w+$/, '.poster.jpg') : null;
export const FILES = [
  {
    project: 'DSP',
    title: 'Depot handover',
    description: {
      by: 'piotr',
      text: 'The signature pad on the 8-inch tablets, before and after the fix:',
      pictures: ['pad-off-centre.png', 'pad-after-fix.png'],
    },
    strip: [
      ['anna', 'handover-sheet-riverside.pdf'],
      ['piotr', 'pad-sizes.csv'],
    ],
  },
  {
    project: 'DSP',
    title: 'Signature photo uploads fail on slow connections',
    strip: [
      ['maja', 'rotation-riverside.mp4'],
      ['tom', 'signature-trace.zip'],
    ],
  },
  {
    project: 'DSP',
    title: 'Offline queue for proof of delivery in the driver app',
    comments: [
      {
        by: 'jan',
        body: 'This is the screen the queue has to keep: the Riverside tablet this morning.',
        picture: 'tablet-8in-depot.jpg',
      },
      {
        by: 'olek',
        body: 'What Riverside fills in by hand today when a signature does not get through.',
        file: 'handover-sheet-riverside.pdf',
      },
    ],
  },
  {
    project: 'DPF',
    title: 'Handhelds lose the time after a full discharge',
    strip: [['olek', 'tablet-8in-depot.jpg']],
  },
];

/** The names of the files an entry of FILES puts on its issue, in the order it sends them. */
export const filesOf = (item) => [
  ...(item.description?.pictures ?? []),
  ...(item.strip ?? []).map(([, name]) => name),
  ...(item.comments ?? []).map((comment) => comment.picture ?? comment.file),
];

// ----- talking to wilco -----

const BASE = (process.env.WILCO_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
let origin = new URL(BASE).origin;

class ApiError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} answered ${status}: ${JSON.stringify(body)}`);
    this.status = status;
    this.code = body?.code;
  }
}

/** One request as a person (their cookie), or as nobody. A body of bytes (a file) goes as it is, with `type`; any other as JSON. Answers the parsed body, or null for an empty one. */
async function api(person, method, path, body, type = 'application/octet-stream') {
  const bytes = body instanceof Uint8Array;
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': bytes ? type : 'application/json' }),
      ...(method === 'GET' ? {} : { origin }),
      ...(person?.cookie ? { cookie: person.cookie } : {}),
    },
    body: body === undefined || bytes ? body : JSON.stringify(body),
  });
  const text = await response.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!response.ok) throw new ApiError(method, path, response.status, parsed);
  if (person) {
    const cookies = response.headers.getSetCookie().map((line) => line.split(';')[0]);
    if (cookies.length) person.cookie = cookies.join('; ');
  }
  return parsed;
}

/** A 429 is waited out for the seconds the answer names (Better Auth sends X-Retry-After), a few times, before the seed stops. */
export async function signIn(person, tries = 4) {
  let response;
  for (let attempt = 1; ; attempt++) {
    response = await fetch(`${BASE}/api/auth/dev/sign-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ email: person.email, name: person.name }),
    });
    const seconds = Number(
      response.headers.get('x-retry-after') ?? response.headers.get('retry-after') ?? NaN,
    );
    if (response.status !== 429 || attempt === tries || !(seconds >= 0)) break;
    console.log(
      `  The development sign-in refused ${person.email} for too many requests: waiting ${seconds} s as it asks, then trying again (${attempt} of ${tries - 1}).`,
    );
    await response.text();
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
  if (!response.ok)
    throw new Error(
      `The development sign-in refused ${person.email}: ${response.status} ${await response.text()}`,
    );
  person.cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
  const me = await api(person, 'GET', '/api/v1/me');
  person.id = me.user.id;
  person.role = me.organisationRole;
}

/** The origin the API takes writes from is exactly its WILCO_BASE_URL's: the address asked, or its localhost / 127.0.0.1 twin. An empty project body is refused for its origin before it is read, so the probe writes nothing. */
async function findOrigin(person) {
  const url = new URL(BASE);
  const twin = new URL(BASE);
  twin.hostname = url.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  for (const candidate of [process.env.WILCO_ORIGIN, url.origin, twin.origin].filter(Boolean)) {
    origin = candidate;
    try {
      await api(person, 'POST', '/api/v1/projects', {});
    } catch (error) {
      if (error.code !== 'origin_not_allowed') return;
    }
  }
  throw new Error(`No origin was accepted. Set WILCO_ORIGIN to the instance's WILCO_BASE_URL.`);
}

const day = (today, days) => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

// ----- the organisation -----

/** The demo's organisation: an invented haulage firm, the one Dispatch and Depot floor work for. */
export const ORGANISATION_NAME = 'Saltmarsh Haulage';

/** Names the organisation as the demo's once: only while it still has the name a new instance starts with (`wilco`, migration 0002), so a name someone chose is kept and a second run changes nothing. Answers whether it renamed. */
export async function nameOrganisation(anna) {
  const organisation = await api(anna, 'GET', '/api/v1/organisation');
  if (organisation.name !== 'wilco') return false;
  await api(anna, 'PATCH', '/api/v1/organisation', {
    version: organisation.version,
    name: ORGANISATION_NAME,
  });
  return true;
}

// ----- building a project -----

async function existing(anna, key) {
  try {
    return await api(anna, 'GET', `/api/v1/projects/${key}`);
  } catch (error) {
    if (error.code === 'project_not_found' || error.status === 404) return null;
    throw error;
  }
}

async function createProject(people, spec) {
  const anna = people.anna;
  await api(anna, 'POST', '/api/v1/projects', {
    key: spec.key,
    name: spec.name,
    template: spec.template,
    description: spec.description,
    visibility: 'organisation',
  });
  for (const [who, role] of Object.entries(spec.members))
    await api(anna, 'PUT', `/api/v1/projects/${spec.key}/members/${people[who].id}`, { role });
}

/** Creates the issues in order, each by its reporter, with its custom values and its edits; answers the live issues by index. */
async function createIssues(people, project, spec, fields, today) {
  const typeId = (name) => project.types.find((type) => type.name === name).id;
  const issues = [];
  for (const item of spec.issues) {
    const by = people[item.by];
    let issue = await api(by, 'POST', `/api/v1/projects/${spec.key}/issues`, {
      title: item.title,
      description: item.description ?? '',
      typeId: typeId(item.type),
      assigneeId: item.assignee ? people[item.assignee].id : null,
      priority: item.priority,
      labels: item.labels,
      size: item.size,
    });
    const customValues = {};
    const customer = fields.customer?.options.find(
      (option) => option.label === item.customer && !option.retired,
    );
    if (customer) customValues[fields.customer.id] = customer.id;
    if (item.due !== undefined && fields.due) customValues[fields.due.id] = day(today, item.due);
    if (Object.keys(customValues).length)
      issue = await api(by, 'PATCH', `/api/v1/issues/${issue.key}`, {
        version: issue.version,
        customValues,
      });
    issues.push(issue);
  }
  return issues;
}

async function edit(people, issues, index, [who, change]) {
  const issue = issues[index];
  const body = { version: issue.version, ...change };
  if ('assignee' in change) {
    delete body.assignee;
    body.assigneeId = change.assignee ? people[change.assignee].id : null;
  }
  issues[index] = await api(people[who], 'PATCH', `/api/v1/issues/${issue.key}`, body);
}

async function walk(people, issues, index, steps, statusId) {
  for (const [status, who, extra = {}] of steps ?? []) {
    const issue = issues[index];
    issues[index] = await api(people[who], 'POST', `/api/v1/issues/${issue.key}/transition`, {
      version: issue.version,
      toStatusId: statusId(status),
      ...extra,
    });
  }
}

async function place(person, key, keys, sprint) {
  if (keys.length)
    await api(person, 'POST', `/api/v1/projects/${key}/order`, { keys, sprint, at: 'bottom' });
}

/** Gives each epic its colour (Anna, an Admin: the automatic one is the first free of five) and puts its issues in it through the order, which keeps their places (epics design). */
async function epicsOf(people, spec, issues) {
  const { anna, piotr } = people;
  for (const [i, item] of spec.issues.entries()) {
    if (item.type !== 'Epic' || !item.color) continue;
    const epic = issues[i];
    if (epic.epicColor !== item.color)
      issues[i] = await api(anna, 'PATCH', `/api/v1/issues/${epic.key}`, {
        version: epic.version,
        epicColor: item.color,
      });
  }
  const keyOf = (title) => issues[spec.issues.findIndex((item) => item.title === title)].key;
  const byEpic = Object.groupBy(
    spec.issues.flatMap((item, i) => (item.epic ? [{ epic: item.epic, key: issues[i].key }] : [])),
    (child) => child.epic,
  );
  for (const [epic, children] of Object.entries(byEpic))
    await api(piotr, 'POST', `/api/v1/projects/${spec.key}/order`, {
      keys: children.map((child) => child.key),
      parent: keyOf(epic),
    });
}

/** A version 7 UUID, as the web chooses an upload's id (e2e/attachments.ts): the time in its first 48 bits, then random bits. */
function uuidv7() {
  const hex = Date.now().toString(16).padStart(12, '0') + randomUUID().replace(/-/g, '').slice(12);
  const digits = hex.split('');
  digits[12] = '7';
  digits[16] = ((parseInt(digits[16], 16) & 0x3) | 0x8).toString(16);
  const v = digits.join('');
  return `${v.slice(0, 8)}-${v.slice(8, 12)}-${v.slice(12, 16)}-${v.slice(16, 20)}-${v.slice(20, 32)}`;
}

/** Uploads a file of FIXTURES to an issue as a person, with its poster for a PDF or a video, as the app does; answers its address in stored text. */
async function upload(person, key, name, held = false) {
  const query = new URLSearchParams({ id: uuidv7(), name, ...(held ? { held: 'true' } : {}) });
  const bytes = await readFile(new URL(name, FIXTURES));
  const { id } = await api(person, 'POST', `/api/v1/issues/${key}/attachments?${query}`, bytes);
  const poster = posterOf(name);
  if (poster)
    await api(
      person,
      'PUT',
      `/api/v1/attachments/${id}/poster`,
      await readFile(new URL(poster, POSTERS)),
      'image/jpeg',
    );
  return `/api/v1/attachments/${id}`;
}

/** Puts FILES' entries of a project on their issues, found by title; an issue that is not there or has files already is skipped. Answers "DSP-12" and the number of files for each issue it filled. */
async function attachFiles(people, project) {
  const filled = [];
  for (const item of FILES.filter((each) => each.project === project)) {
    const found = await api(
      people.anna,
      'GET',
      `/api/v1/projects/${project}/issues?text=${encodeURIComponent(item.title)}`,
    ).catch(() => null);
    const key = found?.items?.find((issue) => issue.title === item.title)?.key;
    if (!key) {
      console.log(`  "${item.title}" is not in ${project}: no files for it.`);
      continue;
    }
    const { items } = await api(people.anna, 'GET', `/api/v1/issues/${key}/attachments`);
    if (items.length) continue;
    if (item.description) {
      const by = people[item.description.by];
      const links = [];
      for (const name of item.description.pictures)
        links.push(`![${name}](${await upload(by, key, name, true)})`);
      const issue = await api(by, 'GET', `/api/v1/issues/${key}`);
      await api(by, 'PATCH', `/api/v1/issues/${key}`, {
        version: issue.version,
        description: [issue.description, item.description.text, ...links]
          .filter(Boolean)
          .join('\n\n'),
      });
    }
    for (const [who, name] of item.strip ?? []) await upload(people[who], key, name);
    for (const { by, body, picture, file } of item.comments ?? []) {
      const person = people[by];
      const address = await upload(person, key, picture ?? file, true);
      await api(
        person,
        'POST',
        `/api/v1/issues/${key}/comments`,
        picture
          ? { body: `${body}\n\n![${picture}](${address})` }
          : { body, attachments: [address.split('/').at(-1)] },
      );
    }
    filled.push([key, filesOf(item).length]);
  }
  return filled;
}

// Dispatch's releases (release planning design), for the guide's "Plan and ship a release": 1.0 shipped with its notes; 1.1 next, with a target in six days, a line and planned issues (one added by Maja W. after the target was set); 1.2 with the Billing export epic's issues; 1.3 empty; two planned issues Done. Issues are found by title. Skipped once Dispatch has any release but its first.
export const DISPATCH_RELEASES = {
  shipped: {
    name: '1.0',
    description:
      'Planner basics: drag stops between routes, shift windows on the timeline, the manifest as CSV.',
  },
  next: {
    name: '1.1',
    target: 6,
    description: 'Drivers keep working without a signal, and the planner follows skipped stops.',
    planned: [
      ['piotr', 'Recalculate ETAs when a stop is skipped'],
      ['piotr', 'Live driver positions refresh every 15 seconds'],
      ['piotr', 'Offline queue for proof of delivery in the driver app'],
      ['piotr', 'Push notification arrives twice when a route is reassigned'],
      ['piotr', 'Stop list jumps to the top after marking a delivery'],
      ['piotr', 'Signature photo uploads fail on slow connections'],
      ['piotr', 'Filter the map by vehicle type'],
    ],
    late: ['maja', 'Audit trail for manual ETA overrides'],
    done: [
      'Stop list jumps to the top after marking a delivery',
      'Push notification arrives twice when a route is reassigned',
    ],
  },
  later: [
    { name: '1.2', target: 20, epic: 'Billing export', by: 'maja' },
    { name: '1.3', by: 'maja' },
  ],
};

async function keyByTitle(person, project, title) {
  const found = await api(
    person,
    'GET',
    `/api/v1/projects/${project}/issues?text=${encodeURIComponent(title)}`,
  );
  // A title the seed edits later ("… to another driver") still starts with the spec's.
  const key = found.items.find((issue) => issue.title.startsWith(title))?.key;
  if (!key) throw new Error(`"${title}" is not in ${project}.`);
  return key;
}

/** Writes DISPATCH_RELEASES once; answers what it did, or null when Dispatch has releases already (or is not there). */
async function seedReleases(people) {
  const { shipped, next, later } = DISPATCH_RELEASES;
  const path = `/api/v1/projects/${DISPATCH.key}/releases`;
  const now = await api(people.piotr, 'GET', path).catch(() => null);
  if (!now || now.releases.length > 0) return null;
  const { today } = await api(people.piotr, 'GET', `/api/v1/projects/${DISPATCH.key}/sprints`);
  const { piotr, jan } = people;
  await api(piotr, 'POST', `${path}/${shipped.name}/ship`, { unfinished: 'move' });
  const first = await api(piotr, 'GET', `${path}/${shipped.name}`);
  await api(piotr, 'PATCH', `${path}/${shipped.name}`, {
    version: first.version,
    description: shipped.description,
  });
  const keys = [];
  for (const [, title] of next.planned) keys.push(await keyByTitle(piotr, DISPATCH.key, title));
  await api(piotr, 'PUT', `/api/v1/projects/${DISPATCH.key}/release-issues`, {
    release: next.name,
    keys,
  });
  const planned = await api(piotr, 'GET', `${path}/${next.name}`);
  await api(piotr, 'PATCH', `${path}/${next.name}`, {
    version: planned.version,
    target: day(today, next.target),
    description: next.description,
  });
  const [lateBy, lateTitle] = next.late;
  await api(people[lateBy], 'PUT', `/api/v1/projects/${DISPATCH.key}/release-issues`, {
    release: next.name,
    keys: [await keyByTitle(people[lateBy], DISPATCH.key, lateTitle)],
  });
  for (const release of later) {
    const by = people[release.by];
    await api(by, 'POST', path, {
      name: release.name,
      ...(release.target ? { target: day(today, release.target) } : {}),
    });
    if (release.epic)
      await api(by, 'PUT', `/api/v1/projects/${DISPATCH.key}/release-issues`, {
        release: release.name,
        epic: await keyByTitle(by, DISPATCH.key, release.epic),
      });
  }
  const project = await api(jan, 'GET', `/api/v1/projects/${DISPATCH.key}`);
  const done = project.statuses.find((status) => status.name === 'Done').id;
  for (const title of next.done) {
    const key = await keyByTitle(jan, DISPATCH.key, title);
    const issue = await api(jan, 'GET', `/api/v1/issues/${key}`);
    await api(jan, 'POST', `/api/v1/issues/${key}/transition`, {
      version: issue.version,
      toStatusId: done,
    });
  }
  return `${shipped.name} shipped, ${next.name} next, ${later.map((release) => release.name).join(' and ')} planned`;
}

/** Stamps Anna's visit to the board, so the changes made after it are marked for her. */
async function annaVisits(anna, key) {
  const board = await api(anna, 'GET', `/api/v1/projects/${key}/board`);
  await api(anna, 'POST', `/api/v1/projects/${key}/board/visit`, { readAt: board.readAt });
}

async function seedDispatch(people, fields, attached) {
  const spec = DISPATCH;
  const { anna, piotr, tom, jan } = people;
  await createProject(people, spec);
  let project = await api(anna, 'GET', `/api/v1/projects/${spec.key}`);
  for (const field of [fields.customer, fields.due].filter(Boolean)) {
    const settings = await api(anna, 'PUT', `/api/v1/projects/${spec.key}/fields/${field.id}`, {
      version: project.configVersion,
      enabled: true,
      required: false,
      typeIds: null,
    });
    project = settings.project;
  }
  const statusId = (name) => project.statuses.find((status) => status.name === name).id;
  const { today } = await api(anna, 'GET', `/api/v1/projects/${spec.key}/sprints`);
  const issues = await createIssues(people, project, spec, fields, today);
  await epicsOf(people, spec, issues);
  const indexes = (plan) => spec.issues.flatMap((item, i) => (item.plan === plan ? [i] : []));
  const keysOf = (plan) => indexes(plan).map((i) => issues[i].key);
  const work = async (plan) => {
    for (const i of indexes(plan)) {
      for (const change of spec.issues[i].edits ?? []) await edit(people, issues, i, change);
      await walk(people, issues, i, spec.issues[i].steps, statusId);
    }
  };

  // Sprint 1 runs from today; its work is done, one issue is not, and it ends early: the unfinished issue moves on to Sprint 2, which then starts today.
  await api(piotr, 'POST', `/api/v1/projects/${spec.key}/sprints`, {
    startDate: today,
    weeks: 2,
    goal: spec.sprints.past,
  });
  await place(piotr, spec.key, keysOf('past'), 1);
  await work('past');
  await api(piotr, 'POST', `/api/v1/projects/${spec.key}/sprints`, { goal: spec.sprints.active });
  await place(piotr, spec.key, keysOf('active'), 2);
  await api(piotr, 'POST', `/api/v1/projects/${spec.key}/sprints/1/end`);
  await api(anna, 'POST', `/api/v1/projects/${spec.key}/sprints`, { goal: spec.sprints.next });
  await place(anna, spec.key, keysOf('next'), 3);
  await work('active');
  await work('next');
  await work('backlog');

  // The files before Anna's visit, so the board marks only the three changes below.
  attached.push(...(await attachFiles(people, spec.key)));
  // Changes after Anna's last look at the board: three cards of the running sprint.
  await annaVisits(anna, spec.key);
  const find = (title) => spec.issues.findIndex((item) => item.title === title);
  await edit(people, issues, find('Webhook for route changes'), ['piotr', { priority: 'high' }]);
  await edit(people, issues, find('Filter the map by vehicle type'), ['tom', { assignee: 'tom' }]);
  await walk(
    people,
    issues,
    find('Filter the map by vehicle type'),
    [['In progress', 'tom']],
    statusId,
  );
  await edit(people, issues, find('Push notification arrives twice when a route is reassigned'), [
    'jan',
    { title: 'Push notification arrives twice when a route is reassigned' },
  ]);
  // Read back as they are now, since a sprint move does not answer the issue.
  // The deleted ones last, as their Admins delete them: they leave the lists and the board.
  for (const [i, item] of spec.issues.entries())
    if (item.deleted) await api(people[item.deleted], 'DELETE', `/api/v1/issues/${issues[i].key}`);
  for (const [i, issue] of issues.entries())
    if (!spec.issues[i].deleted) issues[i] = await api(anna, 'GET', `/api/v1/issues/${issue.key}`);
  const count = (test) =>
    issues.filter((issue, i) => !spec.issues[i].deleted && test(issue)).length;
  const deleted = spec.issues.filter((item) => item.deleted).length;
  return `${issues.length - deleted} issues and ${deleted} deleted: Sprint 1 ended early with ${keysOf('past').length} (one carried over), Sprint 2 active with ${count((issue) => issue.sprint?.number === 2)}, Sprint 3 planned with ${count((issue) => issue.sprint?.number === 3)}, ${count((issue) => !issue.sprint && !issue.resolvedAt)} in the backlog; 4 epics, ${spec.issues.filter((item) => item.epic).length} issues in them; fields Customer and Due on; 3 cards changed after Anna's last board visit`;
}

async function seedDepot(people, fields, attached) {
  const spec = DEPOT;
  const { anna, maja } = people;
  await createProject(people, spec);
  const base = `/api/v1/projects/${spec.key}`;
  let project = await api(maja, 'GET', base);
  const settle = (settings) => (project = settings.project);
  const version = () => project.configVersion;

  // Types: Task becomes Request, and faults get a type of their own.
  const task = project.types.find((type) => type.name === 'Task');
  settle(
    await api(maja, 'PATCH', `${base}/types/${task.id}`, { version: version(), name: 'Request' }),
  );
  settle(
    await api(maja, 'POST', `${base}/types`, {
      version: version(),
      name: 'Fault',
      icon: 'bug',
      level: 'standard',
    }),
  );
  // An epic type of its own, for the one epic that groups the yard's network work.
  settle(
    await api(maja, 'POST', `${base}/types`, {
      version: version(),
      name: 'Epic',
      icon: 'epic',
      level: 'epic',
    }),
  );
  if (fields.due)
    settle(
      await api(maja, 'PUT', `${base}/fields/${fields.due.id}`, {
        version: version(),
        enabled: true,
        required: false,
        typeIds: null,
      }),
    );

  // Statuses: In progress becomes Doing; the rest are added, then put in the flow's order.
  const renamed = { 'To do': 'To do', 'In progress': 'Doing', Done: 'Done' };
  for (const status of project.statuses) {
    const target = DEPOT_STATUSES.find((wanted) => wanted.name === renamed[status.name]);
    if (target.name === status.name && !target.resolutions) continue;
    settle(
      await api(maja, 'PATCH', `${base}/statuses/${status.id}`, {
        version: version(),
        name: target.name,
        color: target.color,
        ...(target.resolutions ? { resolutions: target.resolutions } : {}),
      }),
    );
  }
  for (const wanted of DEPOT_STATUSES)
    if (!project.statuses.some((status) => status.name === wanted.name))
      settle(await api(maja, 'POST', `${base}/statuses`, { version: version(), ...wanted }));
  const statusId = (name) => project.statuses.find((status) => status.name === name).id;
  settle(
    await api(maja, 'PUT', `${base}/statuses/order`, {
      version: version(),
      ids: DEPOT_STATUSES.map((status) => statusId(status.name)),
    }),
  );
  settle(
    await api(maja, 'PUT', `${base}/workflow`, {
      version: version(),
      targets: DEPOT_STATUSES.map(({ name }) => ({
        toStatusId: statusId(name),
        from: DEPOT_WORKFLOW[name] ? DEPOT_WORKFLOW[name].map(statusId) : 'any',
      })),
    }),
  );

  const { today } = await api(anna, 'GET', `${base}/sprints`);
  const issues = await createIssues(people, project, spec, fields, today);
  for (const [i, item] of spec.issues.entries()) {
    for (const change of item.edits ?? []) await edit(people, issues, i, change);
    await walk(people, issues, i, item.steps, statusId);
  }
  // The epic's issues go in it through the order, which keeps their places (epics design).
  for (const [i, item] of spec.issues.entries())
    if (item.children)
      await api(maja, 'POST', `${base}/order`, {
        keys: item.children.map(
          (title) => issues[spec.issues.findIndex((each) => each.title === title)].key,
        ),
        parent: issues[i].key,
      });
  // The safety issue goes to the top of the queue.
  const top = spec.issues.findIndex((item) => item.top);
  await api(maja, 'POST', `${base}/order`, { keys: [issues[top].key], sprint: null, at: 'top' });

  attached.push(...(await attachFiles(people, spec.key)));
  await annaVisits(anna, spec.key);
  await edit(people, issues, 0, ['maja', { priority: 'highest', assignee: 'olek' }]);
  await walk(people, issues, 4, [['Doing', 'olek']], statusId);
  const count = (status) => issues.filter((issue) => issue.status.name === status).length;
  return `${issues.length} issues, one an epic of three (${DEPOT_STATUSES.map(({ name }) => `${name} ${count(name)}`).join(', ')}); types Request, Fault and Epic; Review and Waiting for parts only from Doing, Done only from Review; 2 cards changed after Anna's last board visit`;
}

/** The Ideas board as "The demo seed" writes it: the project from the template (Anna, the organisation's Owner) with its five Members, the Area and Customer segments options of `IDEA_OPTIONS` its fields lack, then the ideas in `IDEA_CREATION`'s order, each by whoever raised it, with its owner and fields; its status updates in order; its stage, a done idea's with the note of whoever moved it; then our order, and the delivers links to Dispatch's and Depot floor's work found by title (a title that is not there is said and skipped). Everything is written now, so no delivery issue was done a week ago and "from … a week ago" never shows on seeded data; the flows that need it set `resolved_at` back in their own fixture. Answers what it made. */
async function seedIdeas(people, board) {
  const { anna } = people;
  if (!board) {
    // A flow running beside the seed may make the board after the look above: then the seed fills that one.
    await api(anna, 'POST', '/api/v1/projects', {
      key: 'IDEA',
      name: 'Ideas',
      template: 'ideas',
    }).catch((error) => {
      if (error.code !== 'ideas_board_exists') throw error;
    });
    board = await api(anna, 'GET', '/api/v1/ideas');
  }
  const key = board.project.key;
  for (const who of IDEA_MEMBERS)
    await api(anna, 'PUT', `/api/v1/projects/${key}/members/${people[who].id}`, { role: 'Member' });
  const fields = [...board.fields];
  for (const [role, labels] of Object.entries(IDEA_OPTIONS)) {
    const at = fields.findIndex((each) => each.role === role);
    const missing = labels.filter(
      (label) => at >= 0 && !fields[at].options.some((each) => each.label === label),
    );
    if (!missing.length) continue;
    // Every option the field has, then the new ones: the server never drops one.
    fields[at] = await api(anna, 'PATCH', `/api/v1/ideas/fields/${fields[at].id}`, {
      version: fields[at].version,
      options: [
        ...fields[at].options.map(({ id, label, color, retired }) => ({
          id,
          label,
          color,
          retired,
        })),
        ...missing.map((label) => ({ label, color: 'st-todo', retired: false })),
      ],
    });
  }
  const field = (role) => fields.find((each) => each.role === role);
  const option = (role, label) => field(role)?.options.find((each) => each.label === label)?.id;
  const level = (role, at) => field(role)?.options.filter((each) => !each.retired)[at - 1]?.id;
  const statusId = (name) => board.statuses.find((status) => status.name === name).id;

  const keys = [];
  for (const index of IDEA_CREATION) {
    const item = IDEAS[index];
    let idea = await api(people[item.by], 'POST', `/api/v1/projects/${key}/issues`, {
      title: item.title,
      description: item.pitch,
    });
    const customValues = {};
    for (const [role, id] of [
      ['horizon', item.horizon && option('horizon', item.horizon)],
      ['area', item.area && option('area', item.area)],
      ['impact', item.impact && level('impact', item.impact)],
      ['effort', item.effort && level('effort', item.effort)],
    ])
      if (id) customValues[field(role).id] = id;
    if (item.owner || Object.keys(customValues).length)
      idea = await api(people[item.by], 'PATCH', `/api/v1/issues/${idea.key}`, {
        version: idea.version,
        ...(item.owner ? { assigneeId: people[item.owner].id } : {}),
        ...(Object.keys(customValues).length ? { customValues } : {}),
      });
    for (const [who, health, body] of item.updates ?? [])
      await api(people[who], 'POST', `/api/v1/issues/${idea.key}/updates`, { health, body });
    if (item.stage !== board.statuses[0].name) {
      const [who, note] = item.done ?? [item.owner ?? item.by];
      // Read again: the updates may have moved its version on.
      idea = await api(people[who], 'GET', `/api/v1/issues/${idea.key}`);
      await api(people[who], 'POST', `/api/v1/issues/${idea.key}/transition`, {
        version: idea.version,
        toStatusId: statusId(item.stage),
        ...(note ? { note } : {}),
      });
    }
    keys[index] = idea.key;
  }
  await api(anna, 'POST', `/api/v1/projects/${key}/order`, { keys, sprint: null, at: 'bottom' });

  let links = 0;
  for (const [index, item] of IDEAS.entries())
    for (const [project, title] of item.delivery ?? []) {
      const found = await api(
        anna,
        'GET',
        `/api/v1/projects/${project}/issues?text=${encodeURIComponent(title)}`,
      ).catch(() => null);
      const work = found?.items?.find((issue) => issue.title === title);
      if (!work) {
        console.log(`  "${title}" is not in ${project}: ${keys[index]} is left without it.`);
        continue;
      }
      await api(anna, 'POST', `/api/v1/issues/${keys[index]}/links`, {
        as: 'delivered_by',
        other: work.key,
      });
      links += 1;
    }
  const updates = IDEAS.reduce((sum, item) => sum + (item.updates?.length ?? 0), 0);
  return `${IDEAS.length} ideas, ${updates} status updates, ${links} delivers links; Members ${IDEA_MEMBERS.map((who) => PEOPLE[who].name).join(', ')}; ${PEOPLE.ewa.name} in the organisation, off the board`;
}

/** Dispatch's own Ideas: Anna starts them (or finds them started), then the ideas not there yet go in. */
async function seedDispatchIdeas(people) {
  const { anna } = people;
  const { key } = await api(anna, 'POST', `/api/v1/projects/${DISPATCH.key}/ideas`, {});
  const board = await api(anna, 'GET', `/api/v1/projects/${DISPATCH.key}/ideas`);
  const there = new Set(board.items.map((item) => item.title));
  for (const item of DISPATCH_IDEAS) {
    if (there.has(item.title)) continue;
    const idea = await api(people[item.by], 'POST', `/api/v1/projects/${key}/issues`, {
      title: item.title,
      description: item.pitch,
    });
    for (const [who, health, body] of item.updates ?? [])
      await api(people[who], 'POST', `/api/v1/issues/${idea.key}/updates`, { health, body });
    if (item.delivery) {
      const found = await api(
        anna,
        'GET',
        `/api/v1/projects/${DISPATCH.key}/issues?text=${encodeURIComponent(item.delivery)}`,
      ).catch(() => null);
      const work = found?.items?.find((issue) => issue.title === item.delivery);
      if (work)
        await api(anna, 'POST', `/api/v1/issues/${idea.key}/links`, {
          as: 'delivered_by',
          other: work.key,
        });
      else
        console.log(
          `  "${item.delivery}" is not in ${DISPATCH.key}: ${idea.key} is left without it.`,
        );
    }
  }
  return `Dispatch's ideas (${key}): ${DISPATCH_IDEAS.map((item) => `“${item.title}”`).join(', ')}`;
}

/** The board as `GET /ideas` answers it to Anna, or null when there is none. */
async function existingBoard(anna, path = '/api/v1/ideas') {
  try {
    return await api(anna, 'GET', path);
  } catch (error) {
    if (error.code === 'ideas_board_not_found' || error.status === 404) return null;
    throw error;
  }
}

/** The organisation fields the demo uses: found by name when they exist (used as they are), created otherwise. A field of the same name and another type is left alone and not used. */
async function demoFields(anna, withCustomer) {
  const all = await api(anna, 'GET', '/api/v1/fields');
  const take = async (name, type, options) => {
    const found = all.find((field) => field.name === name && field.retiredAt === null);
    if (found) {
      if (found.type === type) return { field: found, created: false };
      console.log(`  A field "${name}" already exists as ${found.type}: the demo does not use it.`);
      return { field: null, created: false };
    }
    const field = await api(anna, 'POST', '/api/v1/fields', { name, type, options });
    return { field, created: true };
  };
  const customer = withCustomer
    ? await take(
        'Customer',
        'select',
        CUSTOMERS.map((label, i) => ({ label, color: OPTION_COLOURS[i] })),
      )
    : { field: null, created: false };
  const due = await take('Due', 'date');
  for (const [name, { field, created }] of [
    ['Customer', customer],
    ['Due', due],
  ])
    if (field)
      console.log(`  Field "${name}": ${created ? 'created' : 'already there, used as it is'}.`);
  return { customer: customer.field, due: due.field };
}

async function main() {
  console.log(`wilco demo seed against ${BASE}`);
  let methods;
  try {
    methods = await api(null, 'GET', '/api/v1/auth/methods');
  } catch (error) {
    throw new Error(`No wilco answered at ${BASE} (${error.message}). Set WILCO_URL.`);
  }
  if (!methods?.dev)
    throw new Error(
      'This instance does not offer the development sign-in (DEV_SIGN_IN=true, never in production): the demo seed only fills development instances.',
    );

  const people = Object.fromEntries(
    Object.entries(PEOPLE).map(([key, person]) => [key, { ...person }]),
  );
  await signIn(people.anna);
  if (people.anna.role !== 'Owner')
    throw new Error(
      `${people.anna.email} must be the organisation's Owner, and is ${people.anna.role}.`,
    );
  await findOrigin(people.anna);
  const named = await nameOrganisation(people.anna);
  if (named) console.log(`  Named the organisation ${ORGANISATION_NAME}.`);
  for (const person of Object.values(people)) if (person !== people.anna) await signIn(person);
  console.log(
    `  Signed in: ${Object.values(people)
      .map((person) => `${person.name} <${person.email}>`)
      .join(', ')}.`,
  );

  const todo = [];
  for (const [spec, seed] of [
    [DISPATCH, seedDispatch],
    [DEPOT, seedDepot],
  ]) {
    const found = await existing(people.anna, spec.key);
    if (found) console.log(`  ${spec.key} (${found.name}) already exists: skipped.`);
    else todo.push([spec, seed]);
  }
  // The board is skipped once it holds the seed's ideas; one made another way (by hand, or by a flow) gets them.
  const board = await existingBoard(people.anna);
  const titles = new Set(board?.items.map((item) => item.title));
  const ideasDone = board !== null && IDEAS.every((item) => titles.has(item.title));
  if (ideasDone)
    console.log(`  ${board.project.key} (the Ideas board) already holds its ideas: skipped.`);
  // Dispatch's own Ideas are skipped once they hold the seed's ideas (or Dispatch is not there to have them).
  const dispatchIdeas = await existingBoard(people.anna, `/api/v1/projects/${DISPATCH.key}/ideas`);
  const dispatchTitles = new Set(dispatchIdeas?.items.map((item) => item.title));
  const dispatchDone =
    dispatchIdeas !== null && DISPATCH_IDEAS.every((item) => dispatchTitles.has(item.title));
  if (dispatchDone)
    console.log(
      `  ${dispatchIdeas.project.key} (Dispatch's ideas) already holds its ideas: skipped.`,
    );
  const attached = [];
  if (todo.length) {
    const fields = await demoFields(
      people.anna,
      todo.some(([spec]) => spec === DISPATCH),
    );
    for (const [spec, seed] of todo) {
      const made = await seed(people, fields, attached);
      console.log(`  Created ${spec.key} (${spec.name}): ${made}.`);
    }
  }
  if (!ideasDone) {
    const made = await seedIdeas(people, board);
    console.log(`  ${board ? 'Filled' : 'Created'} the Ideas board: ${made}.`);
  }
  if (!dispatchDone) console.log(`  Started ${await seedDispatchIdeas(people)}.`);
  // Projects seeded before the files get them now; what was just attached is skipped.
  for (const spec of [DISPATCH, DEPOT]) attached.push(...(await attachFiles(people, spec.key)));
  const released = await seedReleases(people);
  if (released) console.log(`  Dispatch's releases: ${released}.`);
  if (attached.length)
    console.log(
      `  Attached ${attached.reduce((sum, [, count]) => sum + count, 0)} files to ${attached.map(([key]) => key).join(', ')}.`,
    );
  else if (!todo.length && ideasDone && dispatchDone && !released && !named) {
    console.log('Nothing to do.');
    return;
  }
  console.log(`Done. Sign in at ${origin} as ${PEOPLE.anna.email}.`);
}

if (import.meta.main)
  main().catch((error) => {
    console.error(`demo seed stopped: ${error.message}`);
    process.exitCode = 1;
  });
