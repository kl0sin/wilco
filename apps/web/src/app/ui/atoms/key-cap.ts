import { Component, input } from '@angular/core';

/** A key cap (design system 5.1 "Later atoms": kbd; board-c frame 01): the key a shortcut answers to, drawn after a control's words ("Next changed J"). Hidden from screen readers: the control carries `aria-keyshortcuts`, and its name says what it does. */
@Component({
  selector: 'app-key-cap',
  host: { 'aria-hidden': 'true' },
  template: `<kbd>{{ key() }}</kbd>`,
  styles: `
    :host {
      --key-cap-size: var(--space-18);
      display: inline-flex;
    }
    kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-sizing: border-box;
      min-inline-size: var(--key-cap-size);
      block-size: var(--key-cap-size);
      padding-inline: var(--space-4);
      border-radius: var(--radius-sm);
      box-shadow: var(--ring-control);
      background: var(--card);
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: 1;
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
  `,
})
export class KeyCap {
  readonly key = input.required<string>();
}
