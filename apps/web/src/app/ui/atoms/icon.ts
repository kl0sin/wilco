import { Component, computed, input } from '@angular/core';

export type IconName =
  | 'release'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'plus'
  | 'search'
  | 'check'
  | 'copy'
  | 'terminal'
  | 'eye'
  | 'eye-off'
  | 'pen'
  | 'clock'
  | 'close'
  | 'more'
  | 'link'
  | 'chevron-up'
  | 'lock'
  | 'people'
  | 'warning'
  | 'arrow-up'
  | 'arrow-down'
  | 'arrow-right'
  | 'grip'
  | 'sliders'
  | 'archive'
  | 'fields'
  | 'to-top'
  | 'to-bottom'
  | 'sprint'
  | 'backlog'
  | 'issues'
  | 'board'
  | 'members'
  | 'settings'
  | 'projects'
  | 'person'
  | 'organisation'
  | 'beacon'
  | 'updown'
  | 'sun'
  | 'moon'
  | 'auto'
  | 'sign-out'
  | 'menu'
  | 'collapse'
  | 'expand'
  | 'tray'
  | 'idea'
  | 'for-you'
  | 'branch'
  | 'desktop'
  | 'globe'
  | 'code'
  | 'plug'
  | 'download'
  | 'external'
  | 'key'
  | 'help'
  | 'book';

/** The icons drawn on a 10 px grid, and the shell's on 16 px (d-beacon-signal defs); the rest are on 14 px. */
const SMALL_GRID: readonly IconName[] = ['chevron-down', 'chevron-right', 'chevron-up', 'close'];
const SHELL_GRID: readonly IconName[] = [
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
  'idea',
  'for-you',
  'branch',
];

/** One element of a drawing: a path (`d`, and a stroke width where it differs), a circle (`cx`, `cy`, `r`) or a rect (`x`, `y`, `width`, `height`, `rx`). */
type Shape = readonly [tag: 'path' | 'circle' | 'rect', ...values: (string | number)[]];
const p = (d: string, strokeWidth?: number): Shape => [
  'path',
  d,
  ...(strokeWidth ? [strokeWidth] : []),
];
const c = (cx: number, cy: number, r: number): Shape => ['circle', cx, cy, r];
const r = (x: number, y: number, width: number, height: number, rx: number): Shape => [
  'rect',
  x,
  y,
  width,
  height,
  rx,
];

/** The drawings as data, one loop draws them all: a case per icon in the template cost the initial bundle some 4 kB more (measured 2026-11-28). */
const DRAWINGS: Record<IconName, readonly Shape[]> = {
  'chevron-down': [p('M2 3.5 5 6.5 8 3.5')],
  'chevron-up': [p('M2 6.5 5 3.5 8 6.5')],
  close: [p('M2.5 2.5l5 5M7.5 2.5l-5 5')],
  more: [p('M3 7h.01M7 7h.01M11 7h.01', 3)],
  link: [
    p('M6 8a2.4 2.4 0 0 0 3.4 0l2-2a2.4 2.4 0 0 0-3.4-3.4l-.7.7'),
    p('M8 6a2.4 2.4 0 0 0-3.4 0l-2 2a2.4 2.4 0 0 0 3.4 3.4l.7-.7'),
  ],
  'chevron-left': [p('M8.5 3 4.5 7l4 4')],
  'chevron-right': [p('M3.5 2 6.5 5 3.5 8')],
  check: [p('M3.5 7.3 5.9 9.6 10.5 4.6')],
  copy: [
    r(4.5, 4.5, 7, 7, 1.5),
    p('M9.5 4.5V3.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1'),
  ],
  terminal: [r(1.5, 2.5, 11, 9, 2), p('M4 5.6 5.8 7 4 8.4M7.2 8.6h2.6')],
  eye: [p('M1.5 7S3.5 3.2 7 3.2 12.5 7 12.5 7 10.5 10.8 7 10.8 1.5 7 1.5 7Z'), c(7, 7, 1.7)],
  'eye-off': [
    p(
      'M2 2l10 10M5.3 3.6A6 6 0 0 1 7 3.2C10.5 3.2 12.5 7 12.5 7a10 10 0 0 1-1.6 2.1M8.9 10.5A5.5 5.5 0 0 1 7 10.8C3.5 10.8 1.5 7 1.5 7a10 10 0 0 1 2-2.5',
    ),
  ],
  pen: [p('M9.2 2.6 11.4 4.8 5 11.2H2.8V9Z')],
  clock: [c(7, 7, 5.2), p('M7 4.2V7l1.9 1.3')],
  plus: [p('M7 2.5v9M2.5 7h9')],
  lock: [r(2.5, 6.2, 9, 6, 1.6), p('M4.6 6.2V4.6a2.4 2.4 0 0 1 4.8 0v1.6')],
  people: [
    c(5.2, 5, 2.2),
    p('M1.5 12c.4-2.2 1.9-3.5 3.7-3.5S8.5 9.8 8.9 12'),
    p('M9.3 3a2.1 2.1 0 0 1 0 4M10.6 8.7c1 .5 1.7 1.6 1.9 3.3'),
  ],
  warning: [p('M7 1.8 12.6 11.8H1.4Z'), p('M7 5.6v2.8M7 10.2v.1')],
  'arrow-up': [p('M7 11.5v-9M3.6 5.9 7 2.5l3.4 3.4')],
  'arrow-right': [p('M2.5 7h9M8 3.5 11.5 7 8 10.5')],
  'arrow-down': [p('M7 2.5v9M3.6 8.1 7 11.5l3.4-3.4')],
  grip: [p('M5 3.5h.01M9 3.5h.01M5 7h.01M9 7h.01M5 10.5h.01M9 10.5h.01', 2)],
  sliders: [p('M2 4h5.5M10.5 4H12M2 10h1.5M6.5 10H12'), c(9, 4, 1.5), c(5, 10, 1.5)],
  archive: [r(1.8, 2.5, 10.4, 3, 1), p('M2.8 5.5v5a1 1 0 0 0 1 1h6.4a1 1 0 0 0 1-1v-5M5.6 8h2.8')],
  fields: [r(1.8, 2.2, 10.4, 3.6, 1.2), r(1.8, 8.2, 10.4, 3.6, 1.2), p('M4 4h2.5M4 10h4')],
  // The backlog's Move to menu (backlog-c frames 15 and 16): the ends of a list, a sprint (four bars, the last taller: an echo of the meter) and the backlog (a tray).
  'to-top': [p('M2.5 2.5h9M7 12V5.5M4 8.5l3-3 3 3')],
  'to-bottom': [p('M2.5 11.5h9M7 2v6.5M4 5.5l3 3 3-3')],
  sprint: [p('M3 4.5v5M5.7 4.5v5M8.3 4.5v5M11 3v8')],
  backlog: [r(2, 2.5, 10, 9, 2), p('M2 8h3l1 1.5h2L9 8h3')],
  // The shell's icons (sidebar, switcher, account menu), on the 16 px grid.
  issues: [p('M3.2 4h.01M3.2 8h.01M3.2 12h.01', 2), p('M6.5 4h7M6.5 8h7M6.5 12h5')],
  tray: [r(2.5, 2.5, 11, 4.5, 1.5), p('M2.5 10h11M2.5 13.5h7.5')],
  board: [r(2, 2.5, 12, 11, 2.2), p('M6 2.5v11M10 2.5v7')],
  members: [
    c(6, 5.6, 2.3),
    p('M1.9 13.5c.6-2.4 2.2-3.6 4.1-3.6s3.5 1.2 4.1 3.6'),
    p('M10.6 3.6a2.1 2.1 0 0 1 0 4M11.8 9.9c1.2.4 2 1.6 2.3 3.6'),
  ],
  settings: [
    c(8, 8, 2.1),
    p(
      'M8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M3.6 12.4l1.2-1.2M11.2 4.8l1.2-1.2',
    ),
    c(8, 8, 4.6),
  ],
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
  beacon: [
    p('M8 8h.01', 2.8),
    p(
      'M5.6 5.6a3.4 3.4 0 0 0 0 4.8M10.4 5.6a3.4 3.4 0 0 1 0 4.8M3.6 3.6a6.2 6.2 0 0 0 0 8.8M12.4 3.6a6.2 6.2 0 0 1 0 8.8',
    ),
  ],
  updown: [p('M5 6l3-3 3 3M5 10l3 3 3-3')],
  // A git branch ("Copy branch name", the Code section's branch folds; code-and-releases prototype).
  release: [p('M2.5 3.5v4.1l6 6 5-5-6-6h-4a1 1 0 0 0-1 1Z'), c(5.6, 5.6, 0.9)],
  // "Connect your assistant" (connect-simple prototype): the desktop app, the browser, code, any other assistant, download, opens elsewhere, a token.
  desktop: [r(1.5, 2, 11, 7.5, 1.5), p('M5 12h4M7 9.5V12')],
  globe: [c(7, 7, 5.5), p('M1.5 7h11M7 1.5c-1.9 2-1.9 9 0 11M7 1.5c1.9 2 1.9 9 0 11')],
  code: [p('M5 4 2 7l3 3M9 4l3 3-3 3')],
  plug: [p('M5 1.8v2.7M9 1.8v2.7M3.5 4.5h7v2.2a3.5 3.5 0 0 1-7 0ZM7 10.2v2')],
  download: [p('M7 2v7M4 6.2 7 9.2l3-3M2.5 11.8h9')],
  external: [
    p('M8.5 2.5h3v3M11.5 2.5 6.8 7.2M10 8.5v2a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h2'),
  ],
  key: [c(4.5, 9.5, 2.5), p('M6.3 7.7 11.5 2.5M9.6 4.4l1.6 1.6')],
  branch: [
    c(4.5, 3.5, 1.6),
    c(4.5, 12.5, 1.6),
    c(11.5, 4.5, 1.6),
    p('M4.5 5.1v5.8M11.5 6.1c0 3.2-7 2.4-7 4.8'),
  ],
  sun: [
    c(8, 8, 2.8),
    p('M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1'),
  ],
  moon: [p('M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z')],
  auto: [r(2, 3, 12, 8.5, 1.8), p('M5.5 14h5M8 11.5V14')],
  'sign-out': [
    p('M9.5 3H4.2C3.5 3 3 3.5 3 4.2v7.6c0 .7.5 1.2 1.2 1.2h5.3M7 8h7M11.5 5.5 14 8l-2.5 2.5'),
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
  book: [
    p(
      'M2.5 3.4c1.9-.7 3.9-.5 5.5.9 1.6-1.4 3.6-1.6 5.5-.9v9.4c-1.9-.7-3.9-.5-5.5.9-1.6-1.4-3.6-1.6-5.5-.9Z',
    ),
    p('M8 4.3v9.4'),
  ],
};

/** The small line icons of the mockups, drawn in the colour around them. Always hidden from screen readers: the control around an icon carries the name. */
@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: `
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
export class Icon {
  readonly name = input.required<IconName>();
  /** 20: a tile of "What do you use?" (connect-simple prototype). 36: the drawing of an empty state (settings-fields frame 05). */
  readonly size = input<10 | 12 | 14 | 16 | 20 | 36>(14);
  protected readonly drawing = computed(() => DRAWINGS[this.name()]);
  protected readonly viewBox = computed(() => {
    const name = this.name();
    if (SMALL_GRID.includes(name)) return '0 0 10 10';
    return SHELL_GRID.includes(name) ? '0 0 16 16' : '0 0 14 14';
  });
}
