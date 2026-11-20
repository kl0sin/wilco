import { Component, computed, input } from '@angular/core';

const DRAWN = [
  'st-todo',
  'st-reopened',
  'st-progress',
  'st-review',
  'st-readyqa',
  'st-inqa',
  'st-done',
  'st-closed',
];

/** The status glyphs of board-light.html, chosen by the status's palette token. */
@Component({
  selector: 'app-status-glyph',
  templateUrl: './status-glyph.html',
  styles: `
    :host {
      display: inline-flex;
    }
  `,
})
export class StatusGlyph {
  readonly color = input.required<string>();
  protected readonly drawn = computed(() =>
    DRAWN.includes(this.color()) ? this.color() : 'st-todo',
  );
}
