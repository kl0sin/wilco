import { Component, InjectionToken, type Signal, inject, input } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';

/** The page's epic filter, where there is one (the board): the epics' keys it shows now, and an epic's tag pressed on the card `key`, which the page adds to the address or takes out of it. Without it the tag is words only. */
export interface EpicFilter {
  readonly active: Signal<readonly string[]>;
  pick(epic: string, key: string): void;
}
export const EPIC_FILTER = new InjectionToken<EpicFilter>('EPIC_FILTER');

/** An epic's tag on a board card or a done row (epics design, "Where the tag goes"): with the page's `EPIC_FILTER` a pointer shortcut that filters the board by the epic, as a label chip does (out of the tab order and hidden from screen readers, since the card's link says "Epic: <name>." and the Epic filter is the keyboard's way; a press never takes focus, and a press that travels is the card's drag: `data-lifts`). Under the pointer an inset 1 px ring in the tag's ink, while the board shows that epic an inset 1.5 px ring in --text, as the prototype's `.eshort`. Without the filter the tag alone. It shrinks before anything else on its line, the name wrapping in whole words. */
@Component({
  selector: 'app-epic-shortcut',
  host: { 'aria-hidden': 'true' },
  imports: [EpicTag],
  template: `
    @if (filter) {
      <button
        type="button"
        tabindex="-1"
        data-lifts
        [class.on]="filter.active().includes(epic().key)"
        (mousedown)="$event.preventDefault()"
        (click)="filter.pick(epic().key, issueKey())"
      >
        <app-epic-tag [epic]="epic()" />
      </button>
    } @else {
      <app-epic-tag [epic]="epic()" />
    }
  `,
  styles: `
    /* The tag's colour is its ink, so the hover ring is currentColor; the filtered ring is the label chip's. */
    :host {
      --epic-hover: inset 0 0 0 1px currentColor;
      --epic-on: inset 0 0 0 1.5px var(--text);
      --epic-reach: calc(var(--space-2) * -1);
      position: relative;
      z-index: var(--z-content);
      display: flex;
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    button {
      position: relative;
      display: flex;
      min-inline-size: 0;
      max-inline-size: 100%;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-key);
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    button app-epic-tag {
      transition: box-shadow var(--dur-fast) var(--curve-out);
    }
    @media (hover: hover) {
      button:hover app-epic-tag {
        box-shadow: var(--epic-hover);
      }
    }
    .on app-epic-tag,
    .on:hover app-epic-tag {
      box-shadow: var(--epic-on);
    }
    /* A finger's tag reaches into the gaps round it, as a label chip's does. */
    @media (pointer: coarse) {
      button::after {
        content: '';
        position: absolute;
        inset: var(--epic-reach);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      button app-epic-tag {
        transition: none;
      }
    }
  `,
})
export class EpicShortcut {
  readonly epic = input.required<EpicRef>();
  /** The card's or row's key: the card a press came from. */
  readonly issueKey = input.required<string>();
  protected readonly filter = inject(EPIC_FILTER, { optional: true });
}
