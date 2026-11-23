import { Dialog } from '@angular/cdk/dialog';
import { Component, inject, signal } from '@angular/core';
import type { IssueListItem, Sprint, SizeTally as TallyCounts } from '@wilco/contracts';
import { BacklogList, type Moved } from '../issues/backlog-list';
import { SprintCard } from '../issues/sprint-card';
import {
  openSprintDialog,
  type SprintAnswer,
  type SprintDialogMode,
} from '../issues/sprint-dialog';
import { SPRINTS, backlogItem } from '../issues/testing';
import { ButtonDirective } from '../ui/atoms/button';
import { SizeTally } from '../ui/atoms/size-tally';
import { SprintMeter } from '../ui/atoms/sprint-meter';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';

const person = (n: number, name: string) => ({
  id: `019aa0c0-0000-7000-8000-00000000000${n}`,
  name,
  image: null,
});
const LONG_TITLE =
  'Offline sync drops the last edit when the crew loses signal under the ferry deck and the queue replays out of order after reconnecting at the harbour gate tonight';
const [ACTIVE, PLANNED] = SPRINTS.sprints as [Sprint, Sprint];
/** How long the busy dialog samples hold their answer, so the busy look is seen and scanned. */
const HOLD_MS = 4000;
/** The busy end confirm holds longer: the styleguide's e2e scans it with axe in two colour schemes while it is busy, and the run must not settle under the scan on a slow runner. */
const END_HOLD_MS = 10_000;

/** The backlog's and the sprints' parts (plan P2A Tasks 10 to 14, backlog-c and sprint mockups) as they are, in their states, on Saturday 21 Nov 2026 (`SPRINTS.today`): the sprint meter in every frame-1 state and the size tally in every frame-2 shape; backlog rows idle, with a long title, a 10-character key, every priority and size, without an assignee, a done row at a sprint's foot, and read-only; an active, a planned and an empty planned sprint card; the sprint dialog planning the first sprint, planning a chained one and editing one, and the busy end confirm, on demand (each takes focus). Moves and saves change nothing here: the lists stay as they are. Invented data only. */
@Component({
  selector: 'app-planning-parts',
  imports: [BacklogList, ButtonDirective, SizeTally, SprintCard, SprintMeter],
  template: `
    <h3 i18n>
      Sprint meter: first day, mid-sprint, last day, a weekend, before it begins, four weeks, after
      it ended
    </h3>
    <ul class="row">
      @for (meter of meters; track $index) {
        <li class="meter">
          <app-sprint-meter [start]="meter.start" [end]="meter.end" [today]="meter.today" />
          <span class="caption">{{ meter.caption }}</span>
        </li>
      }
    </ul>

    <h3 i18n>Size tally: every size, sizes with zeros left out, no size only, nothing</h3>
    <ul class="row">
      @for (tally of tallies; track $index) {
        <li><app-size-tally [tally]="tally" /></li>
      }
    </ul>

    <h3 i18n>
      Backlog rows: idle, a long title, a 10-character key, every priority and size, no assignee
    </h3>
    <div class="list">
      <app-backlog-list
        [id]="'backlog'"
        labelledBy="styleguide-backlog-rows"
        [items]="rows"
        [sprints]="sprints"
        [canPlan]="true"
        (moved)="moved($event)"
      >
        <p listHead id="styleguide-backlog-rows" class="head" i18n>The backlog, for a planner</p>
      </app-backlog-list>
    </div>

    <h3 i18n>Backlog rows, read-only</h3>
    <div class="list">
      <app-backlog-list
        [id]="'backlog'"
        labelledBy="styleguide-backlog-read"
        [items]="rows.slice(0, 3)"
        [sprints]="sprints"
      >
        <p listHead id="styleguide-backlog-read" class="head" i18n>The backlog, for a Viewer</p>
      </app-backlog-list>
    </div>

    <h3 i18n>
      Sprint cards: active folded to its header with Open board, planned with its tally, empty
    </h3>
    <div class="cards">
      <app-sprint-card
        [projectKey]="'FLT'"
        [sprint]="active"
        [today]="today"
        [items]="activeRows"
        [sprints]="sprints"
        [canPlan]="true"
        (moved)="moved($event)"
        (edit)="edit(active)"
        (end)="end()"
      />
      <app-sprint-card
        [projectKey]="'FLT'"
        [sprint]="planned"
        [today]="today"
        [previous]="active"
        [items]="plannedRows"
        [sprints]="sprints"
        [canPlan]="true"
        (moved)="moved($event)"
        (edit)="edit(planned)"
      />
      <app-sprint-card
        [projectKey]="'FLT'"
        [sprint]="empty"
        [today]="today"
        [previous]="planned"
        [items]="[]"
        [sprints]="sprints"
        [canPlan]="true"
        (edit)="edit(empty)"
      />
    </div>

    <h3 i18n>The sprint dialog and the end confirm, on demand</h3>
    <ul class="row">
      <li>
        <button type="button" appButton size="md" (click)="planFirst()" i18n>
          Plan the first sprint
        </button>
      </li>
      <li>
        <button type="button" appButton size="md" (click)="planNext()" i18n>
          Plan the next sprint
        </button>
      </li>
      <li>
        <button type="button" appButton size="md" (click)="edit(planned)" i18n>
          Edit a sprint
        </button>
      </li>
      <li>
        <button type="button" appButton size="md" (click)="end()" i18n>End Sprint 14 now</button>
      </li>
    </ul>
    <p class="answer" i18n>Last answer: {{ answer() }}</p>
  `,
  styles: `
    :host {
      --sprint-sample-width: 620px; /* the upper bound of --sprint-pane in issues/backlog-page.css (clamp(360px, 42%, 620px), backlog-c row C2), scoped to that page so not readable here: change both together */
      display: block;
    }
    h3 {
      margin: var(--space-24) 0 var(--space-12);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* Each meter with its state under it, so the samples tell apart by eye. */
    .meter {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
    }
    .caption {
      color: var(--text2);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    /* The backlog pane's and the sprint pane's widths at 1280 (backlog-c frame 01). */
    .list {
      max-inline-size: var(--page-form);
    }
    .cards {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      max-inline-size: var(--sprint-sample-width);
    }
    .head {
      margin: 0;
      padding: var(--space-12) var(--space-16);
      color: var(--text2);
    }
    .answer {
      color: var(--text2);
    }
  `,
})
export class PlanningParts {
  private readonly dialog = inject(Dialog);
  private readonly confirmDialog = inject(ConfirmDialog);
  protected readonly today = SPRINTS.today;
  protected readonly sprints = SPRINTS.sprints;
  protected readonly active = ACTIVE;
  protected readonly planned = PLANNED;
  protected readonly empty: Sprint = {
    ...PLANNED,
    number: 16,
    name: 'Sprint 16: Zustellnachweise offline, Fotos aus jedem Lager 1',
    goal: '',
    startDate: '2026-12-11',
    endDate: '2026-12-24',
    version: 1,
    tally: { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
  };
  protected readonly answer = signal('none');
  /** Sprint 14 (16 to 26 Nov 2026) on its first day, mid-sprint, its last day and a Saturday; a sprint that begins on Mon 30 Nov; four weeks (sprint frame 01); Sprint 14 the day after it ended. */
  protected readonly meters = [
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-16', caption: $localize`First day` },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-23', caption: $localize`Mid-sprint` },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-26', caption: $localize`Last day` },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-21', caption: $localize`A weekend` },
    {
      start: '2026-11-30',
      end: '2026-12-11',
      today: '2026-11-23',
      caption: $localize`Before it begins`,
    },
    { start: '2026-11-16', end: '2026-12-11', today: '2026-11-23', caption: $localize`Four weeks` },
    {
      start: '2026-11-16',
      end: '2026-11-26',
      today: '2026-11-27',
      caption: $localize`After it ended`,
    },
  ];
  /** Sprint frame 02's tallies. */
  protected readonly tallies: readonly TallyCounts[] = [
    { XS: 1, S: 4, M: 3, L: 2, XL: 1, none: 2 },
    { XS: 0, S: 4, M: 0, L: 2, XL: 0, none: 0 },
    { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 7 },
    { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
  ];
  /** Backlog-c frame 05's rows: a long title, a 10-character key, every priority and size, faces and none. */
  protected readonly rows: readonly IssueListItem[] = [
    backlogItem('FLT-531', {
      title: 'Crew switcher in the header',
      priority: 'highest',
      size: 'S',
      assignee: person(1, 'Anna K.'),
    }),
    backlogItem('FLT-530', { title: LONG_TITLE, priority: 'high', size: 'XL' }),
    backlogItem('LOGISTICS1-1234', {
      title: 'Periodic tachograph inspection and semi-trailer tractor licence',
      priority: 'medium',
      size: 'M',
      assignee: person(2, 'Piotr'),
    }),
    backlogItem('FLT-528', {
      title: 'Außendienstmitarbeiterverwaltung im Fahrzeugportal',
      priority: 'low',
      size: 'XS',
      assignee: person(3, 'Jan S.'),
    }),
    backlogItem('FLT-527', { title: 'Dark map style', priority: 'lowest', size: 'L' }),
  ];
  protected readonly activeRows: readonly IssueListItem[] = [
    backlogItem('FLT-512', { title: 'Sync stalls when the device clock changes', size: 'M' }),
    backlogItem('FLT-509', {
      title: 'Retry uploads when the signal comes back',
      assignee: person(4, 'Tom R.'),
    }),
    backlogItem('FLT-503', { title: 'Proof-of-delivery photo on the stop card', done: true }),
  ];
  protected readonly plannedRows: readonly IssueListItem[] = [
    backlogItem('FLT-518', { title: 'Per-crew sync schedule', size: 'L', priority: 'high' }),
    backlogItem('FLT-519', { title: 'Email replies land in the request thread', size: 'S' }),
  ];

  protected moved(move: Moved): void {
    const keys = move.keys.join(', ');
    this.answer.set($localize`moved ${keys}:keys:`);
  }

  protected planFirst(): void {
    void this.open({
      mode: 'plan',
      chainedAfter: null,
      weeks: 2,
      nextNumber: 1,
      today: this.today,
    });
  }

  protected planNext(): void {
    void this.open({
      mode: 'plan',
      chainedAfter: PLANNED,
      weeks: 2,
      nextNumber: 16,
      today: this.today,
    });
  }

  protected edit(sprint: Sprint): void {
    void this.open({
      mode: 'edit',
      sprint,
      first: false,
      later: sprint !== this.empty,
      today: this.today,
    });
  }

  /** The end confirm busy until its run answers (sprint frame 15). */
  protected async end(): Promise<void> {
    const yes = await this.confirmDialog.confirm({
      heading: $localize`End Sprint 14 now?`,
      body: $localize`Unfinished issues move to Sprint 15, and Sprint 15 begins today.`,
      action: $localize`End sprint`,
      tone: 'default',
      busyLabel: $localize`Ending the sprint…`,
      run: () => new Promise<void>((resolve) => setTimeout(resolve, END_HOLD_MS)),
    });
    this.answer.set(yes ? $localize`ended` : $localize`cancel`);
  }

  /** The dialog busy for a while, then closed, as a page that saved would (sprint frame 05). */
  private async open(mode: SprintDialogMode): Promise<void> {
    await openSprintDialog(this.dialog, {
      ...mode,
      submit: () =>
        new Promise<SprintAnswer>((resolve) => setTimeout(() => resolve(null), HOLD_MS)),
    });
    this.answer.set($localize`dialog closed`);
  }
}
