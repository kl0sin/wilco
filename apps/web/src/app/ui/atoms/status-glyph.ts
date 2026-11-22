import { Component, computed, input } from '@angular/core';
import type { StatusColour } from '@wilco/contracts';

/** Each palette token named by how its glyph looks, so a colour is never told by colour alone (plan M7 decision 37, as the settings-controls mockup words them: the to-do ring is dashed, the closed glyph a cross). */
export const STATUS_LOOK_NAMES: Readonly<Record<StatusColour, string>> = {
  'st-todo': $localize`Grey dashed ring`,
  'st-reopened': $localize`Red ring`,
  'st-progress': $localize`Amber`,
  'st-review': $localize`Blue`,
  'st-readyqa': $localize`Pink`,
  'st-inqa': $localize`Teal`,
  'st-done': $localize`Green check`,
  'st-closed': $localize`Grey cross`,
};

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
