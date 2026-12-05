import { Component, booleanAttribute, input } from '@angular/core';
import { BeaconBackdrop } from '../atoms/beacon-backdrop';
import { Mark } from '../atoms/mark';
import { Enter } from '../atoms/enter-leave';

/** How much of the sign-in's backdrop stands behind the block (empty-states prototype, take A): `first` the rings, the people orbiting and the pulses (nothing was made yet: something is about to start here, the one place the backdrop moves in orange); `calm` the rings and the people (all clear, or a Viewer's first look: nothing goes out); `quiet` one still ring (a filter with no match); `none` nothing (a section, a card). */
export type EmptyScene = 'first' | 'calm' | 'quiet' | 'none';

/**
 * Nothing here yet, or nothing left (empty-states prototype, take A, "the stage", approved 2026-12-04): a block with no frame, centred, of a drawing (the mark, unless the page projects its own with the `art` attribute), an h2 under the page's h1, a lead, the primary way (the default slot) and the quieter ways under it (`ways`: "or press C anywhere", a prompt to copy, one link). Without a heading the lead is the one sentence (a filtered list with no match). Enters with `wl-enter` when it replaces a loading state.
 *
 * `fill`: the block stands on a stage, the whole room under the page header (and its filter line) to the sheet's sides and bottom, centred both ways; the page's boxes from the sheet down grow to give it the height (`styles/base.css`). `scene` draws the backdrop behind it; `faces` false leaves the people out. The page's header keeps its action as the one orange control; a way in the block is ink or a link.
 */
@Component({
  selector: 'app-empty-state',
  imports: [Enter, BeaconBackdrop, Mark],
  host: { '[attr.data-fill]': 'fill() ? "" : null' },
  template: `
    @let shown = scene();
    @if (shown !== 'none') {
      <app-beacon-backdrop
        centred
        [quiet]="shown !== 'first'"
        [lone]="shown === 'quiet'"
        [faces]="faces()"
      />
    }
    <div class="block" [appEnter]="'wl-enter'">
      <div class="art">
        <ng-content select="[art]"><app-mark [size]="40" /></ng-content>
      </div>
      @if (heading(); as heading) {
        <h2>{{ heading }}</h2>
        <p class="wl-lead">{{ lead() }}</p>
      } @else {
        <p class="alone">{{ lead() }}</p>
      }
      <div class="action"><ng-content /></div>
      <div class="ways"><ng-content select="[ways]" /></div>
    </div>
  `,
  styles: `
    :host {
      --empty-width: 460px;
      --empty-stage-min: 440px;
      display: block;
      position: relative;
    }
    :host([data-fill]) {
      flex: 1 0 auto;
      display: grid;
      place-items: center;
      min-block-size: var(--empty-stage-min);
      box-sizing: border-box;
      margin: 0 calc(var(--sheet-pad) * -1) calc(var(--page-pad-bottom) * -1);
      padding: var(--space-40) var(--sheet-pad);
      overflow: clip;
      border-end-start-radius: var(--radius-sheet);
      border-end-end-radius: var(--radius-sheet);
    }
    .block {
      position: relative;
      z-index: var(--z-content);
      display: flex;
      flex-direction: column;
      align-items: center;
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: var(--empty-width);
      margin-inline: auto;
      padding-block: var(--space-40);
      text-align: center;
    }
    :host([data-fill]) .block {
      padding-block: 0;
    }
    .art {
      display: flex;
      justify-content: center;
      margin-block-end: var(--space-20);
    }
    h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-section);
      line-height: var(--lh-display-section);
      font-weight: var(--fw-display);
      text-wrap: balance;
      overflow-wrap: anywhere;
    }
    /* Balanced, as the empty mockups set it: no word alone on the last line. */
    .wl-lead {
      max-inline-size: var(--measure);
      text-wrap: balance;
    }
    /* Without a heading the lead is the one sentence (filters mockup frame 05: "Nothing matches these filters."). */
    .alone {
      margin: 0;
      max-inline-size: var(--measure);
      font-size: var(--fs-lead);
      line-height: var(--lh-lead);
      text-wrap: balance;
    }
    /* The primary way and what stands beside it ("or press C anywhere"), one line that wraps centred. */
    .action {
      align-self: stretch;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--space-12) var(--space-16);
      margin-block-start: var(--space-24);
    }
    .alone + .action {
      margin-block-start: var(--space-20);
    }
    .ways {
      inline-size: 100%;
      margin-block-start: var(--space-28);
    }
    .action:empty,
    .ways:empty {
      display: none;
    }
    @media (width < 640px) {
      :host([data-fill]) {
        min-block-size: 0;
        margin-inline: calc(var(--gutter-narrow) * -1);
        padding-inline: var(--gutter-narrow);
      }
    }
  `,
})
export class EmptyState {
  /** Without one the lead stands alone as the sentence, in the text colour (a filtered list with no match). */
  readonly heading = input<string>();
  readonly lead = input.required<string>();
  /** On a stage: the room under the page header, to the sheet's sides and bottom. */
  readonly fill = input(false, { transform: booleanAttribute });
  readonly scene = input<EmptyScene>('none');
  /** The people orbiting in a `first` or `calm` scene; false leaves only the rings. */
  readonly faces = input(true, { transform: booleanAttribute });
}
