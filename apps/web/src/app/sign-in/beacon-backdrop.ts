import { Component } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face, type FaceDrawing, type FaceSize } from '../ui/atoms/face';

interface Orbit {
  /** The orbit's look in the styles: radius, period and start angle (signin mockup). */
  orbit: 'anna' | 'piotr' | 'jan' | 'tom' | 'rule';
  drawing: FaceDrawing;
  size: FaceSize;
}

/** Invented people only: the drawings are what shows, never a name. */
const NOBODY: PersonRef = { id: 'backdrop', name: '', image: null };

/** The sign-in backdrop (signin mockup): a signal pulsing out from behind the card over four still rings, and the drawn faces of the mockup orbiting on them, upright. Decoration only: hidden from screen readers, never in the way of a pointer, contained, and still under reduced motion (the pulses at a quiet pose, the faces at their start angles). It reaches up behind the top bar as drawn, and is centred on the stage under it; the faces fade out before they reach the bar. */
@Component({
  selector: 'app-beacon-backdrop',
  imports: [Face],
  host: { 'aria-hidden': 'true' },
  template: `
    <svg class="rings" viewBox="0 0 1400 1400">
      @for (radius of rings; track radius) {
        <circle class="ring" cx="700" cy="700" [attr.r]="radius" fill="none"></circle>
      }
      @for (pulse of pulses; track pulse) {
        <circle class="pulse" cx="700" cy="700" r="700" fill="none" [style.--i]="pulse"></circle>
      }
    </svg>
    <div class="orbits">
      @for (face of faces; track face.orbit) {
        <div class="orbit" [attr.data-orbit]="face.orbit">
          <div class="place">
            <div class="upright">
              <app-face [person]="nobody" [drawing]="face.drawing" [size]="face.size" decorative />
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
      --orbit-face-offset: -17px;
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
        transform: scale(0.18);
        opacity: 0;
      }
      8% {
        opacity: 0.34;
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
    @media (prefers-reduced-motion: reduce) {
      .pulse,
      .orbit,
      .upright {
        animation: none;
      }
      .pulse {
        opacity: 0.07;
        transform: scale(0.6);
      }
    }
  `,
})
export class BeaconBackdrop {
  protected readonly nobody = NOBODY;
  protected readonly rings = [300, 420, 540, 660];
  protected readonly pulses = [0, 1, 2, 3, 4, 5];
  protected readonly faces: readonly Orbit[] = [
    { orbit: 'anna', drawing: 1, size: 34 },
    { orbit: 'piotr', drawing: 2, size: 30 },
    { orbit: 'jan', drawing: 3, size: 28 },
    { orbit: 'tom', drawing: 4, size: 32 },
    { orbit: 'rule', drawing: 'rule', size: 30 },
  ];
}
