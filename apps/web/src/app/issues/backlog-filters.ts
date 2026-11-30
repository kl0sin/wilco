import { Component, booleanAttribute, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EpicRef } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { ResultSummary } from '../ui/atoms/result-summary';
import { EpicShown } from './epic-shown';

const UPDATE_FAILED = $localize`The backlog could not be updated.`;

/** The backlog's Showing line (filters design, "The web: the page"), under the header and above the panes: the board's line and its rules, never a count. The sentence through `app-result-summary` ("Updating…" once a change has waited, each answer said once); with one epic alone its tag, Show all and Open the epic, else Clear filters; after a failed change "The backlog could not be updated." with Try again. Presentational: it emits `clear` (Clear filters, Show all) and `again` (Try again); the page projects the saved view's part at the line's end. */
@Component({
  selector: 'app-backlog-filters',
  imports: [ResultSummary, EpicShown, LinkDirective, RouterLink],
  template: `
    @let shown = epic();
    <p class="summary">
      <!-- One epic alone: the line draws its tag, as the board's does; the sentence is still said through the summary, which is then out of sight. -->
      <app-result-summary
        [text]="text()"
        [busy]="busy()"
        [revision]="revision()"
        [style.display]="shown ? 'none' : null"
      />
      @if (shown) {
        <app-epic-shown [epic]="shown" />
      }
      @if (failed()) {
        <span role="alert">{{ failedText }}</span>&ngsp;
        <button type="button" appLink (click)="again.emit()" i18n>Try again</button>
      }
      @if (shown) {
        <button type="button" appLink (click)="clear.emit()" i18n>Show all</button>
        <a appLink [routerLink]="['/issues', shown.key]" i18n>Open the epic</a>
      } @else if (clearable()) {
        <button type="button" appLink (click)="clear.emit()" i18n>Clear filters</button>
      }
      <!-- The saved view's part of the line (views design, "The Showing line's view part"), at its end. -->
      <ng-content />
    </p>
  `,
  // The board's .summary rules (board-page.css), with their tokens.
  styles: `
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-16);
      /* As tall as Clear filters (the link's 24 px, link.css) from the start: the line does not grow when it comes with the answer. */
      min-block-size: var(--space-24);
      margin: 0 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .summary [role='alert'] {
      color: var(--danger-text);
    }
  `,
})
export class BacklogFilters {
  /** The sentence of the lists shown (`summary`). */
  readonly text = input.required<string>();
  /** A filter change is on its way. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** A new answer: the sentence is said again even when its words stay. */
  readonly revision = input<unknown>(undefined);
  /** The one epic shown alone, or null. */
  readonly epic = input<EpicRef | null>(null);
  /** The last filter change could not be read. */
  readonly failed = input(false, { transform: booleanAttribute });
  /** The lists shown are filtered: Clear filters is offered (as on the board, not while only a first filter is on its way, nor after it failed). */
  readonly clearable = input(true, { transform: booleanAttribute });
  readonly clear = output<void>();
  readonly again = output<void>();
  protected readonly failedText = UPDATE_FAILED;
}
