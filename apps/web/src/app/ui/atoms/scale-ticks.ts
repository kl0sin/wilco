import { Component, computed, input } from '@angular/core';

/** A select field drawn as a scale (ideas design, "The idea's own fields": Impact and Effort): the field's name in `--text3`, as many short upright ticks as the field has active options, filled to the chosen option's place among them, then the option's word in lower case (bare, in an idea's Details, as the option is written). Every level's word is held in the word's place, only the chosen one shown, so the part is as wide as its widest word and the ticks of one field line up down a list. The drawing is hidden from screen readers, which read the field and its level as one phrase ("Impact: very high"). */
@Component({
  selector: 'app-scale-ticks',
  template: `
    <span class="drawn" aria-hidden="true">
      <!-- The space (no room in the flex row) keeps the name and the word two words for whoever reads the drawn text, as WCAG 2.5.3's label-in-name check does. -->
      @if (!bare()) {
        <span class="label">{{ label() }}</span>&ngsp;
      }
      <span class="ticks">
        @for (tick of ticks(); track $index) {
          <i [class.on]="tick"></i>
        }
      </span>
      <span class="words">
        @for (word of words(); track word) {
          <span class="word" [class.shown]="word === shown()">{{ word }}</span>
        }
      </span>
    </span>
    <span class="sr">{{ read() }}</span>
  `,
  styles: `
    /* The prototype's .scw and .sc: the name at least 40 px, 8 px to the ticks, ticks 3 by 10 px 3 px apart, 8 px to the word. */
    :host {
      --scale-label: var(--space-40);
      --scale-gap: var(--space-8);
      --tick-width: calc(var(--space-6) / 2);
      --tick-height: var(--space-10);
      --tick-gap: calc(var(--space-6) / 2);
      --scale-word: calc((var(--fs-caption) + var(--fs-small)) / 2);
      --hidden-size: 1px;
      display: inline-flex;
      flex: none;
      min-inline-size: 0;
      white-space: nowrap;
    }
    .drawn {
      display: inline-flex;
      align-items: center;
      gap: var(--scale-gap);
    }
    .label {
      min-inline-size: var(--scale-label);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    .ticks {
      display: inline-flex;
      align-items: center;
      gap: var(--tick-gap);
    }
    i {
      inline-size: var(--tick-width);
      block-size: var(--tick-height);
      border-radius: calc(var(--tick-width) / 2);
      background: var(--strip-track);
    }
    i.on {
      background: var(--text2);
    }
    /* Every word in one grid cell: the cell is as wide as the widest, and only the chosen one is seen. */
    .words {
      display: inline-grid;
      font-size: var(--scale-word);
      color: var(--text2);
    }
    .word {
      grid-area: 1 / 1;
      visibility: hidden;
    }
    .word.shown {
      visibility: visible;
    }
    .sr {
      position: absolute;
      inline-size: var(--hidden-size);
      block-size: var(--hidden-size);
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
})
export class ScaleTicks {
  /** The field's name. */
  readonly label = input.required<string>();
  /** No drawn name: where the field is named beside it (an idea's Details term); still read with the level. */
  readonly bare = input(false, { transform: (value: boolean | '') => value !== false });
  /** The field's active options' words, lowest first. */
  readonly levels = input.required<readonly string[]>();
  /** The chosen option's word; null when none is chosen. */
  readonly level = input.required<string | null>();

  /** In a list's row the word in lower case; bare, in an idea's Details beside the other selects' values, as the option is written (review 5, point 8). */
  private readonly lower = (word: string) => (this.bare() ? word : word.toLocaleLowerCase());
  protected readonly shown = computed(() => {
    const level = this.level();
    return level === null ? null : this.lower(level);
  });
  private readonly place = computed(() => {
    const level = this.level();
    return level === null ? 0 : this.levels().indexOf(level) + 1;
  });
  protected readonly ticks = computed(() => this.levels().map((_, index) => index < this.place()));
  /** The levels' words, and the chosen one when the field no longer offers it. */
  protected readonly words = computed(() => {
    const words = this.levels().map(this.lower);
    const shown = this.shown();
    return shown === null || words.includes(shown)
      ? [...new Set(words)]
      : [...new Set(words), shown];
  });
  protected readonly read = computed(() => {
    const shown = this.shown();
    return shown === null ? this.label() : $localize`${this.label()}:field:: ${shown}:level:`;
  });
}
