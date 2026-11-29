import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { IssueListItem, Sprint } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { SizeTally } from '../ui/atoms/size-tally';
import { SprintMeter, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { BacklogList, type GroupChoice, type Moved } from './backlog-list';
import { NOTHING_MATCHES } from './filters';

/** The sentence of an empty sprint's drop area (plan decision 34). */
export const DROP_TEXT = $localize`Drop issues here, or use Move to on an issue.`;

/** One open sprint in the sprint pane (sprint frames 01, 02 and 12; backlog-c frames 01, 16, 18, 24): its header, its list (a `BacklogList`, named by the card's `h3`) and, for a planned sprint, the foot with the size tally and when it begins. The active sprint is folded to its header and "Open board" (board-c-moves frames 27, 28; plan P2B decision 33): its rows are on the board, and a row dropped on it goes to its bottom. The active sprint: name, "active", the meter, the working days left ("Last day" on its last) and the goal, with a More menu ("Edit sprint", "End sprint now"); a planned one: name, Edit, its dates and its goal. Nothing in the header says "Start" (decision 34). Presentational: it emits `edit`, `end` and its list's `moved` and `more`. */
@Component({
  selector: 'app-sprint-card',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    ButtonDirective,
    Icon,
    RouterLink,
    MenuItem,
    MenuPanel,
    SizeTally,
    SprintMeter,
    BacklogList,
  ],
  template: `
    @let sprint = this.sprint();
    <app-backlog-list
      [id]="sprint.number"
      [labelledBy]="headingId()"
      [items]="active() ? [] : items()"
      [sprints]="sprints()"
      [canPlan]="canPlan()"
      [dragOff]="dragOff()"
      [hasMore]="!active() && hasMore()"
      [folded]="active()"
      [epics]="epics()"
      [groups]="groups()"
      [filtered]="filtered()"
      [emptyText]="active() ? null : filtered() ? nothing : canPlan() ? dropText : null"
      [peek]="peek()"
      [previewed]="previewed()"
      (moved)="moved.emit($event)"
      (more)="more.emit()"
    >
      <div listHead class="head">
        <div class="title">
          <!-- "active" follows the name's last word when the name wraps (sprint frame 01). -->
          <div class="label">
            <h3 class="name" [id]="headingId()" tabindex="-1">{{ sprint.name }}</h3>
            @if (active()) {
              &ngsp;<span class="state" i18n>active</span>
            }
          </div>
          @if (canPlan()) {
            <span class="tools">
              @if (active()) {
                <button
                  type="button"
                  class="more"
                  appButton="ghost"
                  size="md"
                  [attr.aria-label]="moreLabel()"
                  [cdkMenuTriggerFor]="menu"
                  [cdkMenuPosition]="positions"
                >
                  <app-icon name="more" />
                </button>
              } @else {
                <button
                  type="button"
                  class="edit"
                  appButton="ghost"
                  size="sm"
                  [attr.aria-label]="editLabel()"
                  (click)="edit.emit()"
                >
                  <app-icon name="pen" [size]="12" /><ng-container i18n>Edit</ng-container>
                </button>
              }
            </span>
          }
        </div>
        @if (active()) {
          <!-- The days left under the name, then the meter across the card (d-beacon-signal backlog). -->
          @if (lastDay()) {
            <span class="days" i18n>Last day</span>
          } @else {
            <span class="days" i18n>{left(), plural,
              =0 {No working days left}
              =1 {1 working day left}
              other {{{ left() }} working days left}
            }</span>
          }
          <app-sprint-meter [start]="sprint.startDate" [end]="sprint.endDate" [today]="today()" />
        } @else {
          <p class="dates">{{ dates() }}</p>
        }
        @if (sprint.goal) {
          <p class="goal">{{ sprint.goal }}</p>
        }
      </div>
      @if (active()) {
        <!-- Folded (plan P2B decision 33): its rows are on the board. -->
        <div listEmpty class="foot">
          <a
            appButton="ghost"
            size="sm"
            class="open-board"
            [routerLink]="['/projects', projectKey(), 'board']"
            [queryParams]="openBoard()"
            i18n
            >Open board</a
          >
        </div>
      } @else {
        <div listFoot class="foot">
          <app-size-tally [tally]="sprint.tally" />
          <p class="begins">{{ begins() }}</p>
        </div>
      }
    </app-backlog-list>
    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="later('edit')" i18n>
          Edit sprint
        </button>
        <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="later('end')" i18n>
          End sprint now
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    /* A card of the d-beacon-signal backlog: the head and the foot sit 14 px in (with the list card's 4), with no rule between them and the rows. */
    :host {
      display: block;
      --meter-dot: 6px;
    }
    .head {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      padding: var(--space-10) var(--space-10) var(--space-8);
    }
    .title {
      display: flex;
      align-items: flex-start;
      gap: var(--space-10);
      min-inline-size: 0;
    }
    .label {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .name {
      display: inline;
      margin: 0;
      margin-inline-end: var(--space-8);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
      color: var(--text);
      overflow-wrap: anywhere;
    }
    /* Where focus goes after a refused move took its row away, as the pane headings show it. */
    .name:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    .dates,
    .goal,
    .days,
    .begins {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .goal {
      margin-block-start: var(--space-6);
      color: var(--text2);
    }
    /* "active" as a pill with the sprint's dot (the board's chip ring), after the name's last word. */
    .state {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      block-size: var(--control-chip);
      padding: 0 var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-chip);
      vertical-align: top;
      white-space: nowrap;
      font-size: var(--fs-caption);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .state::before {
      content: '';
      inline-size: var(--meter-dot);
      block-size: var(--meter-dot);
      border-radius: var(--radius-round);
      background: var(--accent);
    }
    /* Edit and More at the first line's end, whatever the name's length (backlog-c frame 18), quiet (the ghost button takes the colour around it). */
    .tools {
      display: flex;
      flex-shrink: 0;
      align-self: flex-start;
      margin-inline-start: auto;
      color: var(--text2);
    }
    .more {
      --button-width: var(--control-md);
      --button-pad: 0;
      margin-block: calc(-1 * var(--space-6));
    }
    .edit {
      --button-font: var(--fs-small);
      --button-pad: var(--space-6);
      --button-gap: var(--space-4);
      margin-block: calc(-1 * var(--space-4));
    }
    /* The meter across the card, its bars shared out (sprint-meter's public tokens). */
    app-sprint-meter {
      display: flex;
      margin-block-start: var(--space-10);
      --meter-bar-grow: 1;
      --meter-bar-height: var(--space-10);
      --meter-today-height: var(--space-16);
    }
    .dates,
    .goal,
    .begins {
      margin-block-end: 0;
      overflow-wrap: anywhere;
    }
    .dates,
    .begins {
      margin-block-start: 0;
    }
    /* The tally, then when it begins on its own line (mockups report C1-I15); the active sprint's Open board. No rule over it. */
    .foot {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-8);
      padding: var(--space-8) var(--space-10) var(--space-10);
    }
    .open-board {
      margin-inline-start: calc(-1 * var(--button-pad));
    }
  `,
})
export class SprintCard {
  readonly sprint = input.required<Sprint>();
  /** The organisation's day, from the server (`SprintList.today`). */
  readonly today = input.required<string>();
  /** The open sprint before this one: "Begins when Sprint 14 ends on Thu 26 Nov". */
  readonly previous = input<Sprint | null>(null);
  readonly items = input.required<readonly IssueListItem[]>();
  /** The open sprints, for Move to. */
  readonly sprints = input.required<readonly Sprint[]>();
  readonly canPlan = input(false);
  readonly dragOff = input(false);
  /** For the folded active sprint's "Open board". */
  readonly projectKey = input.required<string>();
  readonly hasMore = input(false);
  /** The project has an epic-level type: a row names its epic by the tag after its title (epics design). */
  readonly epics = input(false);
  /** The grouped backlog's groups (null in One list): Move to sends a row back into its epic's group. */
  readonly groups = input<readonly GroupChoice[] | null>(null);
  /** A filter narrows the lists (filters design): an empty planned sprint says so, to everyone. */
  readonly filtered = input(false);
  /** The board's keys of the backlog's filter: "Open board" opens the board showing the same issues. */
  /** The rows open the issue preview; `previewed` is the row it shows (issue preview design, "On the backlog"). */
  readonly peek = input(false);
  readonly previewed = input<string | null>(null);
  readonly boardQuery = input<Readonly<Record<string, string | string[] | null>>>({});
  readonly moved = output<Moved>();
  readonly more = output<void>();
  readonly edit = output<void>();
  readonly end = output<void>();
  protected readonly dropText = DROP_TEXT;
  protected readonly nothing = NOTHING_MATCHES;
  protected readonly openBoard = computed(() => ({ scope: 'sprint', ...this.boardQuery() }));
  protected readonly positions = MENU_POSITIONS;
  private readonly list = viewChild.required(BacklogList);
  protected readonly headingId = computed(() => `wl-sprint-${this.sprint().number}`);
  protected readonly active = computed(() => this.sprint().state === 'active');
  protected readonly lastDay = computed(() => this.today() === this.sprint().endDate);
  protected readonly left = computed(() => daysLeft(this.today(), this.sprint().endDate));
  protected readonly dates = computed(() => {
    const first = formatDay(this.sprint().startDate);
    const last = formatDay(this.sprint().endDate);
    return $localize`${first}:first: to ${last}:last:`;
  });
  protected readonly begins = computed(() => {
    const before = this.previous();
    if (before) {
      const name = before.name;
      const day = formatDay(before.endDate);
      return $localize`Begins when ${name}:name: ends on ${day}:day:`;
    }
    const day = formatDay(this.sprint().startDate);
    return $localize`Begins on ${day}:day:`;
  });
  protected readonly moreLabel = computed(() => $localize`More for ${this.sprint().name}:name:`);
  protected readonly editLabel = computed(() => $localize`Edit ${this.sprint().name}:name:`);

  /** Focus on a row this sprint shows (after a move into it, plan decision 30); false when it does not. */
  focusRow(key: string, on: 'link' | 'handle'): boolean {
    return this.list().focusRow(key, on);
  }

  focusHeading(): void {
    this.list().focusHeading();
  }

  /** Emits once the menu has closed and put focus back on More, so the dialog the page opens returns focus there. */
  protected later(what: 'edit' | 'end'): void {
    queueMicrotask(() => (what === 'edit' ? this.edit.emit() : this.end.emit()));
  }
}
