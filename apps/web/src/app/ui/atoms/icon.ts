import { Component, computed, input } from '@angular/core';

export type IconName =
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
  | 'tray'
  | 'idea';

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
  'tray',
  'idea',
];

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
      @switch (name()) {
        @case ('chevron-down') {
          <path d="M2 3.5 5 6.5 8 3.5"></path>
        }
        @case ('chevron-up') {
          <path d="M2 6.5 5 3.5 8 6.5"></path>
        }
        @case ('close') {
          <path d="M2.5 2.5l5 5M7.5 2.5l-5 5"></path>
        }
        @case ('more') {
          <path d="M3 7h.01M7 7h.01M11 7h.01" stroke-width="3"></path>
        }
        @case ('link') {
          <path d="M6 8a2.4 2.4 0 0 0 3.4 0l2-2a2.4 2.4 0 0 0-3.4-3.4l-.7.7"></path>
          <path d="M8 6a2.4 2.4 0 0 0-3.4 0l-2 2a2.4 2.4 0 0 0 3.4 3.4l.7-.7"></path>
        }
        @case ('chevron-left') {
          <path d="M8.5 3 4.5 7l4 4"></path>
        }
        @case ('chevron-right') {
          <path d="M3.5 2 6.5 5 3.5 8"></path>
        }
        @case ('check') {
          <path d="M3.5 7.3 5.9 9.6 10.5 4.6"></path>
        }
        @case ('copy') {
          <rect x="4.5" y="4.5" width="7" height="7" rx="1.5"></rect>
          <path d="M9.5 4.5V3.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1"></path>
        }
        @case ('terminal') {
          <rect x="1.5" y="2.5" width="11" height="9" rx="2"></rect>
          <path d="M4 5.6 5.8 7 4 8.4M7.2 8.6h2.6"></path>
        }
        @case ('eye') {
          <path d="M1.5 7S3.5 3.2 7 3.2 12.5 7 12.5 7 10.5 10.8 7 10.8 1.5 7 1.5 7Z"></path>
          <circle cx="7" cy="7" r="1.7"></circle>
        }
        @case ('eye-off') {
          <path
            d="M2 2l10 10M5.3 3.6A6 6 0 0 1 7 3.2C10.5 3.2 12.5 7 12.5 7a10 10 0 0 1-1.6 2.1M8.9 10.5A5.5 5.5 0 0 1 7 10.8C3.5 10.8 1.5 7 1.5 7a10 10 0 0 1 2-2.5"
          ></path>
        }
        @case ('pen') {
          <path d="M9.2 2.6 11.4 4.8 5 11.2H2.8V9Z"></path>
        }
        @case ('clock') {
          <circle cx="7" cy="7" r="5.2"></circle>
          <path d="M7 4.2V7l1.9 1.3"></path>
        }
        @case ('plus') {
          <path d="M7 2.5v9M2.5 7h9"></path>
        }
        @case ('lock') {
          <rect x="2.5" y="6.2" width="9" height="6" rx="1.6"></rect>
          <path d="M4.6 6.2V4.6a2.4 2.4 0 0 1 4.8 0v1.6"></path>
        }
        @case ('people') {
          <circle cx="5.2" cy="5" r="2.2"></circle>
          <path d="M1.5 12c.4-2.2 1.9-3.5 3.7-3.5S8.5 9.8 8.9 12"></path>
          <path d="M9.3 3a2.1 2.1 0 0 1 0 4M10.6 8.7c1 .5 1.7 1.6 1.9 3.3"></path>
        }
        @case ('warning') {
          <path d="M7 1.8 12.6 11.8H1.4Z"></path>
          <path d="M7 5.6v2.8M7 10.2v.1"></path>
        }
        @case ('arrow-up') {
          <path d="M7 11.5v-9M3.6 5.9 7 2.5l3.4 3.4"></path>
        }
        @case ('arrow-right') {
          <path d="M2.5 7h9M8 3.5 11.5 7 8 10.5"></path>
        }
        @case ('arrow-down') {
          <path d="M7 2.5v9M3.6 8.1 7 11.5l3.4-3.4"></path>
        }
        @case ('grip') {
          <path
            d="M5 3.5h.01M9 3.5h.01M5 7h.01M9 7h.01M5 10.5h.01M9 10.5h.01"
            stroke-width="2"
          ></path>
        }
        @case ('sliders') {
          <path d="M2 4h5.5M10.5 4H12M2 10h1.5M6.5 10H12"></path>
          <circle cx="9" cy="4" r="1.5"></circle>
          <circle cx="5" cy="10" r="1.5"></circle>
        }
        @case ('archive') {
          <rect x="1.8" y="2.5" width="10.4" height="3" rx="1"></rect>
          <path d="M2.8 5.5v5a1 1 0 0 0 1 1h6.4a1 1 0 0 0 1-1v-5M5.6 8h2.8"></path>
        }
        @case ('fields') {
          <rect x="1.8" y="2.2" width="10.4" height="3.6" rx="1.2"></rect>
          <rect x="1.8" y="8.2" width="10.4" height="3.6" rx="1.2"></rect>
          <path d="M4 4h2.5M4 10h4"></path>
        }
        <!-- The backlog's Move to menu (backlog-c frames 15 and 16): the ends of a list, a sprint (four bars, the last taller: an echo of the meter) and the backlog (a tray). -->
        @case ('to-top') {
          <path d="M2.5 2.5h9M7 12V5.5M4 8.5l3-3 3 3"></path>
        }
        @case ('to-bottom') {
          <path d="M2.5 11.5h9M7 2v6.5M4 5.5l3 3 3-3"></path>
        }
        @case ('sprint') {
          <path d="M3 4.5v5M5.7 4.5v5M8.3 4.5v5M11 3v8"></path>
        }
        @case ('backlog') {
          <rect x="2" y="2.5" width="10" height="9" rx="2"></rect>
          <path d="M2 8h3l1 1.5h2L9 8h3"></path>
        }
        <!-- The shell's icons (sidebar, switcher, account menu), on the 16 px grid. -->
        @case ('issues') {
          <path d="M3.2 4h.01M3.2 8h.01M3.2 12h.01" stroke-width="2"></path>
          <path d="M6.5 4h7M6.5 8h7M6.5 12h5"></path>
        }
        @case ('tray') {
          <rect x="2.5" y="2.5" width="11" height="4.5" rx="1.5"></rect>
          <path d="M2.5 10h11M2.5 13.5h7.5"></path>
        }
        @case ('board') {
          <rect x="2" y="2.5" width="12" height="11" rx="2.2"></rect>
          <path d="M6 2.5v11M10 2.5v7"></path>
        }
        @case ('members') {
          <circle cx="6" cy="5.6" r="2.3"></circle>
          <path d="M1.9 13.5c.6-2.4 2.2-3.6 4.1-3.6s3.5 1.2 4.1 3.6"></path>
          <path d="M10.6 3.6a2.1 2.1 0 0 1 0 4M11.8 9.9c1.2.4 2 1.6 2.3 3.6"></path>
        }
        @case ('settings') {
          <circle cx="8" cy="8" r="2.1"></circle>
          <path
            d="M8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7M3.6 3.6l1.2 1.2M11.2 11.2l1.2 1.2M3.6 12.4l1.2-1.2M11.2 4.8l1.2-1.2"
          ></path>
          <circle cx="8" cy="8" r="4.6"></circle>
        }
        @case ('projects') {
          <rect x="2" y="2" width="5" height="5" rx="1.5"></rect>
          <rect x="9" y="2" width="5" height="5" rx="1.5"></rect>
          <rect x="2" y="9" width="5" height="5" rx="1.5"></rect>
          <rect x="9" y="9" width="5" height="5" rx="1.5"></rect>
        }
        @case ('person') {
          <circle cx="8" cy="5.8" r="2.6"></circle>
          <path d="M3 14c.8-2.8 2.7-4.2 5-4.2s4.2 1.4 5 4.2"></path>
        }
        @case ('organisation') {
          <path
            d="M2.5 13.5V4.2L7 2.5v11M7 5.5h5.2c.7 0 1.3.6 1.3 1.3v6.7M1.5 13.5h13M4.6 5.6v.1M4.6 8.2v.1M4.6 10.8v.1M9.6 8.2h1.4M9.6 10.8h1.4"
          ></path>
        }
        @case ('idea') {
          <!-- The Ideas board's glyph, the type icon's idea (the prototype's i-idea). -->
          <circle cx="8" cy="8" r="1.6"></circle>
          <path
            d="M5.2 5.2a4 4 0 0 0 0 5.6M10.8 5.2a4 4 0 0 1 0 5.6M3 3a7 7 0 0 0 0 10M13 3a7 7 0 0 1 0 10"
          ></path>
        }
        @case ('beacon') {
          <path d="M8 8h.01" stroke-width="2.8"></path>
          <path
            d="M5.6 5.6a3.4 3.4 0 0 0 0 4.8M10.4 5.6a3.4 3.4 0 0 1 0 4.8M3.6 3.6a6.2 6.2 0 0 0 0 8.8M12.4 3.6a6.2 6.2 0 0 1 0 8.8"
          ></path>
        }
        @case ('updown') {
          <path d="M5 6l3-3 3 3M5 10l3 3 3-3"></path>
        }
        @case ('sun') {
          <circle cx="8" cy="8" r="2.8"></circle>
          <path
            d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"
          ></path>
        }
        @case ('moon') {
          <path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z"></path>
        }
        @case ('auto') {
          <rect x="2" y="3" width="12" height="8.5" rx="1.8"></rect>
          <path d="M5.5 14h5M8 11.5V14"></path>
        }
        @case ('sign-out') {
          <path
            d="M9.5 3H4.2C3.5 3 3 3.5 3 4.2v7.6c0 .7.5 1.2 1.2 1.2h5.3M7 8h7M11.5 5.5 14 8l-2.5 2.5"
          ></path>
        }
        @case ('menu') {
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"></path>
        }
        @case ('collapse') {
          <rect x="2" y="2.5" width="12" height="11" rx="2.2"></rect>
          <path d="M6 2.5v11M10.5 6.5 9 8l1.5 1.5"></path>
        }
        @case ('search') {
          <circle cx="6.2" cy="6.2" r="3.9"></circle>
          <path d="m9.1 9.1 2.9 2.9"></path>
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
  /** 36: the drawing of an empty state (settings-fields frame 05). */
  readonly size = input<10 | 12 | 14 | 16 | 36>(14);
  protected readonly viewBox = computed(() => {
    const name = this.name();
    if (SMALL_GRID.includes(name)) return '0 0 10 10';
    return SHELL_GRID.includes(name) ? '0 0 16 16' : '0 0 14 14';
  });
}
