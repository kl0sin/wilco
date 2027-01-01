import { Dialog } from '@angular/cdk/dialog';
import { Component, booleanAttribute, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, merge } from 'rxjs';
import type { PersonRef } from '@wilco/contracts';
import { Face, type FaceDrawing, type FaceSize } from './face';
import { Icon, type IconName } from './icon';

interface Orbit {
  /** The orbit's look in the styles: radius, period and start angle (signin mockup). */
  orbit: 'anna' | 'piotr' | 'jan' | 'tom' | 'rule';
  drawing: FaceDrawing;
  size: FaceSize;
}

/** Invented people only: the drawings are what shows, never a name. */
const NOBODY: PersonRef = { id: 'backdrop', name: '', image: null };

/** The sign-in backdrop (signin mockup): a signal pulsing out from behind the card over four still rings, and the drawn faces of the mockup orbiting on them, upright. Decoration only: hidden from screen readers, never in the way of a pointer, contained, resting while a dialog is open, and still under reduced motion (the pulses at a quiet pose, the faces at their start angles). It reaches up behind the top bar as drawn, and is centred on the stage under it; the faces fade out before they reach the bar. The Connected page (connect-done prototype, take A) reuses it: `arrival` sends one ring out from behind the card, once, and the assistant's ink tile (its icon) joins the people on Piotr's and Jan's orbit, between them and at their pace; `ring` sends that ring alone (a sign-in link on its way); `quiet` leaves the pulses out (Not connected: the signal did not go out). Every one-shot declares only its start, so reduced motion and a finished run are the same picture.
 *
 * `centred`: the empty state's stage (empty-states prototype, take A, approved 2026-12-04). The drawing sits in the middle of its host, a tenth larger, and the pulses start outside the words (at 0.42, past the block's corners) a little quieter, so no line crosses a sentence; under 640 px it shrinks to 60 % and the faces leave (they would cross the words). `faces` false leaves the people out; `lone` draws one still ring only (a filter with no match). */
@Component({
  selector: 'app-beacon-backdrop',
  imports: [Face, Icon],
  host: { 'aria-hidden': 'true', '[class.centred]': 'centred()', '[class.resting]': 'resting()' },
  template: `
    <svg class="rings" viewBox="0 0 1400 1400">
      @for (radius of lone() ? one : rings; track radius) {
        <circle class="ring" cx="700" cy="700" [attr.r]="radius" fill="none"></circle>
      }
      @if (!quiet()) {
        @for (pulse of pulses; track pulse) {
          <circle
            class="pulse"
            [class.p0]="pulse === 0"
            cx="700"
            cy="700"
            r="700"
            fill="none"
            [style.--i]="pulse"
          ></circle>
        }
      }
      @if (arrival() || ring()) {
        <circle class="arrive" cx="700" cy="700" r="700" fill="none"></circle>
      }
    </svg>
    <div class="orbits">
      @for (face of faces() && !lone() ? people : []; track face.orbit) {
        <div class="orbit" [attr.data-orbit]="face.orbit">
          <div class="place">
            <div class="upright">
              <app-face [person]="nobody" [drawing]="face.drawing" [size]="face.size" decorative />
            </div>
          </div>
        </div>
      }
      @if (arrival(); as icon) {
        <div class="orbit" [attr.data-orbit]="'bot'">
          <div class="place">
            <div class="upright">
              <span class="bot"><app-icon [name]="icon" [size]="16" /></span>
            </div>
          </div>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      --rings-size: 1400px;
      --ring-width: 1.5px;
      --arrive-width: 2px;
      --orbit-face-offset: -17px;
      --bot-size: 32px;
      --scene-scale: 1;
      --pulse-from: 0.18;
      --pulse-peak: 0.34;
      position: absolute;
      inset: calc(var(--bar-height) * -1) 0 0;
      z-index: var(--z-backdrop);
      overflow: clip;
      contain: strict;
      pointer-events: none;
    }
    /* The centre of the mockup's stage: between the bar above and the page's foot below (one small line and its 24 px). */
    .rings,
    .orbit {
      position: absolute;
      left: 50%;
      top: calc(50% + (var(--bar-height) - var(--space-24) - var(--lh-small)) / 2);
    }
    /* The empty state's stage: the middle of the host, the drawing a tenth larger (rings at 330 to 726 px), scaled from the centre with the faces on it. */
    :host(.centred) {
      --scene-scale: 1.1;
      --pulse-from: 0.42;
      --pulse-peak: 0.24;
      inset: 0;
    }
    :host(.centred) .rings,
    :host(.centred) .orbit {
      top: 50%;
    }
    :host(.centred) .rings {
      transform: translate(-50%, -50%) scale(var(--scene-scale));
    }
    :host(.centred) .orbits {
      mask-image: none;
      transform: scale(var(--scene-scale));
    }
    @media (width < 640px) {
      :host(.centred) {
        --scene-scale: 0.6;
      }
      :host(.centred) .orbits {
        display: none;
      }
    }
    /* The faces fade out as they reach the top bar, so none ever sits against the wordmark or the bar's controls (the mockup is clear only at 1440; at 1280 the rule face's start angle lands on the wordmark). The rings pass behind the bar as drawn. */
    .orbits {
      --orbit-fade: var(--space-48);
      position: absolute;
      inset: 0;
      mask-image: linear-gradient(
        to bottom,
        transparent var(--bar-height),
        var(--text) calc(var(--bar-height) + var(--orbit-fade))
      );
    }
    .rings {
      inline-size: var(--rings-size);
      block-size: var(--rings-size);
      transform: translate(-50%, -50%);
    }
    .ring {
      stroke: var(--accent);
      stroke-opacity: 0.05;
    }
    .pulse {
      stroke: var(--accent);
      stroke-width: var(--ring-width);
      vector-effect: non-scaling-stroke;
      transform-box: fill-box;
      transform-origin: center;
      opacity: 0;
      animation: wl-pulse var(--dur-pulse) linear infinite;
      animation-delay: calc(var(--i) * var(--dur-pulse) / -6);
    }
    @keyframes wl-pulse {
      0% {
        transform: scale(var(--pulse-from));
        opacity: 0;
      }
      8% {
        opacity: var(--pulse-peak);
      }
      70% {
        opacity: 0.07;
      }
      100% {
        transform: scale(1);
        opacity: 0;
      }
    }
    /* Each orbit turns the face around the centre; the face turns back as fast, so it stays upright. */
    .orbit {
      transform: rotate(var(--a));
      animation: wl-orbit var(--d) linear infinite;
    }
    .place {
      position: absolute;
      left: var(--r);
    }
    .upright {
      position: absolute;
      left: var(--orbit-face-offset);
      top: var(--orbit-face-offset);
      display: flex;
      opacity: 0.9;
      transform: rotate(calc(var(--a) * -1));
      animation: wl-counter-orbit var(--d) linear infinite;
    }
    [data-orbit='anna'] {
      --r: 300px;
      --d: 70s;
      --a: 20deg;
    }
    [data-orbit='piotr'] {
      --r: 420px;
      --d: 95s;
      --a: 140deg;
    }
    [data-orbit='jan'] {
      --r: 420px;
      --d: 95s;
      --a: 300deg;
    }
    [data-orbit='tom'] {
      --r: 540px;
      --d: 120s;
      --a: 60deg;
    }
    [data-orbit='rule'] {
      --r: 660px;
      --d: 150s;
      --a: 220deg;
    }
    /* The assistant joins the people on Piotr's and Jan's orbit, between them, at their pace, so the three keep their spacing. */
    [data-orbit='bot'] {
      --r: 420px;
      --d: 95s;
      --a: 210deg;
    }
    @keyframes wl-orbit {
      to {
        transform: rotate(calc(var(--a) + 1turn));
      }
    }
    @keyframes wl-counter-orbit {
      to {
        transform: rotate(calc(var(--a) * -1 - 1turn));
      }
    }
    /* The assistant: assistant-art.ts's ink tile at an orbiting face's size, settling in once the check has landed. */
    .bot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--bot-size);
      block-size: var(--bot-size);
      border-radius: var(--radius-lg);
      background: var(--ink);
      box-shadow: var(--ring-ink);
      color: var(--on-ink);
      animation: wl-join calc(var(--dur-slow) * 2) var(--curve-out) calc(var(--dur-slow) * 3) both;
    }
    @keyframes wl-join {
      from {
        opacity: 0;
        transform: scale(0.4);
      }
    }
    /* One arrival ring, once, a little stronger than the pulses: the signal going out as the check lands. Its end state is gone. */
    .arrive {
      stroke: var(--accent);
      stroke-width: var(--arrive-width);
      vector-effect: non-scaling-stroke;
      transform-box: fill-box;
      transform-origin: center;
      opacity: 0;
      animation: wl-arrive calc(var(--dur-slow) * 9) var(--curve-out) calc(var(--dur-slow) * 1.4)
        both;
    }
    @keyframes wl-arrive {
      from {
        transform: scale(0.16);
        opacity: 0.5;
      }
      to {
        transform: scale(1);
        opacity: 0;
      }
    }
    /* A dialog over the page: the loops rest where they are, and go on when it closes. */
    :host(.resting) * {
      animation-play-state: paused;
    }
    @media (prefers-reduced-motion: reduce) {
      .pulse,
      .orbit,
      .upright,
      .bot,
      .arrive {
        animation: none;
      }
      .pulse {
        opacity: 0.07;
        transform: scale(0.6);
      }
      /* The stage: one pulse at a quiet pose between the second and third rings, not six stacked on a ring (empty-states take A). */
      :host(.centred) .pulse {
        opacity: 0;
      }
      :host(.centred) .pulse.p0 {
        opacity: 0.08;
        transform: scale(0.693);
      }
    }
  `,
})
export class BeaconBackdrop {
  /** No pulses: nothing went out (Not connected). */
  readonly quiet = input(false, { transform: booleanAttribute });
  /** The icon of an assistant that just arrived: one ring goes out and its tile joins the orbit. */
  readonly arrival = input<IconName | null>(null);
  /** That one ring alone, once: a sign-in link is on its way (email-sign-in prototype, "sent"). */
  readonly ring = input(false, { transform: booleanAttribute });
  /** In the middle of its host, a tenth larger, the pulses from outside the words: the empty state's stage. */
  readonly centred = input(false, { transform: booleanAttribute });
  /** The people orbiting; false leaves only the rings. */
  readonly faces = input(true, { transform: booleanAttribute });
  /** One still ring and nobody on it: a filter with no match. */
  readonly lone = input(false, { transform: booleanAttribute });
  private readonly dialog = inject(Dialog);
  /** A dialog is open over the page. */
  protected readonly resting = toSignal(
    merge(this.dialog.afterOpened, this.dialog.afterAllClosed).pipe(
      map(() => this.dialog.openDialogs.length > 0),
    ),
    { initialValue: this.dialog.openDialogs.length > 0 },
  );
  protected readonly nobody = NOBODY;
  protected readonly rings = [300, 420, 540, 660];
  protected readonly one = [300];
  protected readonly pulses = [0, 1, 2, 3, 4, 5];
  protected readonly people: readonly Orbit[] = [
    { orbit: 'anna', drawing: 1, size: 34 },
    { orbit: 'piotr', drawing: 2, size: 30 },
    { orbit: 'jan', drawing: 3, size: 28 },
    { orbit: 'tom', drawing: 4, size: 32 },
    { orbit: 'rule', drawing: 'rule', size: 30 },
  ];
}
