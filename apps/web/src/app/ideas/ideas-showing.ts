import { Component, input, output } from '@angular/core';
import { LinkDirective } from '../ui/atoms/link';
import { ResultSummary } from '../ui/atoms/result-summary';

/** The Ideas list's Showing line (ideas design, "The Showing line"): the backlog's and the board's line, `app-result-summary` with the board's `.summary` rules (`issues/board-page.css`), as tall as Clear filters from the start so it never grows under the page; the sentence in words, never a number; Clear filters while filters are on; and, for a reader not on the board, the prototype's line beside it. Presentational: the page and the styleguide draw the same markup; it emits `clear`, and the page projects the saved view's part before the person's own display. */
@Component({
  selector: 'app-ideas-showing',
  imports: [LinkDirective, ResultSummary],
  template: `
    <p class="summary">
      <app-result-summary [text]="text()" [spoken]="spoken()" [revision]="revision()" />
      @if (clearable()) {
        <button type="button" appLink (click)="clear.emit()" i18n>Clear filters</button>
      }
      @if (reader()) {
        <span class="reader" i18n
          >You can read everything here; anyone on the board can add you to change it.</span
        >
      }
      <!-- At the line's end: the saved view's part (views design, projected by the page), then the person's own display. -->
      <span class="end">
        <ng-content />
        @if (mine()) {
          <span class="view">
            <span class="yours" i18n>Your view.</span>&ngsp;
            <button type="button" class="quiet" (click)="resetView.emit()" i18n>
              Reset to the board’s
            </button>
            @if (onBoard()) {
              <button type="button" class="quiet" (click)="makeDefault.emit()" i18n>
                Make this the board’s default
              </button>
            }
          </span>
        }
      </span>
    </p>
  `,
  styles: `
    /* The board's .summary rules (issues/board-page.css), with their tokens. */
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-16);
      min-block-size: var(--space-24);
      margin: 0 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .reader {
      color: var(--text3);
    }
    /* The view's line (the prototype's .vline): at the line's end, quiet words that underline on hover and focus. */
    .end,
    .view {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-14);
    }
    .end {
      gap: var(--space-4) var(--space-24);
      margin-inline-start: auto;
    }
    .end:empty {
      display: none;
    }
    .yours {
      color: var(--text3);
    }
    /* Quiet words on a 24 px target, the line's own height. */
    .quiet {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      font: inherit;
      font-weight: var(--fw-medium);
      color: var(--text2);
      cursor: pointer;
    }
    .quiet:is(:hover, :focus-visible) {
      color: var(--text);
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      --underline-offset: 3px;
      text-underline-offset: var(--underline-offset);
    }
  `,
})
export class IdeasShowing {
  readonly text = input.required<string>();
  /** What a change says when it is not the line (nothing matches). */
  readonly spoken = input<string | null>(null);
  /** The answer the line describes: a new one says the sentence again. */
  readonly revision = input<unknown>(undefined);
  readonly clearable = input(false);
  readonly reader = input(false);
  /** The person has a view of their own that is not the board's default: the view's line, with the way back and, for people on the board, the way to share it. */
  readonly mine = input(false);
  readonly onBoard = input(false);
  readonly clear = output<void>();
  readonly resetView = output<void>();
  readonly makeDefault = output<void>();
}
