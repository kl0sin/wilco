import { Component, computed, input, linkedSignal } from '@angular/core';
import { faceIndex } from './face-index';

@Component({
  selector: 'app-face',
  templateUrl: './face.html',
  host: { role: 'img', '[attr.aria-label]': 'person().name' },
  styles: `
    :host {
      display: inline-block;
      line-height: 0;
    }
    svg,
    img {
      display: block;
      flex-shrink: 0;
      overflow: hidden;
    }
    img {
      border-radius: 50%;
      object-fit: cover;
    }
    /* Each drawing's colours and corner, from the mockup. */
    [data-face='1'] {
      --face-base: var(--face-1);
      --face-ink: var(--face-1-ink);
      --face-shade: var(--face-1-shade);
      border-radius: 50%;
    }
    [data-face='2'] {
      --face-base: var(--face-2);
      --face-ink: var(--face-2-ink);
      --face-shade: var(--face-2-shade);
      border-radius: 30%;
    }
    [data-face='3'] {
      --face-base: var(--face-3);
      --face-ink: var(--face-3-ink);
      border-radius: 38%;
    }
    [data-face='4'] {
      --face-base: var(--face-4);
      --face-ink: var(--face-4-ink);
      --face-shade: var(--face-4-shade);
      border-radius: 50%;
    }
    svg {
      background: var(--face-base);
    }
    .base {
      fill: var(--face-base);
    }
    .base-line {
      stroke: var(--face-base);
    }
    .ink {
      fill: var(--face-ink);
    }
    .ink-line {
      stroke: var(--face-ink);
    }
    .shade {
      fill: var(--face-shade);
    }
  `,
})
export class Face {
  readonly person = input.required<{ id: string; name: string; image: string | null }>();
  readonly size = input(22);
  protected readonly drawing = computed(() => faceIndex(this.person().id) + 1);
  /** An https photo, until it fails to load; a new person brings their photo back. Anything else is not shown. */
  protected readonly photo = linkedSignal(() => {
    const image = this.person().image;
    return image?.startsWith('https://') ? image : null;
  });
}
