import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VIEW_WORDS } from './view-words';
import { ButtonDirective } from '../ui/atoms/button';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { KeyCap } from '../ui/atoms/key-cap';
import { RelativeTimePipe } from '../ui/format/relative-time';

/** "Since your last visit" above the board (board-c frame 01, moves frames 12 to 14; plan decisions 17 and 19): the changed mark as the line's legend, when the last visit was in words and no number ("Your last visit was 4 hours ago. Marked cards changed since then."), and "Next changed", which carries `aria-keyshortcuts="J"` and shows the J key cap (hidden from the name: the button says what it does). Below 640 px the button goes under the sentence (frame 11). Presentational: it emits `next`. */
@Component({
  selector: 'app-board-since',
  imports: [ButtonDirective, ChangedMark, KeyCap, RelativeTimePipe, RouterLink],
  template: `
    <p class="since">
      <app-changed-mark size="line" decorative />
      <span class="said"
        ><span i18n
          >Your last visit was <time [attr.datetime]="since()">{{ since() | relativeTime }}</time>.
          Marked cards changed since then.</span
        >
        @if (outside(); as whole) {
          &ngsp;<span class="outside"
            >{{ words.outside }}
            <a [routerLink]="whole" class="whole">{{ words.wholeBoard }}</a>.</span
          >
        }
      </span>
      <button
        type="button"
        appButton
        size="sm"
        [attr.aria-keyshortcuts]="key"
        (click)="next.emit()"
      >
        <span class="words" i18n>Next changed</span><app-key-cap bare [key]="key" />
      </button>
    </p>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .since {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: var(--space-6) var(--space-10);
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* --since-said-max is public: the board's filter line keeps the sentence to two short lines beside the filters. */
    .said {
      min-inline-size: 0;
      max-inline-size: var(--since-said-max, none);
    }
    /* A 24 px target (WCAG 2.5.8) inside the sentence: padded and pulled back by the same, so the line keeps its height. */
    .whole {
      --whole-pad: calc((var(--space-24) - 1lh) / 2);
      display: inline-block;
      padding-block: var(--whole-pad);
      margin-block: calc(-1 * var(--whole-pad));
      color: var(--text);
      font-weight: var(--fw-semibold);
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--space-2);
      border-radius: var(--radius-xs);
    }
    .whole:hover {
      text-decoration-color: var(--text);
    }
    app-changed-mark {
      align-self: flex-start;
      margin-block-start: var(--space-4);
    }
    /* The key cap close to the pill's end (frame 01). */
    button {
      --button-gap: var(--space-8);
      padding-inline: var(--space-12) var(--space-6);
    }
    /* The sentence wraps beside its legend, the button under it (board-c frame 11). */
    @media (width < 640px) {
      .since {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        column-gap: var(--space-10);
      }
      button {
        grid-column: 2;
        justify-self: start;
      }
    }
  `,
})
export class BoardSince {
  /** The visit the board compares with (an ISO time). */
  readonly since = input.required<string>();
  readonly next = output<void>();
  /** With a saved view open and changes outside it, the whole board's link: the line adds "Some changes are outside this view: the whole board." (views design, "The board"). */
  readonly outside = input<readonly string[] | null>(null);
  protected readonly words = VIEW_WORDS;
  /** The key J answers to: a key, not a word. */
  protected readonly key = 'J';
}
