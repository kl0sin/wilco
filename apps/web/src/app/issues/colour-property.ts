import { Component, computed, input, output } from '@angular/core';
import type { EpicColor } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';
import { COLOUR_NAMES, COLOURS, colourSwatch } from './epic-words';

/** An epic's Colour row in Details (epics design, "The web: the epic page"): the tag's glyph on its tint and the colour's name, one line as tall as every other row (`--prop-row`). For a project Admin it is the rail's property select of the five; for everyone else the same glyph and name as text. Tells the colour picked; nothing for the one it has. */
@Component({
  selector: 'app-colour-property',
  imports: [EpicTag, Select, SelectOptionTemplate],
  template: `
    @if (canEdit()) {
      <app-select
        look="property"
        [options]="options"
        [value]="color()"
        controlled
        (picked)="pick($event)"
        label="Colour:"
        i18n-label
      >
        <ng-template appSelectOption [appSelectOptionOf]="options" let-option>
          <span class="line"
            ><app-epic-tag [epic]="swatch(option.value)" name="hidden" />{{ option.label }}</span
          >
        </ng-template>
      </app-select>
    } @else {
      <span class="value line"
        ><app-epic-tag [epic]="swatch(color())" name="hidden" />{{ name() }}</span
      >
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .line {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
      white-space: nowrap;
    }
    app-epic-tag {
      flex: none;
    }
    /* A read-only value starts where a select's value does, as the rail's other values. */
    .value {
      min-block-size: var(--prop-row);
      padding-inline: var(--space-8);
    }
  `,
})
export class ColourProperty {
  /** The epic's key, for the swatch. */
  readonly epicKey = input.required<string>();
  readonly color = input.required<EpicColor>();
  readonly canEdit = input(false);
  readonly picked = output<EpicColor>();
  protected readonly options: readonly SelectOption<EpicColor>[] = COLOURS.map((value) => ({
    value,
    label: COLOUR_NAMES[value],
  }));
  protected readonly name = computed(() => COLOUR_NAMES[this.color()]);

  protected swatch(color: EpicColor) {
    return colourSwatch(this.epicKey(), color);
  }

  protected pick(color: EpicColor): void {
    if (color !== this.color()) this.picked.emit(color);
  }
}
