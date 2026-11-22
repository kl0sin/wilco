import { Component, ElementRef, booleanAttribute, inject, input, output } from '@angular/core';
import { STATUS_COLOURS, type StatusColour } from '@wilco/contracts';
import { Icon } from '../atoms/icon';
import { STATUS_LOOK_NAMES, StatusGlyph } from '../atoms/status-glyph';
import { TypeIcon } from '../atoms/type-icon';

/** One choice: its value and the words that name it. */
export interface SwatchOption<T extends string = string> {
  value: T;
  label: string;
}

/** The palette tokens as swatches, each named by its look (decision 37): all eight by default, or a category's (decision 14). */
export function colourOptions(
  colours: readonly StatusColour[] = STATUS_COLOURS,
): SwatchOption<StatusColour>[] {
  return colours.map((value) => ({ value, label: STATUS_LOOK_NAMES[value] }));
}

let groups = 0;

/** A radio group drawn as swatches (docs/design/design-system.md 5.5 Colour swatch group, settings-controls frame 03): a fieldset named by its legend, native radios, each a pill with its glyph (`status`: the status glyph of the token, `type`: the type icon) and its words, so a colour is never told by colour alone; the chosen one ringed with the selection ring and a check. `compact` draws the glyphs alone (their words stay for screen readers), for an option's colour in its row. Arrows move and choose, as radios do. One-way: it asks for a choice through `chosen` and puts every radio back to `value`, so a choice the page does not take up (a refused save) leaves the stored one checked. The issue type's icon and level choices are the same group with other options (settings-types frame 03). */
@Component({
  selector: 'app-swatch-group',
  imports: [Icon, StatusGlyph, TypeIcon],
  template: `
    <fieldset [disabled]="disabled()" [class.compact]="compact()">
      <legend [class]="compact() ? 'tw:sr-only' : 'wl-label'">{{ legend() }}</legend>
      <div class="swatches">
        @for (option of options(); track option.value) {
          <label
            class="swatch"
            [class.chosen]="option.value === value()"
            [attr.title]="compact() ? option.label : null"
          >
            <input
              type="radio"
              [name]="name"
              [value]="option.value"
              [checked]="option.value === value()"
              (change)="choose(option.value)"
            />
            @switch (glyph()) {
              @case ('status') {
                <app-status-glyph [color]="option.value" />
              }
              @case ('type') {
                <app-type-icon [icon]="option.value" [name]="option.label" aria-hidden="true" />
              }
            }
            <span class="words" [class.tw:sr-only]="compact()">{{ option.label }}</span>
            @if (option.value === value()) {
              <app-icon name="check" [size]="12" />
            }
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    fieldset {
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-block-end: var(--space-8);
      padding: 0;
    }
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
    }
    .swatch {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      padding-block: 0;
      padding-inline: var(--space-10) var(--space-12);
      border-radius: var(--radius-pill);
      background: var(--field);
      box-shadow: var(--ring-control);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-ui);
      color: var(--text);
      white-space: nowrap;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    /* The radio is the swatch's whole target, transparent over it, so a click, a tap or a test tool reaches the real control. */
    input {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      margin: 0;
      opacity: 0;
      cursor: inherit;
    }
    .chosen {
      padding-inline-end: var(--space-8);
      background: var(--card);
      box-shadow: var(--ring-selected);
      font-weight: var(--fw-strong);
    }
    .swatch:has(:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    @media (hover: hover) {
      .swatch:not(.chosen):hover {
        background-image: linear-gradient(var(--hover-veil), var(--hover-veil));
      }
    }
    fieldset:disabled .swatch {
      background: var(--strip-track);
      opacity: 0.5;
      cursor: not-allowed;
    }
    /* Compact (settings-org-fields frame 03, an option's colour in its row): the glyph alone in a round swatch, its words for screen readers, the chosen one ringed with a check badge at its corner so chosen and focused differ by more than a ring. */
    .compact .swatches {
      gap: var(--space-4);
    }
    .compact .swatch {
      justify-content: center;
      inline-size: var(--control-sm);
      min-block-size: var(--control-sm);
      padding: 0;
      border-radius: var(--radius-round);
    }
    .compact app-icon {
      position: absolute;
      inset-block-end: calc(-1 * var(--space-4));
      inset-inline-end: calc(-1 * var(--space-4));
      display: grid;
      place-items: center;
      inline-size: var(--space-16);
      block-size: var(--space-16);
      border-radius: var(--radius-round);
      background: var(--select-dot);
      box-shadow: var(--ring-gap);
      color: var(--card);
    }
    /* Windows contrast themes drop the rings: the chosen swatch keeps a border. */
    @media (forced-colors: active) {
      .swatch {
        --forced-edge: 1px;
        border: var(--forced-edge) solid transparent;
      }
      .chosen {
        border-color: CanvasText;
      }
    }
  `,
})
export class SwatchGroup<T extends string = string> {
  readonly legend = input.required<string>();
  readonly options = input.required<readonly SwatchOption<T>[]>();
  readonly value = input.required<T>();
  /** What each swatch draws before its words. */
  readonly glyph = input<'status' | 'type' | null>(null);
  readonly disabled = input(false);
  /** The glyphs alone, the legend and each look's words for screen readers only: a colour in a row that names it elsewhere. */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly chosen = output<T>();

  protected readonly name = `wl-swatches-${++groups}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected choose(value: T): void {
    this.chosen.emit(value);
    // A native radio checks itself; the group shows what is stored until the page says otherwise.
    for (const radio of this.host.querySelectorAll<HTMLInputElement>('input'))
      radio.checked = radio.value === this.value();
  }
}
