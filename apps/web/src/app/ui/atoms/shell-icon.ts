import { Component, computed, input } from '@angular/core';

/** The icons the eager shell draws (the sidebar and its slim top line): the rest are in `icon.ts`, which only lazy code imports. */
export type ShellIconName =
  | 'menu'
  | 'for-you'
  | 'search'
  | 'collapse'
  | 'expand'
  | 'close'
  | 'help'
  | 'idea'
  | 'projects'
  | 'person'
  | 'organisation'
  | 'beacon';

export type IconSize = 10 | 12 | 14 | 16 | 20 | 36;

/** The icons drawn on a 10 px grid, and the shell's on 16 px (d-beacon-signal defs); the rest are on 14 px. */
const SMALL_GRID = ['chevron-down', 'chevron-right', 'chevron-up', 'close'];
const SHELL_GRID = [
  'issues',
  'board',
  'members',
  'settings',
  'projects',
  'person',
  'organisation',
  'beacon',
  'updown',
  'sun',
  'moon',
  'auto',
  'sign-out',
  'menu',
  'collapse',
  'help',
  'book',
  'expand',
  'tray',
  'inbox',
  'idea',
  'for-you',
  'branch',
];

export function viewBoxOf(name: string): string {
  if (SMALL_GRID.includes(name)) return '0 0 10 10';
  return SHELL_GRID.includes(name) ? '0 0 16 16' : '0 0 14 14';
}

/** One element of a drawing: a path (`d`, and a stroke width where it differs), a circle (`cx`, `cy`, `r`) or a rect (`x`, `y`, `width`, `height`, `rx`). */
export type Shape = readonly [tag: 'path' | 'circle' | 'rect', ...values: (string | number)[]];
export const p = (d: string, strokeWidth?: number): Shape => [
  'path',
  d,
  ...(strokeWidth ? [strokeWidth] : []),
];
export const c = (cx: number, cy: number, r: number): Shape => ['circle', cx, cy, r];
export const r = (x: number, y: number, width: number, height: number, rx: number): Shape => [
  'rect',
  x,
  y,
  width,
  height,
  rx,
];

export const SHELL_DRAWINGS: Record<ShellIconName, readonly Shape[]> = {
  close: [p('M2.5 2.5l5 5M7.5 2.5l-5 5')],
  projects: [r(2, 2, 5, 5, 1.5), r(9, 2, 5, 5, 1.5), r(2, 9, 5, 5, 1.5), r(9, 9, 5, 5, 1.5)],
  person: [c(8, 5.8, 2.6), p('M3 14c.8-2.8 2.7-4.2 5-4.2s4.2 1.4 5 4.2')],
  organisation: [
    p(
      'M2.5 13.5V4.2L7 2.5v11M7 5.5h5.2c.7 0 1.3.6 1.3 1.3v6.7M1.5 13.5h13M4.6 5.6v.1M4.6 8.2v.1M4.6 10.8v.1M9.6 8.2h1.4M9.6 10.8h1.4',
    ),
  ],
  // The Ideas board's glyph, the type icon's idea: a light bulb, its own mark beside Connect's beacon (polish 2, point 4).
  idea: [p('M6 11.5c0-1.7-2.5-2.6-2.5-5.5a4.5 4.5 0 0 1 9 0c0 2.9-2.5 3.8-2.5 5.5ZM6.5 14h3')],
  // For you's own glyph, a person with an arrow in (For you design call 33): the beacon already means the brand, Connect and a change.
  'for-you': [
    c(6, 5.2, 2.3),
    p('M1.9 13.4c.5-2.4 2-3.7 4.1-3.7 1 0 1.9.3 2.6.9M14.3 11h-4.1M11.9 9.3 10.2 11l1.7 1.7'),
  ],
  // The centre, then the inner and the outer pair of waves, each its own path, so the sidebar's Connect button can send them one after the other (shell.css `.wl-connect`).
  beacon: [
    p('M8 8h.01', 2.8),
    p('M5.6 5.6a3.4 3.4 0 0 0 0 4.8M10.4 5.6a3.4 3.4 0 0 1 0 4.8'),
    p('M3.6 3.6a6.2 6.2 0 0 0 0 8.8M12.4 3.6a6.2 6.2 0 0 1 0 8.8'),
  ],
  menu: [p('M2.5 4.5h11M2.5 8h11M2.5 11.5h11')],
  collapse: [r(2, 2.5, 12, 11, 2.2), p('M6 2.5v11M10.5 6.5 9 8l1.5 1.5')],
  expand: [r(2, 2.5, 12, 11, 2.2), p('M6 2.5v11M9 6.5 10.5 8 9 9.5')],
  search: [c(6.2, 6.2, 3.9), p('m9.1 9.1 2.9 2.9')],
  // Help (help prototype): a question in a ring, and a page of the guide as an open book.
  help: [
    c(8, 8, 6.2),
    p('M6.1 6.3a1.95 1.95 0 1 1 2.7 1.8c-.5.2-.8.6-.8 1.1v.5'),
    p('M8 11.6h.01', 2),
  ],
};

/** The template and styles `Icon` shares: one loop draws any drawing. */
export const ICON_TEMPLATE = `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      [attr.viewBox]="viewBox()"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @for (s of drawing(); track s) {
        @switch (s[0]) {
          @case ('circle') {
            <circle [attr.cx]="s[1]" [attr.cy]="s[2]" [attr.r]="s[3]"></circle>
          }
          @case ('rect') {
            <rect
              [attr.x]="s[1]"
              [attr.y]="s[2]"
              [attr.width]="s[3]"
              [attr.height]="s[4]"
              [attr.rx]="s[5]"
            ></rect>
          }
          @default {
            <path [attr.d]="s[1]" [attr.stroke-width]="s[2]"></path>
          }
        }
      }
    </svg>
  `;
export const ICON_STYLES = `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      display: block;
    }
  `;

/** `Icon` with the shell's drawings only, for the eager sidebar: the whole table would cost the initial bundle some 4 kB (measured 2026-12-04). Always hidden from screen readers: the control around an icon carries the name. */
@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: ICON_TEMPLATE,
  styles: ICON_STYLES,
})
export class ShellIcon {
  readonly name = input.required<ShellIconName>();
  readonly size = input<IconSize>(14);
  protected readonly drawing = computed(() => SHELL_DRAWINGS[this.name()]);
  protected readonly viewBox = computed(() => viewBoxOf(this.name()));
}
