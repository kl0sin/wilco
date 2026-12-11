import { Component, ElementRef, computed, inject, input, output } from '@angular/core';
import type { IssueListItem } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { reordering } from '../ui/atoms/reorder-motion';
import { IssueRow } from './issue-row';

/** The issue list's name in a running reorder (`withReorderMotion`). */
export const ISSUES_MOTION = 'issues';

/** A project's issues as one page card (issue-list-c frames 02, 06 and 13): a `.wl-list` whose columns every row takes as its subgrid (type, key as wide as the widest key, title, priority, size, face; no status column, the owner's default), and "Show more" in the card's foot while there are more, with no number. `null` draws skeleton rows of the same grid while the list is on its way (inside the page state, which says the words). With `stagger`, rows fade in one after another: the page asks for it only when they arrive after the skeleton (4.2), and a page that Show more brought staggers from its own first row (`batchStart`). Under 640 a row is two lines (frame 13). */
@Component({
  selector: 'app-issue-list',
  imports: [IssueRow, LinkDirective],
  template: `
    <div class="wl-card" data-pane-onto>
      <ng-content select="[listHead]" />
      @if (items(); as items) {
        @if (items.length === 0) {
          <ng-content select="[listEmpty]" />
        } @else {
          <!-- role="list": Safari drops the list role of a ul whose bullets are gone. -->
          <ul
            class="wl-list list-grid"
            role="list"
            [class.compact]="compact()"
            [attr.aria-label]="labelledBy() ? null : name"
            [attr.aria-labelledby]="labelledBy()"
            [class.wl-stagger]="stagger()"
            [attr.aria-busy]="busy() || null"
          >
            @for (item of items; track item.id) {
              <li
                class="wl-row list-row"
                [attr.data-key]="item.key"
                [class.open]="item.key === open()"
                [style.--i]="staggerIndex($index)"
                [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
              >
                <app-issue-row
                  [item]="item"
                  [showStatus]="showStatus()"
                  [compact]="compact()"
                  [epic]="epics() ? 'column' : null"
                  [peek]="peek()"
                  [open]="item.key === open()"
                />
              </li>
            }
          </ul>
        }
        @if (hasMore()) {
          <div class="foot">
            <button type="button" appLink (click)="more.emit()" i18n>Show more</button>
          </div>
        }
      } @else {
        <div class="wl-list list-grid" aria-hidden="true" [class.compact]="compact()">
          @for (width of placeholders; track $index) {
            <div class="wl-row list-row">
              <span class="wl-skeleton sk-type"></span>
              <span class="wl-skeleton sk-key"></span>
              <span class="wl-skeleton sk-status"></span>
              <span class="wl-skeleton sk-title" [style.--w]="width"></span>
              <span class="wl-skeleton sk-title-more"></span>
              <span class="wl-skeleton sk-priority"></span>
              <span class="wl-skeleton sk-size"></span>
              <span class="wl-skeleton sk-face"></span>
            </div>
          }
        </div>
      }
    </div>
  `,
  styleUrls: ['./issue-list.css', './issue-list-skeleton.css'],
})
export class IssueList {
  /** null while the list is on its way. */
  readonly items = input.required<readonly IssueListItem[] | null>();
  readonly hasMore = input(false);
  readonly stagger = input(false);
  /** A filter change is on its way (milestone 6): the rows shown are the last filters' until it answers. */
  readonly busy = input(false);
  /** Where the last page that arrived starts (Show more): its rows stagger from their own first one, and the rows before it, already in sight, keep 0. */
  readonly batchStart = input(0);
  /** The backlog's lists (plan decision 28, mockups report C1-B3): a lead column, closer columns; the issue list keeps the default. */
  readonly density = input<'default' | 'compact'>('default');
  /** False in the backlog's lists: the rows leave their status out. */
  readonly showStatus = input(true);
  /** The id of the heading that names the list (a pane's or a sprint's); without one it is named "Issues". */
  readonly labelledBy = input<string | null>(null);
  /** The project has an epic-level type: the rows get the Epic column (epics design). */
  readonly epics = input(false);
  /** The rows open the issue preview (the issue list). */
  readonly peek = input(false);
  /** The key the preview shows: its row in the list's hover fill (issue preview design, "The pane"). */
  readonly open = input<string | null>(null);
  readonly more = output<void>();
  /** A close that changed rows reads the list again inside the reorder motion: the rows slide to their places. */
  protected readonly sliding = computed(() => reordering().has(ISSUES_MOTION));
  protected readonly compact = computed(() => this.density() === 'compact');
  protected readonly name = $localize`Issues`;
  /** Widths of the placeholder titles, so the rows do not look stamped. */
  protected readonly placeholders = ['48%', '38%', '52%', '35%', '44%', '40%'];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected staggerIndex(index: number): number {
    return Math.max(0, index - this.batchStart());
  }

  /** The link of the row at this place, to put focus on (the first of a page that arrived), or null. */
  link(index: number): HTMLAnchorElement | null {
    return (
      this.host.querySelectorAll<HTMLAnchorElement>('ul > li > app-issue-row > a')[index] ?? null
    );
  }
}
