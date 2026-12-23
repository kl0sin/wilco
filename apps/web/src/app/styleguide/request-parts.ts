import { Component } from '@angular/core';
import type { ActivityItem, IssueRequest, PersonRef } from '@wilco/contracts';
import { ActivitySection, type ComposerState } from '../issues/activity-section';
import { DescriptionCard } from '../issues/description-card';
import { DetailsRail, narrowWindow } from '../issues/details-rail';
import { RequestLine } from '../issues/request-line';
import { FLEET, fleetIssue } from '../issues/testing';
import { NOW } from '../ui/format/now';

const SAMPLE_NOW = new Date('2026-12-17T10:00:00.000Z');
const at = (minutes: number) => new Date(SAMPLE_NOW.getTime() + minutes * 60_000).toISOString();
const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
  name,
  image: null,
});
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const LENA = person(11, 'Lena P.');
const MAREK = person(12, 'Marek D.');
const OLA = person(13, 'Ola S.');

/** Request 14 of Northwind Logistics, its first reply due in 40 minutes (in its last quarter: the orange ring). */
const REQUEST: IssueRequest = {
  number: 14,
  kind: 'Something is broken',
  state: 'with_team',
  requester: LENA,
  company: {
    id: '019aa0c0-0000-7000-8000-000000000990',
    name: 'Northwind Logistics',
    mark: 'Northwind',
  },
  emailed: [LENA, MAREK],
  seenBy: [LENA, MAREK, OLA],
  sentAt: at(-160),
  follows: null,
  followedBy: [],
  clock: { kind: 'due', target: 'reply', at: at(40), soonAt: at(-20) },
  waitingSince: at(-160),
  waitingBy: 'Lena P.',
  firstReplyDueAt: at(40),
  firstRepliedAt: null,
  firstReplyMinutes: null,
  firstReplyTargetMinutes: 200,
  solveDueAt: at(6 * 24 * 60),
  solveMinutes: null,
  solveTargetMinutes: null,
  dayMinutes: 480,
  live: true,
  done: false,
  toldAt: null,
  toldWith: null,
  toldTo: [],
  solvedWhen: 'ships',
  fix: [],
  writeUntil: null,
  after: null,
};
/** What Lena wrote in New request: the issue's description. */
const DESCRIPTION =
  'Since Friday the route export leaves out the last stop of each route. We export at **6:00** for the morning vans.';
const LATE: IssueRequest = {
  ...REQUEST,
  clock: { kind: 'due', target: 'reply', at: at(-120), soonAt: at(-170) },
  firstReplyDueAt: at(-120),
};
/** The release that holds its fix, FLT-455, which blocks it. */
const IN_24 = { name: '2.4', target: '2026-12-24', project: null };
const REPLIED: IssueRequest = {
  ...REQUEST,
  firstRepliedAt: at(-40),
  firstReplyMinutes: 120,
  firstReplyTargetMinutes: 240,
  clock: { kind: 'due', target: 'solve', at: at(6 * 24 * 60), soonAt: at(5 * 24 * 60) },
  fix: [{ key: 'FLT-455', self: false, release: IN_24, environment: null, reopened: false }],
};
const WAITING: IssueRequest = {
  ...REQUEST,
  clock: { kind: 'waiting', since: at(-19 * 60) },
  firstReplyDueAt: null,
  firstReplyTargetMinutes: null,
  solveDueAt: null,
};
/** Request 12 follows request 10 (solved six days ago) and its customer wrote again after the first reply; request 13 follows it, in a project the reader cannot see. */
const FOLLOW_UP: IssueRequest = {
  ...REPLIED,
  number: 12,
  follows: {
    number: 10,
    key: 'FLT-441',
    title: 'Wrong depot on van WX 4420',
    solvedAt: at(-6 * 24 * 60),
  },
  followedBy: [{ number: 13, key: null, title: null }],
  waitingSince: at(-25),
  waitingBy: 'Marek D.',
};
/** Done, its fix in 2.4 not shipped yet: the customer hears at the ship (solved-when-shipped design). */
const HELD: IssueRequest = {
  ...REPLIED,
  state: 'fixed',
  done: true,
  clock: null,
  solveDueAt: at(-60),
  solveMinutes: 960,
  solveTargetMinutes: 1440,
};
const SOLVED: IssueRequest = {
  ...HELD,
  state: 'solved',
  toldAt: at(-50),
  toldWith: IN_24,
  toldTo: ['Lena P.', 'Marek D.'],
  fix: [],
};
/** Solved, then its customer wrote again within the week: the team's three answers under the hear line (a week to answer). */
const WROTE_AFTER: IssueRequest = {
  ...SOLVED,
  state: 'with_team',
  waitingSince: at(-35),
  waitingBy: 'Lena P.',
  writeUntil: '2026-12-23',
  after: 'solved',
};

/** A customer's message and the team's reply, as the stream holds them (newest first), after the two rows that tell the customer it is solved (solved-when-shipped design, "Activity"): by the ship that told it, and by wilco at Done. */
const told = (n: number, actor: PersonRef | null, release: string | null): ActivityItem => ({
  type: 'change',
  requestId: `019aa0c0-0000-7000-8000-00000000097${n}`,
  occurredAt: at(-10 * n),
  actor,
  via: actor ? 'web' : 'automation',
  clientName: null,
  changes: [
    {
      kind: 'request_told',
      field: null,
      oldId: null,
      newId: null,
      oldDisplay: null,
      newDisplay: release,
      told: { release, people: ['Lena P.', 'Marek D.'], closed: false },
    },
  ],
});
const STREAM: ActivityItem[] = [
  told(1, ANNA, '2.4'),
  told(2, null, null),
  {
    type: 'comment',
    id: '019aa0c0-0000-7000-8000-000000000981',
    issueKey: 'FLT-449',
    author: MAREK,
    occurredAt: at(-30),
    via: 'portal',
    clientName: null,
    body: 'The PDF works for now, thanks. Will the fix be in before Friday?',
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
    visibility: 'public',
    customer: { company: 'Northwind Logistics' },
  },
  {
    type: 'comment',
    id: '019aa0c0-0000-7000-8000-000000000982',
    issueKey: 'FLT-449',
    author: PIOTR,
    occurredAt: at(-60),
    via: 'web',
    clientName: null,
    body: 'Thanks, Marek. A fix is on its way; until then the PDF export has every stop.',
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
    visibility: 'public',
    customer: null,
  },
];

/** A customer's request on the team's issue page (Customer Service prototype round 3, screen 8): the line under the title in each of its times, the Description the customer wrote with its lock line, the Details rail's request rows with View as customer, and the Activity with the composer's two modes. Invented data only. */
@Component({
  selector: 'app-request-parts',
  imports: [ActivitySection, DescriptionCard, DetailsRail, RequestLine],
  providers: [{ provide: NOW, useValue: () => SAMPLE_NOW }],
  template: `
    <h3 i18n>
      The line under the title: due soon, late, replied, waiting without targets, Done with its fix
      on its way, solved, a follow-up whose customer wrote again, and a solved one written on after;
      under it when the customer hears, and the team's three answers
    </h3>
    <div class="lines">
      @for (request of lines; track $index) {
        <app-request-line [request]="request" />
      }
      <app-request-line [request]="wroteAfter" may reopens />
    </div>

    <h3 i18n>The Description and the Details rail of a request</h3>
    <div class="page">
      <app-description-card [description]="description" [customer]="'Northwind Logistics'" />
      <app-details-rail
        [narrow]="narrow()"
        [issue]="issue"
        [project]="project"
        [people]="[ANNA, PIOTR]"
      />
    </div>

    <h3 i18n>The Activity: an internal note by default</h3>
    <app-activity-section
      class="activity"
      [items]="stream"
      [statuses]="project.statuses"
      [request]="request"
      [composer]="composer('note')"
    />

    <h3 i18n>The Activity: a reply to the customer, open</h3>
    <app-activity-section
      class="activity"
      [items]="stream"
      [statuses]="project.statuses"
      [request]="request"
      [composer]="composer('reply')"
    />
  `,
  styles: `
    .lines {
      display: grid;
      gap: var(--space-12);
      margin-block-end: var(--space-24);
    }
    .page {
      --sample-rail: 360px;
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, var(--sample-rail));
      gap: var(--space-24);
      align-items: start;
      margin-block-end: var(--space-24);
    }
    .activity {
      --sample-activity: 760px;
      display: block;
      max-inline-size: var(--sample-activity);
      margin-block-end: var(--space-24);
    }
    @media (width < 640px) {
      .page {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class RequestParts {
  protected readonly ANNA = ANNA;
  protected readonly PIOTR = PIOTR;
  protected readonly narrow = narrowWindow();
  protected readonly project = FLEET;
  protected readonly request = REQUEST;
  protected readonly description = DESCRIPTION;
  protected readonly lines = [REQUEST, LATE, REPLIED, WAITING, HELD, SOLVED, FOLLOW_UP];
  protected readonly wroteAfter = WROTE_AFTER;
  protected readonly stream = STREAM;
  protected readonly issue = fleetIssue({
    reporter: LENA,
    request: REQUEST,
    customer: { company: 'Northwind', state: 'with_team', clock: REQUEST.clock },
  });

  protected composer(mode: 'note' | 'reply'): ComposerState {
    return {
      person: ANNA,
      may: 'write',
      projectName: 'Dispatch',
      open: mode === 'reply',
      draft: mode === 'reply' ? 'It goes out in Thursday’s release.' : '',
      restored: false,
      sending: false,
      status: null,
      readOnly: false,
      reply: { first: 'Lena P.', people: 'Lena P. and Marek D.', company: 'Northwind Logistics' },
      mode,
    };
  }
}
