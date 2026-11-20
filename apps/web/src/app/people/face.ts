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
