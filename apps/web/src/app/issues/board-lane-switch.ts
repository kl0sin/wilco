import { Component, input, output } from '@angular/core';
import type { Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { StatusGlyph } from '../ui/atoms/status-glyph';

/** The narrowest strip that holds two lanes, in px of its own width (board-lanes.css: 2 × (--lane-min 296 + --board-gap 16) − 16, and the 4 before the first lane and after the last; scripts/tokens.test.mjs holds the two together). Narrower, it holds one, and the board and its outline draw the lane switcher above it. */
export const TWO_LANES = 616;

/** The board's lane switcher (the owner, 2026-12-24, board-edges prototype item 4 C): while the strip holds one lane, a row of the open lanes above it, each a small quiet button with its status glyph and name, whole words, wrapping to a second line where they do not fit on one. The lane in view is the chosen one (`aria-current`, the chosen segment's look); a press asks for its lane (`picked`, the lane's index). The Done column is not in it: it stays the rail beside the strip. Presentational: the page decides when it shows and brings the lane into view. */
@Component({
  selector: 'app-board-lane-switch',
  imports: [ButtonDirective, StatusGlyph],
  template: `
    <nav class="wl-choice" aria-label="Lanes" i18n-aria-label>
      @for (lane of lanes(); track lane.id) {
        <button
          type="button"
          appButton="ghost"
          size="sm"
          [attr.aria-current]="$index === current() ? 'true' : null"
          (click)="picked.emit($index)"
        >
          <app-status-glyph [color]="lane.color" />{{ lane.name }}
        </button>
      }
    </nav>
  `,
  styles: `
    :host {
      display: block;
    }
    .wl-btn {
      gap: var(--space-6);
    }
  `,
})
export class BoardLaneSwitch {
  /** The open lanes' statuses, in the strip's order. */
  readonly lanes = input.required<readonly Status[]>();
  /** The index of the lane in view. */
  readonly current = input(0);
  readonly picked = output<number>();
}
