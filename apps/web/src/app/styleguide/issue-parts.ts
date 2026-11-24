import { Component, signal } from '@angular/core';
import type { IssueListItem, PersonRef, Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { ConflictBanner } from '../issues/conflict-banner';
import { DescriptionField } from '../issues/description-field';
import { DetailsRail } from '../issues/details-rail';
import { IssueList } from '../issues/issue-list';
import { MovePanel } from '../issues/move-panel';
import { StatusControl } from '../issues/status-control';
import { FLEET, SPRINTS, fleetIssue, listItem, status, type } from '../issues/testing';

const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-00000000000${n}`,
  name,
  image: null,
});
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const JAN = person(3, 'Jan S. – test account for the maintenance crew');
const TOM = person(4, 'Tom R.');
const LONG_TITLE =
  'Offline sync drops the last edit when the crew loses signal under the ferry deck and the queue replays out of order after reconnecting at the harbour gate tonight';
const item = (n: number, overrides: Partial<IssueListItem>): IssueListItem => ({
  ...listItem(
    fleetIssue({ id: `019aa0c0-0000-7000-8000-0000000007${String(n).padStart(2, '0')}` }),
  ),
  ...overrides,
});

/** The issue page's and the issue list's feature-local parts as they are (wave C, issue-c, issue-c-rail and issue-list-c mockups), in their states: the status control with its moves, read-only and with none left; the Details rail full, empty, read-only and with the labels field refused; the move panel with and without resolutions (shown on demand, since it takes focus when it opens); the conflict banner; the description editor in the issue page's look (a table, a task list and a kept HTML block) and read-only (the dialog's look, focus shown by the caret alone, is checked by the New issue flow); the issue rows with odd data, Show more, and the skeleton. Invented data only. */
@Component({
  selector: 'app-issue-parts',
  imports: [
    ButtonDirective,
    StatusControl,
    DetailsRail,
    MovePanel,
    ConflictBanner,
    DescriptionField,
    IssueList,
  ],
  template: `
    <h3 i18n>Status control: moves, read-only, no move left</h3>
    <ul class="row">
      <li>
        <app-status-control
          [status]="issue.status"
          [transitions]="issue.transitions"
          [statuses]="statuses"
          [canMove]="true"
        />
      </li>
      <li>
        <app-status-control
          [status]="issue.status"
          [transitions]="issue.transitions"
          [statuses]="statuses"
        />
      </li>
      <li>
        <app-status-control
          [status]="closed"
          [transitions]="[]"
          [statuses]="statuses"
          [canMove]="true"
        />
      </li>
    </ul>

    <h3 i18n>
      Details rail: every value with the Sprint row's choices, every value empty, read-only, the
      labels refused
    </h3>
    <div class="rails">
      <app-details-rail
        [issue]="full"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
      />
      <app-details-rail [issue]="empty" [project]="project" [people]="people" [canUpdate]="true" />
      <app-details-rail [issue]="full" [project]="project" [people]="people" />
      <app-details-rail
        [issue]="full"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [labelsEditing]="true"
        [labelsDraft]="typed"
        labelsError="Up to 20 labels, each at most 50 characters."
        i18n-labelsError
      />
    </div>

    <h3 i18n>Move panel, with resolutions and without</h3>
    <ul class="row">
      @for (target of targets; track target.id) {
        <li>
          <button
            type="button"
            appButton
            size="md"
            [attr.aria-pressed]="moving()?.id === target.id"
            (click)="moving.set(moving()?.id === target.id ? null : target)"
            i18n
          >
            Move to {{ target.name }}
          </button>
        </li>
      }
    </ul>
    @if (moving(); as target) {
      <app-move-panel
        [status]="target"
        (cancelled)="moving.set(null)"
        (confirmed)="moving.set(null)"
      />
    }

    <h3 i18n>Conflict banner, shown on demand (it is an alert)</h3>
    <button
      type="button"
      appButton
      size="md"
      [attr.aria-pressed]="conflicts() > 0"
      (click)="conflicts.set(conflicts() + 1)"
      i18n
    >
      Show a conflict
    </button>
    @if (conflicts() > 0) {
      <app-conflict-banner
        message="This issue changed while you were editing. Your change was not saved."
        i18n-message
        [count]="conflicts()"
        (dismissed)="conflicts.set(0)"
      />
    }

    <h3 i18n>Description editor: the issue page's, with a table, a task list and kept Markdown</h3>
    <app-description-field class="editor" [(value)]="description" />

    <h3 i18n>Description editor, read-only (a lost role): no toolbar, the text kept to copy</h3>
    <app-description-field class="editor" [value]="readOnlyText" [readOnly]="true" />

    <h3 i18n>Issue rows: odd data, columns in line, Show more</h3>
    <app-issue-list [items]="items" [hasMore]="true" />

    <h3 i18n>Issue rows while loading</h3>
    <app-issue-list [items]="null" />
  `,
  styles: `
    :host {
      display: block;
    }
    .editor {
      --sample-width: 760px; /* the New issue dialog's column */
      display: block;
      max-inline-size: var(--sample-width);
      margin-block-end: var(--space-12);
    }
    h3 {
      margin: var(--space-24) 0 var(--space-12);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* One rail under the other, so the keyboard walk goes down the page as the eye does. */
    .rails {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
    }
    .rails app-details-rail {
      inline-size: min(100%, var(--rail-width));
      max-inline-size: 100%;
    }
  `,
})
export class IssueParts {
  /** Invented: what an assistant might have written on a Fleet issue. */
  protected readonly description = signal(
    '## Steps\n\n1. Start a route with two legs.\n2. Answer a call and hang up.\n\n| Device | Route kept |\n| --- | --- |\n| Tablet A | no |\n| Tablet B | yes |\n\n- [x] reproduce on the test tablet\n- [ ] write the fix\n\n<details>\n<summary>Log</summary>\n\nstate lost after resume\n\n</details>\n\nSee [the crash report](https://example.com/crash/18244).\n',
  );
  protected readonly readOnlyText = 'What was typed stays readable, and can be copied.';
  protected readonly project = FLEET;
  /** The first rail offers the Sprint row's choices (sprint frame 17). */
  protected readonly sprints = SPRINTS;
  protected readonly statuses = FLEET.statuses;
  protected readonly people = [ANNA, PIOTR, JAN, TOM];
  protected readonly issue = fleetIssue();
  protected readonly closed = status('Closed');
  protected readonly full = fleetIssue({
    assignee: PIOTR,
    priority: 'highest',
    size: 'L',
    labels: ['auth', 'Übergabeschein', 'tablet-sign-in-loop-after-the-session-token-expires'],
    sprint: { number: 15, name: 'Sprint 15' },
  });
  protected readonly empty = fleetIssue({ type: type('Task'), priority: 'lowest' });
  protected readonly targets: Status[] = [status('Closed'), status('In progress')];
  protected readonly moving = signal<Status | null>(null);
  protected readonly conflicts = signal(0);
  /** What a person typed into the labels field: data, not a sentence to translate. */
  protected readonly typed = 'auth, tablet, sso';
  protected readonly items: IssueListItem[] = [
    item(1, {
      key: 'FLT-1',
      title: 'Sign-in loop with single sign-on on the depot tablets',
      priority: 'highest',
      size: 'L',
      assignee: PIOTR,
    }),
    item(2, {
      key: 'FLT-12',
      title: LONG_TITLE,
      priority: 'high',
      size: 'M',
      assignee: ANNA,
      type: type('Task'),
    }),
    item(3, {
      key: 'FLT-123',
      title: 'Lagerverwaltungssoftwareaktualisierungfürdaszentrallager',
      priority: 'medium',
      size: null,
      assignee: null,
    }),
    item(4, {
      key: 'LOGISTICS1-1234',
      title: 'Bulk order disappears after a warehouse change',
      priority: 'low',
      size: 'XL',
      assignee: JAN,
      type: type('Epic'),
    }),
    item(5, {
      key: 'FLT-5',
      title: 'Dark map style',
      priority: 'lowest',
      size: 'XS',
      assignee: TOM,
      status: status('Done'),
    }),
  ];
}
