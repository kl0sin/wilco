import { Dialog } from '@angular/cdk/dialog';
import { Component, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import type { IssueListItem, Sprint, SizeTally as TallyCounts } from '@wilco/contracts';
import { BacklogFilters } from '../issues/backlog-filters';
import { BacklogList, type Moved } from '../issues/backlog-list';
import { SprintCard } from '../issues/sprint-card';
import {
  openSprintDialog,
  type SprintAnswer,
  type SprintDialogMode,
} from '../issues/sprint-dialog';
import { OFFLINE, SPRINTS, backlogItem } from '../issues/testing';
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

/** The backlog's and the sprints' parts (plan P2A Tasks 10 to 14, backlog-c and sprint mockups) as they are, in their states, on Saturday 21 Nov 2026 (`SPRINTS.today`): the sprint meter in every frame-1 state and the size tally in every frame-2 shape; backlog rows idle, with a long title, a 10-character key, every priority and size, without an assignee, a done row at a sprint's foot, and read-only; an active, a planned and an empty planned sprint card; the two panes at the page's width (the backlog with Show more beside the sprint pane); a drag held still (the lit list, the ghost, the live preview with Lands here, the lifted row); the sprint dialog planning the first sprint, planning a chained one and editing one, and the busy end confirm, on demand (each takes focus). Moves and saves change nothing here: the lists stay as they are. Invented data only. */
@Component({
  selector: 'app-planning-parts',
  imports: [BacklogFilters, BacklogList, ButtonDirective, SizeTally, SprintCard, SprintMeter],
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
      The two panes at the page's width: backlog rows (idle, a long title, a 10-character key, every
      priority and size, no assignee) with Show more, and the sprint cards (active folded to its
      header with Open board, planned with its tally, empty)
    </h3>
    <div class="panes">
      <div class="list">
        <h4 class="pane-head" i18n>Backlog</h4>
        <app-backlog-list
          [id]="'backlog'"
          labelledBy="styleguide-backlog-rows"
          [items]="rows"
          [sprints]="sprints"
          [canPlan]="true"
          [hasMore]="true"
          (moved)="moved($event)"
        >
          <p listHead id="styleguide-backlog-rows" class="tw:sr-only" i18n>
            The backlog, for a planner
          </p>
        </app-backlog-list>
      </div>
      <div class="cards">
        <h4 class="pane-head" i18n>Sprints</h4>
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
    </div>

    <h3 i18n>
      Backlog rows with labels (board-labels prototype): after the title in their own box, "+N" for
      what does not fit, a 47-character label cut, words only; under 640 px they are dropped
    </h3>
    <div class="list">
      <app-backlog-list
        [id]="'backlog'"
        labelledBy="styleguide-backlog-labels"
        [items]="labelledRows"
        [sprints]="sprints"
      >
        <p listHead id="styleguide-backlog-labels" class="tw:sr-only" i18n>
          The backlog with labels
        </p>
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
        <p listHead id="styleguide-backlog-read" class="tw:sr-only" i18n>
          The backlog, for a Viewer
        </p>
      </app-backlog-list>
    </div>

    <h3 i18n>
      A drag held still: the lit list, the ghost of the row picked up, the live preview with Lands
      here, and the lifted row
    </h3>
    <div class="list held" #held>
      <app-backlog-list
        [id]="'backlog'"
        labelledBy="styleguide-backlog-held"
        [items]="heldRows"
        [sprints]="sprints"
      >
        <p listHead id="styleguide-backlog-held" class="tw:sr-only" i18n>
          The backlog, during a drag
        </p>
      </app-backlog-list>
    </div>

    <!-- The backlog's Showing line (filters design), as the page draws it under its header: filtered, one epic alone, a change on its way, a first filter on its way (no Clear filters yet), a change that failed. -->
    <!-- The failed line is an alert, as the page's is: shown on demand, so the page's other alerts are found alone. -->
    <h3 i18n>
      Backlog Showing line: filtered, one epic, updating, a first filter on its way, and failed on
      demand
    </h3>
    <div class="showing">
      <app-backlog-filters class="filtered" [text]="showingAnna" [revision]="1" />
      <app-backlog-filters class="one-epic" [text]="showingEpic" [revision]="1" [epic]="offline" />
      <app-backlog-filters class="updating" [text]="showingAnna" [revision]="1" busy />
      <app-backlog-filters
        class="first"
        [text]="showingAll"
        [revision]="1"
        busy
        [clearable]="false"
      />
      @if (failedShown()) {
        <app-backlog-filters class="failed" [text]="showingAnna" [revision]="1" failed />
      } @else {
        <button type="button" appButton size="md" (click)="failedShown.set(true)" i18n>
          Show the failed update
        </button>
      }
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
      --sprint-sample-width: var(
        --side-panel
      ); /* --sprint-pane in issues/backlog-page.css, scoped to that page so not readable here: change both together */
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
    /* The page's two panes (issues/backlog-page.css): the backlog, then the sprint pane at its width, side by side from 900 px. */
    .panes {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--sprint-sample-width);
      gap: var(--space-24);
      align-items: start;
    }
    .list {
      max-inline-size: var(--page-form);
    }
    .panes .list {
      max-inline-size: none;
    }
    .list,
    .cards {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    .pane-head {
      display: flex;
      align-items: center;
      min-block-size: var(--control-sm);
      margin: 0 0 calc(var(--space-6) - var(--space-12));
      padding-inline: var(--space-4);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
    }
    /* Room under the held drag sample for its tilted lifted row. */
    .held {
      padding-block-end: var(--space-24);
    }
    @media (width < 900px) {
      .panes {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-36);
      }
    }
    .answer {
      color: var(--text2);
    }
  `,
})
export class PlanningParts {
  protected readonly showingAnna = $localize`Showing issues assigned to Anna K.`;
  protected readonly showingAll = $localize`Showing all issues.`;
  protected readonly showingEpic = $localize`Showing the issues of ${OFFLINE.title}:name:.`;
  protected readonly offline = OFFLINE;
  protected readonly failedShown = signal(false);
  private readonly dialog = inject(Dialog);
  private readonly held = viewChild.required<ElementRef<HTMLElement>>('held');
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
  /** Rows with labels: three, one long title with a cut label, one short, none (board-labels prototype, backlog row). */
  protected readonly labelledRows: readonly IssueListItem[] = [
    backlogItem('DSP-244', {
      title: 'Driver can mark a stop as refused at the door',
      priority: 'high',
      size: 'M',
      assignee: person(1, 'Anna K.'),
      labels: ['driver app', 'proof of delivery', 'customer reported'],
    }),
    backlogItem('DSP-246', {
      title: 'Billing PDF shows the wrong VAT line',
      size: 'S',
      labels: ['billing'],
    }),
    backlogItem('DSP-250', {
      title: LONG_TITLE,
      size: 'L',
      assignee: person(2, 'Piotr'),
      labels: ['offline', 'sync', 'ProofOfDeliveryPhotoUploadRetryQueueBackpressure'],
    }),
    backlogItem('DSP-249', { title: 'Clean up unused feature flags', size: 'XS' }),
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

  /** The drag sample's rows: the second is picked up, previewed above the last. */
  protected readonly heldRows: readonly IssueListItem[] = [
    backlogItem('FLT-540', { title: 'Depot opening hours on the stop card', size: 'S' }),
    backlogItem('FLT-541', {
      title: 'Reassign a stop without reloading the route',
      priority: 'high',
      size: 'M',
      assignee: person(2, 'Piotr'),
    }),
    backlogItem('FLT-542', { title: 'Night mode for the stop sheet', size: 'L' }),
    backlogItem('FLT-543', { title: 'Fuel card PIN reminder', assignee: person(3, 'Jan S.') }),
  ];

  constructor() {
    afterNextRender(() => this.hold(this.held().nativeElement));
  }

  /** The classes and copies pointer-drag.ts puts on a list mid-drag, held still: the card lit, the row FLT-541 lifted (in the flow under the list here, where the drag puts it on the body) with its ghost at its place, and its live preview above FLT-543. The copies are quiet as the drag's are. */
  private hold(root: HTMLElement): void {
    const card = root.querySelector('[data-lane]');
    const zone = root.querySelector<HTMLElement>('[data-zone]');
    const [, picked, , last] = root.querySelectorAll<HTMLElement>('li[data-key]');
    if (!card || !zone || !picked || !last) return;
    const quiet = (copy: HTMLElement) => {
      copy.removeAttribute('data-key');
      for (const each of copy.querySelectorAll('[id]')) each.removeAttribute('id');
      copy.setAttribute('aria-hidden', 'true');
      copy.inert = true;
      return copy;
    };
    const scope = picked.getAttributeNames().filter((name) => name.startsWith('_ngcontent'));
    const preview = quiet(picked.cloneNode(true) as HTMLElement);
    const lifted = quiet(picked.cloneNode(true) as HTMLElement);
    const tag = document.createElement('span');
    tag.className = 'wl-lands';
    tag.textContent = $localize`Lands here`;
    for (const attr of scope) tag.setAttribute(attr, '');
    preview.classList.add('wl-preview');
    preview.append(tag);
    zone.insertBefore(preview, last);
    lifted.classList.add('wl-lifted', 'up');
    Object.assign(lifted.style, { position: 'relative', zIndex: 'auto' });
    // On a bare copy of the list under the card, inside the list's host (its column tokens and container), so the row keeps the list's grid at every width.
    const holder = quiet(zone.cloneNode(false) as HTMLElement);
    holder.removeAttribute('data-zone');
    holder.removeAttribute('role');
    holder.removeAttribute('aria-labelledby');
    Object.assign(holder.style, {
      overflow: 'visible',
      background: 'none',
      boxShadow: 'none',
      marginBlockStart: 'var(--space-16)',
    });
    holder.append(lifted);
    card.after(holder);
    card.classList.add('wl-lit');
    picked.classList.add('wl-ghost');
    picked.dataset['ghost'] = $localize`FLT-541 was here. Escape puts it back.`;
    // Inert for the drag's length, as pointer-drag.ts makes it: an inactive part, which WCAG 1.4.3 exempts from contrast.
    picked.inert = true;
  }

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
