import { Component, booleanAttribute, computed, input, linkedSignal } from '@angular/core';
import { faceIndex, faceTone } from './face-index';

/** The sizes the mockups draw a face at; 16 is a person inside an activity sentence (issue-c frame 01), 40 the connect empty state's drawing. */
export type FaceSize = 16 | 18 | 20 | 22 | 24 | 28 | 30 | 32 | 34 | 40;
/** One of the four person drawings, or the rule face of an automation. */
export type FaceDrawing = 1 | 2 | 3 | 4 | 'rule';

@Component({
  selector: 'app-face',
  templateUrl: './face.html',
  host: {
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : person().name',
    '[attr.aria-hidden]': "decorative() ? 'true' : null",
  },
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
    /* Each drawing's corner, from the mockup. */
    [data-face='1'],
    [data-face='4'] {
      border-radius: 50%;
    }
    [data-face='2'] {
      border-radius: 30%;
    }
    [data-face='3'] {
      border-radius: 38%;
    }
    /* The tone, picked apart from the drawing (issue-c-rail frame 09): tone 3 has no face shade and takes the tile's, as the project tile does. */
    [data-tone='1'] {
      --face-base: var(--face-1);
      --face-ink: var(--face-1-ink);
      --face-shade: var(--face-1-shade);
    }
    [data-tone='2'] {
      --face-base: var(--face-2);
      --face-ink: var(--face-2-ink);
      --face-shade: var(--face-2-shade);
    }
    [data-tone='3'] {
      --face-base: var(--face-3);
      --face-ink: var(--face-3-ink);
      --face-shade: var(--tile-3-shade);
    }
    [data-tone='4'] {
      --face-base: var(--face-4);
      --face-ink: var(--face-4-ink);
      --face-shade: var(--face-4-shade);
    }
    [data-face='rule'] {
      --face-base: var(--face-rule);
      --face-ink: var(--face-rule-ink);
      border-radius: 26%;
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
  readonly size = input<FaceSize>(22);
  /** Overrides the drawing the id picks (the sign-in backdrop's invented faces, the rule face). A person's https photo still wins over drawings 1 to 4; the rule face never shows one. */
  readonly drawing = input<FaceDrawing | null>(null);
  /** No role and no name: the stack or the sentence around it names the person. */
  readonly decorative = input(false, { transform: booleanAttribute });
  protected readonly shown = computed(() => this.drawing() ?? faceIndex(this.person().id) + 1);
  /** A drawing that is told keeps its own tone (the sign-in backdrop, as drawn); a person's id picks the tone apart from the drawing. The rule face has none. */
  protected readonly tone = computed(() => {
    const drawing = this.drawing();
    if (drawing === 'rule') return null;
    return drawing ?? faceTone(this.person().id) + 1;
  });
  /** An https photo, until it fails to load; a new person brings their photo back. Anything else is not shown, and a rule has none. */
  protected readonly photo = linkedSignal(() => {
    const image = this.person().image;
    return this.drawing() !== 'rule' && image?.startsWith('https://') ? image : null;
  });
}
