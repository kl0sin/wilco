import { Component, input } from '@angular/core';
import { StatusGlyph } from './status-glyph';

/** A status as a value: its glyph and its name in one run that never wraps, so the two never split (audit 1.5); a name too long for its cell ends in an ellipsis instead of widening it, the whole name still in the text. The name says the status; the glyph only repeats it. */
@Component({
  selector: 'app-status-label',
  imports: [StatusGlyph],
  template: `<app-status-glyph [color]="status().color" /><span>{{ status().name }}</span>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
    }
    app-status-glyph {
      flex-shrink: 0;
    }
    span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class StatusLabel {
  readonly status = input.required<{ name: string; color: string }>();
}
