import { Component, booleanAttribute, input } from '@angular/core';

/**
 * The wilco mark (logo direction D, "Exchange", chosen 2026-12-07; `.superpowers/prototypes/logo/`): one dot cut in two and slid apart, the call and the answer. Two half discs of radius 6 on the 24 grid, overlapping by 3, 2.5 apart; the same path is in `public/favicon.svg`, `docs/readme/` and `scripts/logo.mjs` (`scripts/logo.test.mjs` keeps them equal). Ink at rest everywhere: orange is only the sidebar's beacon pulse (shell.css `.wl-beacon`), which starts in the gap. Decorative: the wordmark text or the heading next to it names it.
 *
 * `tone`: `plain` in `--text`; `quiet` in `--text3`, for a failure or a missing page; `ink` a round `--text` face with the mark in `--card`, for wilco as the actor of its own changes, among people's round faces (activity 24, a board card's last change 22). `lockup`: the drawing cropped to its ink and sized by `--lockup-mark` in em of the wordmark beside it (tokens.css), for the brand rows.
 */
@Component({
  selector: 'app-mark',
  host: {
    'aria-hidden': 'true',
    '[class.quiet]': "tone() === 'quiet'",
    '[class.ink]': "tone() === 'ink'",
    '[class.lockup]': 'lockup()',
  },
  template: `
    @if (lockup()) {
      <svg viewBox="1.5 4.75 21 14.5">
        <path d="M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z"></path>
      </svg>
    } @else {
      <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24">
        @if (tone() === 'ink') {
          <circle cx="12" cy="12" r="12"></circle>
          <!-- The mark at 0.68 of the face, centred. -->
          <svg x="3.84" y="3.84" width="16.32" height="16.32" viewBox="0 0 24 24">
            <path d="M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z"></path>
          </svg>
        } @else {
          <path d="M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z"></path>
        }
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      display: block;
    }
    path {
      fill: var(--text);
    }
    :host(.quiet) path {
      fill: var(--text3);
    }
    :host(.ink) circle {
      fill: var(--text);
    }
    :host(.ink) path {
      fill: var(--card);
    }
    :host(.lockup) svg {
      inline-size: var(--lockup-mark);
      block-size: auto;
    }
  `,
})
export class Mark {
  /** 16 (footer), 22 (a card's face), 24 (a face in the activity), 40 (empty and failed states). */
  readonly size = input<16 | 22 | 24 | 40>(24);
  readonly tone = input<'plain' | 'quiet' | 'ink'>('plain');
  readonly lockup = input(false, { transform: booleanAttribute });
}
