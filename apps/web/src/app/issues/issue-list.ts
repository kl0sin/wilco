import { Component, ElementRef, inject, input, output } from '@angular/core';
import type { IssueListItem } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { IssueRow } from './issue-row';

/** A project's issues as one page card (issue-list-c frames 02, 06 and 13): a `.wl-list` whose columns every row takes as its subgrid (type, key as wide as the widest key, title, priority, size, face; no status column, the owner's default), and "Show more" in the card's foot while there are more, with no number. `null` draws skeleton rows of the same grid while the list is on its way (inside the page state, which says the words). With `stagger`, rows fade in one after another: the page asks for it only when they arrive after the skeleton (4.2), and a page that Show more brought staggers from its own first row (`batchStart`). Under 640 a row is two lines (frame 13). */
@Component({
  selector: 'app-issue-list',
  imports: [IssueRow, LinkDirective],
  template: `
    <div class="wl-card">
      @if (items(); as items) {
        <!-- role="list": Safari drops the list role of a ul whose bullets are gone. -->
        <ul
          class="wl-list list-grid"
          role="list"
          aria-label="Issues"
          i18n-aria-label
          [class.wl-stagger]="stagger()"
          [attr.aria-busy]="busy() || null"
        >
          @for (item of items; track item.id) {
            <li class="wl-row list-row" [style.--i]="staggerIndex($index)">
              <app-issue-row [item]="item" />
            </li>
          }
        </ul>
        @if (hasMore()) {
          <div class="foot">
            <button type="button" appLink (click)="more.emit()" i18n>Show more</button>
          </div>
        }
      } @else {
        <div class="wl-list list-grid" aria-hidden="true">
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
      display: block;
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
        grid-template-columns: var(--issue-list-type) minmax(0, 1fr) auto var(--issue-list-face);
        grid-template-rows: auto auto;
        gap: var(--space-4) var(--space-12);
        grid-column: auto;
        padding: var(--space-10) var(--space-16) var(--space-12);
      }
      .sk-type {
        grid-area: 1 / 1;
      }
      .sk-key {
        grid-area: 1 / 2;
      }
      .sk-status {
        display: block;
        grid-area: 1 / 3;
        inline-size: var(--issue-list-status-skeleton);
      }
      .sk-title {
        grid-area: 2 / 1 / 3 / -1;
      }
      .sk-title-more {
        display: block;
        grid-area: 3 / 1 / 4 / -1;
        inline-size: var(--issue-list-title-more);
      }
      .sk-face {
        grid-area: 1 / 4;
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
  readonly more = output<void>();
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
