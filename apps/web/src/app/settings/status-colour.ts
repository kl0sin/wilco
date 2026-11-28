import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { STATUS_COLOURS_BY_CATEGORY, type Status, type StatusColour } from '@wilco/contracts';

/** What the button colours: a status (its category's colours only), or anything named with a colour, such as a field's option (all eight). */
export type Coloured = Pick<Status, 'name' | 'color'> & { category?: Status['category'] };
import { ButtonDirective } from '../ui/atoms/button';
import { MENU_POSITIONS_START } from '../ui/atoms/menu';
import { STATUS_LOOK_NAMES, StatusGlyph } from '../ui/atoms/status-glyph';
import { SwatchGroup, colourOptions } from '../ui/molecules/swatch-group';

/** A status's colour in its row (settings-statuses frames 01, 02, 12, 17; decision 14): the status glyph as a button named "Colour of In QA: Teal" that opens a small panel (a non-modal dialog) with the swatch group of its category's colours only. A choice asks for the colour through `chosen` and closes the panel; Escape, Tab and a click outside close it without a change. Focus goes into the group on the chosen colour, and back to the button after a choice, Escape or Tab. One-way: the glyph shows the stored colour until the answer. While `held`, the button stays focusable and does nothing. */
@Component({
  selector: 'app-status-colour',
  imports: [ButtonDirective, CdkOverlayOrigin, CdkConnectedOverlay, StatusGlyph, SwatchGroup],
  template: `
    <button
      #trigger
      type="button"
      class="trigger"
      appButton="ghost"
      size="sm"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [attr.aria-haspopup]="'dialog'"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="label()"
      [unavailable]="held()"
      (click)="toggle()"
    >
      <app-status-glyph [color]="status().color" />
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="16"
      (overlayOutsideClick)="close(false)"
      (detach)="close(true)"
      (attach)="enter()"
      (overlayKeydown)="leave($event)"
    >
      <div #panel class="panel wl-menu-panel" role="dialog" [attr.aria-label]="legend()">
        <app-swatch-group
          [legend]="legend()"
          [glyph]="'status'"
          [options]="options()"
          [value]="colour()"
          (chosen)="choose($event)"
        />
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
    }
    /* The glyph's round target (frame 02), pulled back so the glyph stays in the row's line. */
    .trigger {
      --button-height: var(--control-sm);
      --button-pad: 0;
      --button-width: var(--control-sm);
      margin: calc(-1 * var(--space-6));
    }
    .trigger[aria-expanded='true'] {
      background: var(--hover-veil);
      box-shadow: var(--ring-hairline);
    }
    .panel {
      --menu-min-width: 0;
      --colour-panel-max: 240px;
      max-inline-size: min(var(--colour-panel-max), 100vw - 2 * var(--space-16));
      padding: var(--space-14) var(--space-16) var(--space-16);
    }
  `,
})
export class StatusColourButton {
  readonly status = input.required<Coloured>();
  /** Another command of the section is on its way: the button does nothing (deviation 12 of part 1). */
  readonly held = input(false);
  readonly chosen = output<StatusColour>();

  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly injector = inject(Injector);
  protected readonly positions = MENU_POSITIONS_START;
  protected readonly open = signal(false);

  /** A status's colour is always a palette token (checked in SQL and by the contract). */
  protected readonly colour = computed(() => this.status().color as StatusColour);
  protected readonly legend = computed(() => $localize`Colour of ${this.status().name}:name:`);
  protected readonly label = computed(() => {
    const look = STATUS_LOOK_NAMES[this.colour()] ?? this.status().color;
    return $localize`Colour of ${this.status().name}:name:: ${look}:look:`;
  });
  /** Only the colours whose glyph fits the category (decision 14); all of them without one. */
  protected readonly options = computed(() => {
    const category = this.status().category;
    return colourOptions(category ? STATUS_COLOURS_BY_CATEGORY[category] : undefined);
  });

  protected toggle(): void {
    if (this.held()) return;
    if (this.open()) this.close(true);
    else this.open.set(true);
  }

  /** Into the group, on the colour shown. */
  protected enter(): void {
    afterNextRender(
      () => this.panel()?.nativeElement.querySelector<HTMLInputElement>('input:checked')?.focus(),
      { injector: this.injector },
    );
  }

  protected leave(event: KeyboardEvent): void {
    if (event.key === 'Tab') this.close(true);
  }

  protected choose(colour: StatusColour): void {
    this.close(true);
    if (colour !== this.colour()) this.chosen.emit(colour);
  }

  /** `refocus` puts focus back on the button (a choice, Escape, Tab); a click outside leaves it where the person clicked. */
  close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (refocus) this.trigger().nativeElement.focus();
  }
}
