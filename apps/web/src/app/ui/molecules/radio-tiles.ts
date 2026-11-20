import { Component, computed, inject, input, model } from '@angular/core';

let groups = 0;
let tiles = 0;

/** A choice of one among a few, each drawn as a tile (new-project mockup): a real fieldset with its legend around `app-radio-tile`s, two to a row and one below 640 px. Each tile is a label around a native radio, so the browser gives arrow keys, the checked state and the form's own submit; `value` is the chosen tile's value. */
@Component({
  selector: 'app-radio-tiles',
  template: `
    <fieldset>
      <legend class="wl-label">{{ legend() }}</legend>
      <div class="tiles"><ng-content /></div>
    </fieldset>
  `,
  styles: `
    :host {
      display: block;
    }
    fieldset {
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin-block-end: var(--space-10);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-12);
    }
    @media (width < 640px) {
      .tiles {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class RadioTiles {
  readonly legend = input.required<string>();
  readonly value = model.required<string>();
  /** One name per group, so two groups on a page keep their own arrow keys. */
  readonly name = `wl-radio-tiles-${++groups}`;
}

/** One tile of `app-radio-tiles`: a radio named by its heading and described by the projected body (a status flow, a sentence). Checked, it takes the 2 px selection ring and the card background; hovered, it lifts; focused, the ring goes round the whole tile. */
@Component({
  selector: 'app-radio-tile',
  template: `
    <label class="tile">
      <input
        type="radio"
        [name]="group.name"
        [value]="value()"
        [checked]="checked()"
        [attr.aria-labelledby]="id + '-heading'"
        [attr.aria-describedby]="id + '-body'"
        (change)="group.value.set(value())"
      />
      <span class="heading" [id]="id + '-heading'"><span class="dot"></span>{{ heading() }}</span>
      <span class="body" [id]="id + '-body'"><ng-content /></span>
    </label>
  `,
  styles: `
    :host {
      --radio-size: 16px;
      --radio-ring: inset 0 0 0 1.5px var(--control-ring);
      --radio-checked: inset 0 0 0 5px var(--select-dot);
      --tile-ring: var(--ring-control);
      display: block;
    }
    .tile {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      block-size: 100%;
      box-sizing: border-box;
      padding: var(--space-14) var(--space-16) var(--space-16);
      border-radius: var(--radius-lg);
      background: var(--field);
      box-shadow: var(--tile-ring);
      cursor: pointer;
      transition:
        var(--transition-colors),
        transform var(--dur-fast) var(--curve-out);
    }
    /* The native radio, transparent, over the whole tile: a click or a tap anywhere on it is the radio's own, and the drawn dot shows its state. */
    input {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }
    .tile:has(:checked) {
      --tile-ring: var(--ring-selected);
      background: var(--card);
    }
    .tile:has(:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    @media (hover: hover) {
      .tile:hover {
        box-shadow: var(--tile-ring), var(--hover-shadow);
        transform: translateY(var(--lift));
      }
    }
    .heading {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .dot {
      flex-shrink: 0;
      inline-size: var(--radio-size);
      block-size: var(--radio-size);
      border-radius: var(--radius-round);
      box-shadow: var(--radio-ring);
      transition: box-shadow var(--dur-fast) var(--curve-out);
    }
    .tile:has(:checked) .dot {
      box-shadow: var(--radio-checked);
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
  `,
})
export class RadioTile {
  protected readonly group = inject(RadioTiles);
  readonly value = input.required<string>();
  readonly heading = input.required<string>();
  protected readonly id = `wl-radio-tile-${++tiles}`;
  protected readonly checked = computed(() => this.group.value() === this.value());
}
