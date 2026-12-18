import { Component, input } from '@angular/core';

/** A key cap (design system 5.1 "Later atoms": kbd; board-c frame 01): the key a shortcut answers to, drawn after a control's words ("Next changed J"), and never on a touch screen (`hover: none`). Hidden from screen readers: the control carries `aria-keyshortcuts`, and its name says what it does. Beside a control it is ringed; inside one (a button's words, the command field) it takes the `bare` attribute and draws the glyph alone in `--key-cap-ink` (`--text3` unless the control sets it, as the accent button does to `--on-accent`), so no box stands inside the control's box (owner, 2026-11-28). */
@Component({
  selector: 'app-key-cap',
  host: { 'aria-hidden': 'true' },
  template: `<kbd>{{ key() }}</kbd>`,
  styles: `
    :host {
      --key-cap-size: var(--space-18);
      display: inline-flex;
    }
    /* No keys to press on a touch screen: every key cap goes (comments design, issue links design: "hidden on touch as every key cap is"; flow scan 2026-12-18 found E, L and ⌘↵ on a phone). */
    @media (hover: none) {
      :host {
        display: none;
      }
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
    :host([bare]) kbd {
      min-inline-size: 0;
      padding-inline: 0;
      box-shadow: none;
      background: none;
      color: var(--key-cap-ink, var(--text3));
    }
  `,
})
export class KeyCap {
  readonly key = input.required<string>();
}
