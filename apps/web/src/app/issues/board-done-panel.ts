import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BOARD_DAYS, type BoardCard, type BoardScope, type Status } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ListRow } from '../ui/molecules/list-row';
import { cardsIn, type CardMove } from './board';
import { BoardHandle } from './board-handle';

let panels = 0;

/** The done panel at the board's right (board-c frames 01 and 04; plan decisions 6, 7, 16, 30): one section per done status in position order, each an `h2` with its glyph and name over compact rows (key, the resolution for a status that has them, the assignee's face, the title on one line; the row's link opens the issue), "No cards." in an empty section, "Done in the last 14 days" first on the Kanban view, and "All done issues" (the issue list filtered to the done statuses, no number) when the panel holds only the first of them. For a person who may move cards each row has the Move to handle. Presentational: it emits the move picked. */
@Component({
  selector: 'app-board-done-panel',
  imports: [RouterLink, Face, IssueKey, LinkDirective, StatusGlyph, ListRow, BoardHandle],
  template: `
    <aside aria-label="Done issues" i18n-aria-label>
      @if (scope() === 'open') {
        <p class="lead" i18n>Done in the last {{ days }} days</p>
      }
      @for (section of sections(); track section.status.id) {
        <section [attr.aria-labelledby]="section.headId">
          <h2 class="head" [id]="section.headId">
            <app-status-glyph [color]="section.status.color" /><span>{{
              section.status.name
            }}</span>
          </h2>
          @if (section.cards.length) {
            <ul class="rows" role="list">
              @for (card of section.cards; track card.id) {
                <li class="row" [class.movable]="canMove()" [attr.data-key]="card.key">
                  @if (canMove()) {
                    <app-board-handle
                      [key]="card.key"
                      [moves]="movesOf()(card)"
                      [hintId]="hintId()"
                      (picked)="picked.emit({ card, move: $event })"
                    />
                  }
                  <span class="line" [id]="detailsOf(card)">
                    <app-issue-key size="sm" [key]="card.key" />&ngsp;
                    @if (card.resolution; as resolution) {
                      <span class="resolution">{{ resolution }}</span>&ngsp;
                    }
                    <span class="grow"></span>
                    @if (card.assignee; as who) {
                      <span class="tw:sr-only" i18n>Assigned to {{ who.name }}</span>
                      <app-face [person]="who" decorative />
                    }</span
                  >&ngsp;
                  <a
                    class="title"
                    appListRow
                    [details]="detailsOf(card)"
                    [routerLink]="['/issues', card.key]"
                    [attr.title]="card.title"
                    >{{ card.title }}</a
                  >
                </li>
              }
            </ul>
          } @else {
            <p class="none" i18n>No cards.</p>
          }
        </section>
      }
      @if (more()) {
        <p class="foot">
          <a appLink [routerLink]="['/projects', projectKey()]" [queryParams]="allDone()" i18n
            >All done issues</a
          >
        </p>
      }
    </aside>
  `,
  styleUrl: './board-done-panel.css',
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

  protected detailsOf(card: BoardCard): string {
    return `${this.base}-${card.key}`;
  }
}
