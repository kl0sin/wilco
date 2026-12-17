import { Component, computed, input } from '@angular/core';

/** The portal's own few glyphs, drawn as the app's icons are (a line of 1.5, round ends), kept here so the eager icon set (`ui/atoms/icon.ts`, in the initial bundle) does not grow for pages only customers open: a phone and a chat bubble for a product's contact line, a clip for Attach files, a sheet for a file. */
const GLYPHS = {
  phone: {
    grid: 14,
    paths: [
      'M3 2h2.4l1.1 2.8-1.4 1a7 7 0 0 0 3.1 3.1l1-1.4L12 8.6V11a1 1 0 0 1-1 1A9.4 9.4 0 0 1 2 3a1 1 0 0 1 1-1Z',
    ],
  },
  chat: {
    grid: 14,
    paths: [
      'M2 3.2C2 2.5 2.5 2 3.2 2h7.6c.7 0 1.2.5 1.2 1.2v5.1c0 .7-.5 1.2-1.2 1.2H6L3.4 12V9.5h-.2C2.5 9.5 2 9 2 8.3Z',
    ],
  },
  clip: {
    grid: 16,
    paths: ['M10.5 5 6 9.5a1.4 1.4 0 0 0 2 2l5-5a2.8 2.8 0 0 0-4-4l-5 5a4.2 4.2 0 0 0 6 6l4-4'],
  },
  file: { grid: 16, paths: ['M4 1.8h5l3 3v9.4H4Z', 'M9 1.8v3h3'] },
} as const;
export type PortalGlyphName = keyof typeof GLYPHS;

@Component({
  selector: 'app-portal-glyph',
  host: { 'aria-hidden': 'true' },
  template: `<svg
    [attr.width]="size()"
    [attr.height]="size()"
    [attr.viewBox]="'0 0 ' + drawing().grid + ' ' + drawing().grid"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    @for (d of drawing().paths; track $index) {
      <path [attr.d]="d"></path>
    }
  </svg>`,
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
export class PortalGlyph {
  readonly name = input.required<PortalGlyphName>();
  readonly size = input<14 | 16>(14);
  protected readonly drawing = computed(() => GLYPHS[this.name()]);
}
