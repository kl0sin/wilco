import { Component, input } from '@angular/core';
import { StatusGlyph } from './status-glyph';

/** A status as a value: its glyph and its name in one run that never wraps, so the two never split (audit 1.5); a name too long for its cell ends in an ellipsis instead of widening it, the whole name still in the text. In a sentence (`--value-label-display: inline` with `--value-label-white-space: normal`) the name wraps between its words while the glyph stays with the first one: the break between them belongs to the host, which never wraps. The name says the status; the glyph only repeats it. */
@Component({
  selector: 'app-status-label',
  imports: [StatusGlyph],
  template: `<app-status-glyph [color]="status().color" /><span>{{ status().name }}</span>`,
  styles: `
    /* Public --value-label-display: inline lets the label run in a sentence, so the words after it keep to its name instead of breaking after a box (the activity). */
    :host {
      display: var(--value-label-display, inline-flex);
      align-items: center;
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
    }
    app-status-glyph {
      flex-shrink: 0;
    }
    /* Public --value-label-white-space: normal lets the name wrap between its words (a sentence in the activity). */
    span {
      min-inline-size: 0;
      white-space: var(--value-label-white-space, nowrap);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Public --value-label-gap: the room between the glyph or face and the name (the activity's sentences draw it tighter). */
    app-status-glyph {
      margin-inline-end: var(--value-label-gap, var(--space-8));
      vertical-align: middle;
    }
  `,
})
export class StatusLabel {
  readonly status = input.required<{ name: string; color: string }>();
}
