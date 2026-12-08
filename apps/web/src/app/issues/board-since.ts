import { Component, computed, inject, input, LOCALE_ID, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { VIEW_WORDS } from './view-words';
import { ButtonDirective } from '../ui/atoms/button';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { KeyCap } from '../ui/atoms/key-cap';
import { NOW } from '../ui/format/now';
import { sentenceTime } from '../ui/format/relative-time';

/** "Since your last visit" above the board (board-c frame 01, moves frames 12 to 14; plan decisions 17 and 19): the changed mark as the line's legend, when the last visit was in words and no number ("Changed since your last visit, 4 hours ago.", the words of the changed filter beside it and of the marks; the owner, 2026-12-08: the longer sentence took two lines), and "Next changed", which carries `aria-keyshortcuts="J"` and shows the J key cap (hidden from the name: the button says what it does). Below 640 px the button goes under the sentence (frame 11). Presentational: it emits `next`. */
@Component({
  selector: 'app-board-since',
  imports: [ButtonDirective, ChangedMark, KeyCap, RouterLink],
  template: `
    <p class="since">
      <app-changed-mark size="line" decorative />
      <span class="said">
        @let when = visit();
        @if (when.on) {
          <span i18n
            >Changed since your last visit, on
            <time [attr.datetime]="since()">{{ when.words }}</time>.</span
          >
        } @else {
          <span i18n
            >Changed since your last visit,
            <time [attr.datetime]="since()">{{ when.words }}</time>.</span
          >
        }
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
    /* The legend on the sentence's middle: beside one line it stands with the sentence and the button; under 640, where the sentence may wrap, on its first line. */
    app-changed-mark {
      align-self: center;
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
      app-changed-mark {
        align-self: start;
        margin-block-start: var(--space-4);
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
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** The visit in a sentence's words: "3 hours ago", "yesterday", or a day that takes "on" ("on 12 Nov"). */
  protected readonly visit = computed(() =>
    sentenceTime(new Date(this.since()), this.now(), this.locale),
  );
  /** The key J answers to: a key, not a word. */
  protected readonly key = 'J';
}
