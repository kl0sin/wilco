import { Component, input } from '@angular/core';

export type FormatIconName =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'heading-2'
  | 'heading-3'
  | 'bullets'
  | 'numbers'
  | 'tasks'
  | 'quote'
  | 'code-block'
  | 'undo'
  | 'redo'
  | 'markdown'
  | 'clip';

/** The formatting icons of the description editor (docs/design/directions/d-beacon-signal/editor/prototype.html), on the shell icons' 16 px grid at the icon atom's line: a sibling of `Icon` rather than more cases in it, so they load with the editor's chunk and the initial bundle stays as it was. Hidden from screen readers: the button carries the name. */
@Component({
  selector: 'app-format-icon',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @switch (name()) {
        @case ('clip') {
          <path
            d="M13 7.6 8.1 12.5a3.2 3.2 0 0 1-4.6-4.6l5.2-5.2a2.1 2.1 0 0 1 3 3L6.6 10.8a1 1 0 0 1-1.5-1.5l4.6-4.6"
          ></path>
        }
        @case ('bold') {
          <path
            d="M5 3.4h3.4a2.25 2.25 0 0 1 0 4.5H5zM5 7.9h4a2.35 2.35 0 0 1 0 4.7H5z"
            stroke-width="1.8"
          ></path>
        }
        @case ('italic') {
          <path d="M7.2 3.5h4.6M4.2 12.5h4.6M9.6 3.5 6.4 12.5"></path>
        }
        @case ('strike') {
          <path
            d="M2.8 8h10.4M10.9 5.1c-.4-1-1.5-1.6-2.9-1.6-1.7 0-2.9.9-2.9 2.1 0 .6.3 1.1.8 1.4M5 10.7c.3 1.1 1.5 1.8 3 1.8 1.8 0 3-.9 3-2.2 0-.4-.1-.7-.3-1"
          ></path>
        }
        @case ('code') {
          <path d="M5.8 4.6 2.6 8l3.2 3.4M10.2 4.6 13.4 8l-3.2 3.4"></path>
        }
        @case ('link') {
          <path
            d="M7 9a2.5 2.5 0 0 0 3.6 0l2-2A2.5 2.5 0 0 0 9 3.4l-.6.6M9 7a2.5 2.5 0 0 0-3.6 0l-2 2A2.5 2.5 0 0 0 7 12.6l.6-.6"
          ></path>
        }
        @case ('heading-2') {
          <path d="M2.5 3.8v8.4M7.7 3.8v8.4M2.5 8h5.2"></path>
          <path
            d="M10 9.9c.2-.6.7-.9 1.3-.9s1.3.4 1.3 1.1c0 1.2-2.6 1.4-2.6 2.6h2.7"
            stroke-width="1.2"
          ></path>
        }
        @case ('heading-3') {
          <path d="M2.5 3.8v8.4M7.7 3.8v8.4M2.5 8h5.2"></path>
          <path
            d="M10 9.4c.3-.3.7-.5 1.2-.5.7 0 1.3.4 1.3 1s-.6 1-1.2 1c.7 0 1.4.4 1.4 1.1s-.6 1.1-1.4 1.1c-.6 0-1.1-.2-1.4-.6"
            stroke-width="1.2"
          ></path>
        }
        @case ('bullets') {
          <path d="M3.2 4h.01M3.2 8h.01M3.2 12h.01" stroke-width="2"></path>
          <path d="M6.5 4h7M6.5 8h7M6.5 12h5"></path>
        }
        @case ('numbers') {
          <path d="M6.8 4h6.7M6.8 8h6.7M6.8 12h5"></path>
          <path d="M2.4 3l1-.6v3.2" stroke-width="1.2"></path>
          <path
            d="M2.2 9.9c.1-.5.5-.8 1-.8s.9.3.9.8c0 .8-1.9 1.4-1.9 2.6h2"
            stroke-width="1.2"
          ></path>
        }
        @case ('tasks') {
          <rect x="2" y="2.4" width="4.4" height="4.4" rx="1.3"></rect>
          <path d="m3 4.7.9.9 1.6-1.7" stroke-width="1.2"></path>
          <rect x="2" y="9.2" width="4.4" height="4.4" rx="1.3"></rect>
          <path d="M8.8 4.6h4.7M8.8 11.4h4.7"></path>
        }
        @case ('quote') {
          <path d="M3 3.5v9M6.4 5h6.6M6.4 8h6.6M6.4 11h4.2"></path>
        }
        @case ('code-block') {
          <rect x="2" y="2.5" width="12" height="11" rx="2.4"></rect>
          <path d="M6.4 6.2 4.8 8l1.6 1.8M9.6 6.2 11.2 8l-1.6 1.8"></path>
        }
        @case ('undo') {
          <path d="M5.4 3.8 2.8 6.4 5.4 9M2.8 6.4h6.7a3.3 3.3 0 0 1 0 6.6H7.6"></path>
        }
        @case ('redo') {
          <path d="M10.6 3.8l2.6 2.6L10.6 9M13.2 6.4H6.5a3.3 3.3 0 0 0 0 6.6h1.9"></path>
        }
        @case ('markdown') {
          <rect x="1.8" y="3.5" width="12.4" height="9" rx="2.2"></rect>
          <path d="M4.3 10V6.2l1.6 1.9 1.6-1.9V10M10.6 6.2V10M9.2 8.7l1.4 1.4 1.4-1.4"></path>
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
export class FormatIcon {
  readonly name = input.required<FormatIconName>();
}
