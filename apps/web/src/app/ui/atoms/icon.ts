import { Component, input } from '@angular/core';

export type IconName = 'chevron-down' | 'chevron-left' | 'plus' | 'search';

/** The small line icons of the mockups, drawn in the colour around them. Always hidden from screen readers: the control around an icon carries the name. */
@Component({
  selector: 'app-icon',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      [attr.viewBox]="name() === 'chevron-down' ? '0 0 10 10' : '0 0 14 14'"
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
        @case ('chevron-left') {
          <path d="M8.5 3 4.5 7l4 4"></path>
        }
        @case ('plus') {
          <path d="M7 2.5v9M2.5 7h9"></path>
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
  readonly size = input<10 | 12 | 14 | 16>(14);
}
