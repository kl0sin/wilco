import { Component, booleanAttribute, computed, input } from '@angular/core';
import { faceIndex, faceTone } from './face-index';

export type TileMotif = 1 | 2 | 3 | 4;
export type TileTone = 1 | 2 | 3 | 4;

/** The tile a key gets, the same on every screen and every visit: one of the four motifs of the projects mockup and, independently, one of the four face tones, both from one hash of the key. */
export function tileLook(key: string): { motif: TileMotif; tone: TileTone } {
  return { motif: (faceIndex(key) + 1) as TileMotif, tone: (faceTone(key) + 1) as TileTone };
}

/** How the key is set in the 48 px tile: 2 or 3 characters at 24 px as drawn, 4 at 19 px, 5 to 10 at 13 px squeezed into 40 px (app-designed). */
export function keyType(key: string): { size: 24 | 19 | 13; length: 40 | null } {
  if (key.length <= 3) return { size: 24, length: null };
  if (key.length === 4) return { size: 19, length: null };
  return { size: 13, length: 40 };
}

/** The project's tile: its key on a motif and a tone picked by the key (projects mockup), greyed when `quiet`. Decorative: the row's link, or the label beside it, names the project. */
@Component({
  selector: 'app-project-tile',
  host: { 'aria-hidden': 'true', '[class.quiet]': 'quiet()' },
  template: `
    @let look = this.look();
    @let type = this.type();
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 48 48"
      [attr.data-motif]="look.motif"
      [attr.data-tone]="look.tone"
    >
      @switch (look.motif) {
        @case (1) {
          <path d="M0 13V0H48V11C38 11 28 8 22 2 18 8 9 12 0 13Z" class="shade"></path>
        }
        @case (2) {
          <path d="M16 0H48V14C36 12 22 8 16 0Z" class="shade"></path>
        }
        @case (3) {
          <circle cx="48" cy="0" r="17" class="shade"></circle>
          <circle cx="48" cy="0" r="10" class="base"></circle>
          <circle cx="48" cy="0" r="4" class="shade"></circle>
        }
        @case (4) {
          <path d="M24 0H0V16H24Z" class="shade"></path>
        }
      }
      @if (size() === 48 || (size() !== 16 && project().key.length < 5)) {
        <text
          x="24"
          y="39"
          text-anchor="middle"
          [attr.font-size]="type.size"
          [attr.textLength]="type.length"
          [attr.lengthAdjust]="type.length ? 'spacingAndGlyphs' : null"
        >
          {{ project().key }}
        </text>
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      display: block;
      border-radius: 30%;
      overflow: hidden;
      background: var(--tile-base);
    }
    [data-tone='1'] {
      --tile-base: var(--face-1);
      --tile-ink: var(--face-1-ink);
      --tile-shade: var(--face-1-shade);
    }
    [data-tone='2'] {
      --tile-base: var(--face-2);
      --tile-ink: var(--face-2-ink);
      --tile-shade: var(--face-2-shade);
    }
    [data-tone='3'] {
      --tile-base: var(--face-3);
      --tile-ink: var(--face-3-ink);
      --tile-shade: var(--tile-3-shade);
    }
    [data-tone='4'] {
      --tile-base: var(--face-4);
      --tile-ink: var(--face-4-ink);
      --tile-shade: var(--face-4-shade);
    }
    .shade {
      fill: var(--tile-shade);
    }
    .base {
      fill: var(--tile-base);
    }
    /* An archived project's tile, greyed (settings-issue-fields frame 13): decorative, the row's name carries the project. */
    :host(.quiet) svg {
      filter: grayscale(1);
      opacity: 0.6;
    }
    text {
      fill: var(--tile-ink);
      font-family: var(--font-display);
      font-weight: var(--fw-display);
    }
  `,
})
export class ProjectTile {
  readonly project = input.required<{ id: string; key: string }>();
  /** 48 px on the project list; 24 px on the sidebar's switcher and 28 px in a picker (the token form), where a key of five or more characters cannot be set legibly and is left out (at 24 too): the key is printed beside the tile there (connect mockup); 16 px in a row of the command menu, motif and tone only, since letters would be about 8 px and the row prints the name and key beside it (design 2026-11-24). */
  readonly size = input<16 | 24 | 28 | 48>(48);
  /** Greyed: the project is archived, read-only (its row still leads to it). */
  readonly quiet = input(false, { transform: booleanAttribute });
  protected readonly look = computed(() => tileLook(this.project().key));
  protected readonly type = computed(() => keyType(this.project().key));
}
