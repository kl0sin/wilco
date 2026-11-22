import { Component, ElementRef, computed, inject, input, output } from '@angular/core';
import type { IssueListItem } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { IssueRow } from './issue-row';

/** A project's issues as one page card (issue-list-c frames 02, 06 and 13): a `.wl-list` whose columns every row takes as its subgrid (type, key as wide as the widest key, title, priority, size, face; no status column, the owner's default), and "Show more" in the card's foot while there are more, with no number. `null` draws skeleton rows of the same grid while the list is on its way (inside the page state, which says the words). With `stagger`, rows fade in one after another: the page asks for it only when they arrive after the skeleton (4.2), and a page that Show more brought staggers from its own first row (`batchStart`). Under 640 a row is two lines (frame 13). */
@Component({
  selector: 'app-issue-list',
  imports: [IssueRow, LinkDirective],
  template: `
    <div class="wl-card">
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
              <li class="wl-row list-row" [style.--i]="staggerIndex($index)">
                <app-issue-row [item]="item" [showStatus]="showStatus()" [compact]="compact()" />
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
  styles: `
    :host {
      --issue-list-type: 14px;
      --issue-list-priority: 20px;
      --issue-list-size: 28px;
      --issue-list-face: 22px;
      --issue-list-key-skeleton: 48px;
      --issue-list-status-skeleton: 64px;
      --issue-list-title-more: 30%;
      --issue-list-line: 10px;
      /* The row's 24 px inset is an empty track at each end plus the column gap: padding on a subgrid does not reach its tracks. */
      --issue-list-edge: 4px;
      /* The compact density (the backlog, mockups report C1-B3): a lead column (the handle's, 8 before a 24 px handle), closer columns, a 14 px priority column. */
      --issue-list-lead: 32px;
      --issue-list-lead-narrow: 44px;
      --issue-list-priority-compact: 14px;
      display: block;
      /* Inline-size containment, so a narrow card can drop columns: the list then has no width of its own, so its parent must give it one (a block or a stretched grid cell, never a shrink-to-fit box). */
      container: issue-list / inline-size;
    }
    /* One grid for the whole list; each row is its subgrid, so the columns line up whatever a row holds. */
    .list-grid {
      display: grid;
      grid-template-columns:
        var(--issue-list-edge)
        [type-start] var(--issue-list-type)
        [type-end key-start] max-content
        [key-end title-start] minmax(0, 1fr)
        [title-end priority-start] var(--issue-list-priority)
        [priority-end size-start] var(--issue-list-size)
        [size-end face-start] var(--issue-list-face)
        [face-end] var(--issue-list-edge);
      column-gap: var(--space-20);
    }
    .list-grid.compact {
      grid-template-columns:
        [lead-start] var(--issue-list-lead)
        [lead-end type-start] var(--issue-list-type)
        [type-end key-start] max-content
        [key-end title-start] minmax(0, 1fr)
        [title-end priority-start] var(--issue-list-priority-compact)
        [priority-end size-start] var(--issue-list-size)
        [size-end face-start] var(--issue-list-face)
        [face-end] var(--issue-list-edge);
      column-gap: var(--space-12);
    }
    /* A narrow card (a sprint pane at 1024): priority and size leave, the title keeps their room (backlog-c frame 21). */
    @container issue-list (width < 420px) {
      .list-grid.compact {
        grid-template-columns:
          [lead-start] var(--issue-list-lead)
          [lead-end type-start] var(--issue-list-type)
          [type-end key-start] max-content
          [key-end title-start] minmax(0, 1fr)
          [title-end face-start] var(--issue-list-face)
          [face-end] var(--issue-list-edge);
      }
      .compact .sk-priority,
      .compact .sk-size {
        display: none;
      }
    }
    .list-row {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: center;
      min-block-size: var(--control-xxl);
    }
    /* The foot under a full-width hairline: the row divider. */
    .foot {
      padding: var(--space-8) var(--space-12);
      box-shadow: var(--divider);
    }
    .foot button {
      --link-pad: var(--space-6) var(--space-8);
    }
    .wl-skeleton {
      block-size: var(--issue-list-line);
    }
    .sk-type {
      grid-column: type;
      inline-size: var(--issue-list-type);
      block-size: var(--issue-list-type);
      border-radius: var(--radius-xs);
    }
    .sk-key {
      grid-column: key;
      inline-size: var(--issue-list-key-skeleton);
    }
    .sk-title {
      grid-column: title;
      inline-size: var(--w);
    }
    .sk-priority {
      grid-column: priority;
      inline-size: var(--issue-list-line);
    }
    .sk-size {
      grid-column: size;
      inline-size: var(--issue-list-face);
      block-size: var(--issue-list-face);
    }
    .sk-face {
      grid-column: face;
      inline-size: var(--issue-list-face);
      block-size: var(--issue-list-face);
      border-radius: var(--radius-round);
    }
    /* The status and a title's second line show only in the two-line rows under 640. */
    .sk-status,
    .sk-title-more {
      display: none;
    }
    /* Two lines: type, key, status and face, then the title under them (frame 13), as tall as the real rows. */
    @media (width < 640px) {
      .list-grid {
        display: block;
      }
      .list-row {
        grid-template-columns:
          [type-start] var(--issue-list-type)
          [type-end key-start] minmax(0, 1fr)
          [key-end status-start] auto
          [status-end face-start] var(--issue-list-face)
          [face-end];
        grid-template-rows: auto auto;
        gap: var(--space-4) var(--space-12);
        grid-column: auto;
        padding: var(--space-10) var(--space-16) var(--space-12);
      }
      /* The backlog's two-line rows: the lead column (the handle's 44 px target) on both lines, at the card's edge (backlog-c frame 24). */
      .compact > .list-row {
        grid-template-columns:
          [lead-start] var(--issue-list-lead-narrow)
          [lead-end type-start] var(--issue-list-type)
          [type-end key-start] minmax(0, 1fr)
          [key-end status-start] auto
          [status-end face-start] var(--issue-list-face)
          [face-end];
        padding-inline-start: 0;
      }
      .sk-type {
        grid-area: 1 / type;
      }
      .sk-key {
        grid-area: 1 / key;
      }
      .sk-status {
        display: block;
        grid-area: 1 / status;
        inline-size: var(--issue-list-status-skeleton);
      }
      .compact .sk-status {
        display: none;
      }
      .sk-title {
        grid-area: 2 / type-start / 3 / face-end;
      }
      .sk-title-more {
        display: block;
        grid-area: 3 / type-start / 4 / face-end;
        inline-size: var(--issue-list-title-more);
      }
      .sk-face {
        grid-area: 1 / face;
      }
      .sk-priority,
      .sk-size {
        display: none;
      }
    }
  `,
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
  readonly more = output<void>();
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
