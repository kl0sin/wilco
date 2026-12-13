import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BOARD_DAYS, type BoardCard, type BoardScope, type Status } from '@wilco/contracts';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { reordering } from '../ui/atoms/reorder-motion';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ListRow } from '../ui/molecules/list-row';
import { cardsIn, type CardMove } from './board';
import { laneMotion } from './board-column';
import { BoardHandle } from './board-handle';
import { EpicShortcut } from './epic-filter';

let panels = 0;

/** The open Done column's sections at the board's right (board-c frames 01 and 04; plan decisions 6, 7, 16, 30): one section per done status in position order, each an `h2` with its glyph and name over compact rows (key, the epic's tag as on a card, the resolution for a status that has them, the assignee's face, the title, whole, wrapping; the row's link opens the issue), "No cards." in an empty section, "Done in the last 14 days" first on the Kanban view, and "All done issues" (the issue list filtered to the done statuses, no number) when the panel holds only the first of them. For a person who may move cards each row has the Move to handle at the end of its first line, as a card has it at the end of its last. Presentational: it emits the move picked. */
@Component({
  selector: 'app-board-done-panel',
  imports: [
    RouterLink,
    ChangedMark,
    Face,
    Icon,
    IssueKey,
    LinkDirective,
    StatusGlyph,
    ListRow,
    BoardHandle,
    EpicShortcut,
  ],
  template: `
    <aside data-lanes aria-label="Done issues" i18n-aria-label>
      @if (scope() === 'open') {
        <p class="lead" i18n>Done in the last {{ days }} days</p>
      }
      @for (section of sections(); track section.status.id) {
        @let refused = refusedBy(section.status);
        <section
          data-lane
          [attr.aria-labelledby]="section.headId"
          [class.refused]="refused"
          [style.--st]="'var(--' + section.status.color + ', var(--st-done))'"
        >
          <h2
            class="head"
            [id]="section.headId"
            [attr.data-status]="section.status.id"
            tabindex="-1"
          >
            <app-status-glyph [color]="section.status.color" /><span>{{ section.status.name }}</span
            >&ngsp;
            @if (refused) {
              <span class="refusal"
                ><app-icon name="warning" [size]="14" /><ng-container i18n
                  >The workflow does not go here from {{ dragged()?.status?.name }}.</ng-container
                ></span
              >
            }
          </h2>
          @if (!section.cards.length) {
            <p class="none" i18n>No cards.</p>
          }
          <!-- A lane of the board's drag that never sorts: the panel is not reordered, a drop moves the card to the section's status where its rank sorts (plan decision 16), so its preview stands at the end. -->
          <ul
            class="rows"
            [class.bare]="!section.cards.length"
            [attr.role]="section.cards.length ? 'list' : 'none'"
            [attr.data-zone]="section.status.id"
            [attr.data-sorting]="'off'"
          >
            @for (card of section.cards; track card.id) {
              @let pending = card.key === pendingKey();
              <li
                class="row"
                [class.movable]="canMove() && !pending"
                [class.pending]="pending"
                [attr.data-key]="card.key"
                [attr.aria-hidden]="pending ? 'true' : null"
                [style.view-transition-name]="sliding(section.status) ? 'card-' + card.id : null"
              >
                <span class="line" [id]="detailsOf(card)">
                  @if (card.parent; as epic) {
                    <span class="tw:sr-only" i18n>Epic: {{ epic.title }}.</span>&ngsp;
                  }
                  <app-issue-key size="sm" [key]="card.key" />&ngsp;
                  @if (card.parent; as epic) {
                    <app-epic-shortcut [epic]="epic" [issueKey]="card.key" />&ngsp;
                  }
                  @if (card.resolution; as resolution) {
                    <span class="resolution">{{ resolution }}</span>&ngsp;
                  }
                  @if (card.changed) {
                    <!-- Named in the link's description, as on a card (plan decision 19). -->
                    <app-changed-mark size="line" />
                  }
                  <span class="grow"></span>
                  @if (card.assignee; as who) {
                    <span class="tw:sr-only" i18n>Assigned to {{ who.name }}</span>
                    <app-face [person]="who" decorative />
                  }</span
                >&ngsp;
                <!-- At the end of the first line, outside the line the link's description reads, as on a card: no column kept for it (the owner, 2026-12-13). -->
                @if (canMove() && !pending) {
                  <app-board-handle
                    [key]="card.key"
                    [moves]="movesOf()(card)"
                    [hintId]="hintId()"
                    [held]="held()"
                    [sheet]="sheet()"
                    [shortcuts]="shortcuts"
                    (picked)="picked.emit({ card, move: $event })"
                  />
                }
                <a
                  class="title"
                  appListRow
                  [draggable]="false"
                  [details]="detailsOf(card)"
                  [routerLink]="['/issues', card.key]"
                  [attr.data-peek]="card.key"
                  [attr.title]="card.title"
                  [attr.aria-keyshortcuts]="canMove() && !pending ? shortcuts : null"
                  >{{ card.title }}</a
                >
              </li>
            }
          </ul>
        </section>
      }
      @if (filtered() && !sections().length) {
        <!-- Filters leave no done issue (board-c-states frame 12): said as the panel's lead. -->
        <p class="lead" i18n>No cards.</p>
      }
      @if (more()) {
        <p class="foot">
          <a
            appLink
            [routerLink]="['/projects', projectKey(), 'issues']"
            [queryParams]="allDone()"
            i18n
            >All done issues</a
          >
        </p>
      }
    </aside>
  `,
  styleUrls: ['./board-done-panel.css', './board-drag.css', './board-drag-copy.css'],
})
export class BoardDonePanel {
  readonly statuses = input.required<readonly Status[]>();
  readonly cards = input.required<readonly BoardCard[]>();
  /** The panel holds only the first of the done issues (the board's `doneMore`). */
  readonly more = input(false);
  readonly scope = input.required<BoardScope>();
  readonly projectKey = input.required<string>();
  readonly canMove = input(false);
  /** Filters are on: a section with no matching issue is left out (board-c-states frame 10). */
  readonly filtered = input(false);
  readonly movesOf = input<(card: BoardCard) => readonly CardMove[]>(() => []);
  readonly hintId = input<string | null>(null);
  readonly picked = output<{ card: BoardCard; move: CardMove }>();
  /** As the column's: the workflow's targets, the card waiting for the move panel, a drag that just ended. */
  readonly accepts = input<(card: BoardCard, to: Status) => boolean>(() => true);
  readonly pendingKey = input<string | null>(null);
  readonly held = input(false);
  /** Below 640 px: Move to opens as a sheet. */
  readonly sheet = input(false);
  /** The card being dragged, anywhere on the board: a section it may not enter says so in its head. */
  readonly dragged = input<BoardCard | null>(null);
  /** A done row moves across with Alt+ArrowLeft and Alt+ArrowRight only (plan decision 16). */
  protected readonly shortcuts = 'Alt+ArrowLeft Alt+ArrowRight';
  private readonly base = `wl-done-${++panels}`;
  /** The Kanban view's window (plan decision 6). */
  protected readonly days = BOARD_DAYS;
  protected readonly sections = computed(() =>
    this.statuses()
      .map((status, i) => ({
        status,
        headId: `${this.base}-${i}`,
        cards: cardsIn(this.cards(), status.id),
      }))
      .filter((section) => !this.filtered() || section.cards.length > 0),
  );
  /** Milestone 6's address of the issue list filtered to these statuses. */
  protected readonly allDone = computed(() => ({
    status: this.statuses().map((status) => status.name),
  }));

  protected sliding(status: Status): boolean {
    return reordering().has(laneMotion(status));
  }

  protected refusedBy(status: Status): boolean {
    const card = this.dragged();
    return !!card && card.status.id !== status.id && !this.accepts()(card, status);
  }

  protected detailsOf(card: BoardCard): string {
    return `${this.base}-${card.key}`;
  }
}
