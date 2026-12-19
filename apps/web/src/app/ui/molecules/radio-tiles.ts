import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
} from '@angular/core';
import { announcePolitely } from '../atoms/announce';
import { Icon } from '../atoms/icon';
import { Enter } from '../atoms/enter-leave';

let groups = 0;
let tiles = 0;

/** A choice of one among a few, each drawn as a tile (new-project mockup): a real fieldset with its legend around `app-radio-tile`s, two to a row and one below 640 px. Each tile is a label around a native radio, so the browser gives arrow keys, the checked state and the form's own submit; `value` is the chosen tile's value (`''` while none is). `error` is said under the tiles and describes the fieldset while it is there, which is then invalid; it is not a live region: whoever sets it calls `focus()`, as with the form field (docs/design/design-system.md 5.2). Public component tokens: `--radio-tiles-gap` and `--radio-tiles-columns` (two to a row by default) here, `--radio-tile-pad`, `--radio-tile-heading-size` and `--radio-tile-heading-line` on the tiles, and the radio atom's `--radio-box` (the move panel's compact tiles). */
@Component({
  selector: 'app-radio-tiles',
  imports: [Enter, Icon],
  template: `
    <fieldset
      [attr.aria-describedby]="error() ? errorId : null"
      [attr.aria-invalid]="error() ? 'true' : null"
    >
      <legend class="wl-label">{{ legend() }}</legend>
      <div class="tiles"><ng-content /></div>
      @if (error(); as error) {
        <p class="wl-error" [id]="errorId" [appEnter]="'wl-enter'">
          <app-icon name="warning" [size]="12" />{{ error }}
        </p>
      }
    </fieldset>
  `,
  styles: `
    :host {
      --radio-tiles-gap: var(--space-12);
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
      grid-template-columns: var(--radio-tiles-columns, repeat(2, minmax(0, 1fr)));
      gap: var(--radio-tiles-gap);
    }
    .wl-error {
      margin-block-start: var(--space-8);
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
  readonly error = input<string | null>(null);
  /** A choice is required (the move panel's resolution): every radio says so, as the native `required` of a radio group does. */
  readonly required = input(false, { transform: booleanAttribute });
  protected readonly errorId = `${this.name}-error`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Puts focus on the checked radio, or the first, once the error just set is rendered and describes the group; a radio that already has focus is not read again, so the error is said politely instead. */
  focus(): void {
    afterNextRender(
      () => {
        const radio =
          this.host.querySelector<HTMLInputElement>('input[type="radio"]:checked') ??
          this.host.querySelector<HTMLInputElement>('input[type="radio"]');
        if (!radio) return;
        const error = this.error();
        if (radio !== document.activeElement) radio.focus();
        else if (error) announcePolitely(this.injector, error, () => radio.isConnected);
      },
      { injector: this.injector },
    );
  }
}

/** One tile of `app-radio-tiles`: a radio named by its heading and described by the projected body (a status flow, a sentence); a decorative mark projected with the `lead` attribute (a product's tile) sits between the dot and the heading. Its look is the shared selection tile and radio dot (`ui/atoms/radio.css`): checked, it takes the 2 px selection ring and the card background; hovered, it lifts; focused, the ring goes round the whole tile. */
@Component({
  selector: 'app-radio-tile',
  template: `
    <label class="tile wl-choice-tile">
      <input
        type="radio"
        [name]="group.name"
        [value]="value()"
        [checked]="checked()"
        [required]="group.required()"
        [attr.aria-labelledby]="id + '-heading'"
        [attr.aria-describedby]="body.textContent?.trim() ? id + '-body' : null"
        (change)="group.value.set(value())"
      />
      <span class="heading" [id]="id + '-heading'"
        ><span class="dot"
          ><span class="wl-radio" [class.wl-radio--checked]="checked()"></span></span
        ><ng-content select="[lead]" /><span class="name">{{ heading() }}</span></span
      >
      <span class="body" [id]="id + '-body'" #body><ng-content /></span>
    </label>
  `,
  styles: `
    :host {
      --radio-tile-pad: var(--space-14) var(--space-16) var(--space-16);
      --radio-tile-heading-size: var(--fs-emphasis);
      --radio-tile-heading-line: var(--lh-emphasis);
      display: block;
    }
    /* The look (field, rings, chosen, focus) is the shared .wl-choice-tile (radio.css); the tile adds its layout and the lift. */
    .tile {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      block-size: 100%;
      box-sizing: border-box;
      padding: var(--radio-tile-pad);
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
    @media (hover: hover) {
      .tile:hover {
        box-shadow: var(--choice-tile-ring), var(--hover-shadow);
        transform: translateY(var(--lift));
      }
    }
    /* The dot sits on the heading's first line when a long name wraps. */
    .heading {
      display: flex;
      align-items: flex-start;
      gap: var(--space-10);
      font-size: var(--radio-tile-heading-size);
      line-height: var(--radio-tile-heading-line);
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .dot {
      display: flex;
      align-items: center;
      block-size: var(--radio-tile-heading-line);
    }
    /* A project-defined name with no space in it (a resolution, milestone 7) breaks instead of running out of the tile at 390 (design system 9). */
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* The drawn dot of the radio stretched over the tile, on the tile's own background. */
    .heading .wl-radio {
      --radio-fill: transparent;
    }
    /* A tile with only a heading (a resolution of the move panel) takes no room for a body, and is described only when its body has words (see aria-describedby above). */
    .body:empty {
      display: none;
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
