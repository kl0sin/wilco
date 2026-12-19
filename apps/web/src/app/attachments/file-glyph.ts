import { Component, computed, input } from '@angular/core';
import type { AttachmentLook } from '@wilco/contracts';

/** The kind's word as the look says it in every label (attachments design, "The description card"). */
export const lookWord = (look: AttachmentLook): string =>
  ({
    image: $localize`image`,
    pdf: $localize`PDF`,
    video: $localize`video`,
    file: $localize`file`,
  })[look];

/** The files' own line glyphs (the attachments prototype's symbols, 16 px grid): the four looks, the clip, Download, Delete and the play mark. Kept here, in the issue page's chunk, rather than in the app's icon atom, whose drawings all load with the first page. */
export type FileGlyphName =
  'image' | 'pdf' | 'video' | 'file' | 'clip' | 'download' | 'trash' | 'play';

const PAGE = 'M4 2.5h5.2l3.3 3.3v7.2a.9.9 0 0 1-.9.9H4a.9.9 0 0 1-.9-.9V3.4a.9.9 0 0 1 .9-.9Z';
const DRAWINGS: Record<FileGlyphName, readonly string[]> = {
  image: [
    'M4.5 3h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'M7.2 6.6a1.2 1.2 0 1 1-2.4 0 1.2 1.2 0 0 1 2.4 0Z',
    'm2.8 11.6 3.4-3.2 2.4 2.2 1.8-1.6 2.9 2.6',
  ],
  pdf: [PAGE, 'M9 2.6v3.4h3.4M5.6 9h4.8M5.6 11.3h3.2'],
  video: [
    'M4.5 3h7a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
    'm6.6 5.9 3.6 2.1-3.6 2.1Z',
  ],
  file: [PAGE, 'M9 2.6v3.4h3.4'],
  clip: [
    'M13 7.6 8.1 12.5a3.2 3.2 0 0 1-4.6-4.6l5.2-5.2a2.1 2.1 0 0 1 3 3L6.6 10.8a1 1 0 0 1-1.5-1.5l4.6-4.6',
  ],
  download: ['M8 2.5v7.5M4.8 7 8 10.2 11.2 7M3 13.5h10'],
  trash: [
    'M2.8 4.5h10.4M6.2 4.5V3a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.5M4.2 4.5l.6 8.3a1 1 0 0 0 1 .9h4.4a1 1 0 0 0 1-.9l.6-8.3',
  ],
  play: [],
};

@Component({
  selector: 'app-file-glyph',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @if (name() === 'play') {
        <path d="M5.5 3.6v8.8L12.6 8Z" fill="currentColor" stroke="none"></path>
      }
      @for (d of drawing(); track $index) {
        <path [attr.d]="d"></path>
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
    }
  `,
})
export class FileGlyph {
  readonly name = input.required<FileGlyphName>();
  readonly size = input(16);
  protected readonly drawing = computed(() => DRAWINGS[this.name()]);
}
