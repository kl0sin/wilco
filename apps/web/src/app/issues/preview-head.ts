import { Component, input, output } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';

/** The preview's head (issue preview design, "The pane", "The modal on the board"): outside the body's scroll, 52 px with a hairline under it. At its start the walk hint, J K "walk" in `--text3` with the app's key caps, left out without hover or without a walk; at its end "Open DSP-221" as a line button with the ↵ cap beside it, outside its ring (as Edit stands with E), left out in the missing state; then Close, a ghost icon button named "Close the preview" with Escape as its shortcut. Presentational: it sends `toPage` and `dismissed`. */
@Component({
  selector: 'app-preview-head',
  imports: [ButtonDirective, Icon, KeyCap],
  template: `
    @if (walk()) {
      <!-- What J and K do, for the eye: the frame's keys are said by its opening sentence and the keys' own names. -->
      <span class="walk" aria-hidden="true"
        ><app-key-cap [key]="'J'" /><app-key-cap [key]="'K'" /><span i18n>walk</span></span
      >
    }
    @if (open()) {
      <span class="open">
        <button
          type="button"
          appButton="line"
          size="sm"
          [attr.aria-keyshortcuts]="'Enter'"
          (click)="toPage.emit()"
          i18n
        >
          Open <span class="key">{{ key() }}</span>
        </button>
        <app-key-cap [key]="'↵'" />
      </span>
    }
    <button
      type="button"
      class="close"
      appButton="ghost"
      size="md"
      aria-label="Close the preview"
      i18n-aria-label
      [attr.aria-keyshortcuts]="'Escape'"
      (click)="dismissed.emit()"
    >
      <app-icon name="close" [size]="16" />
    </button>
  `,
  styles: `
    :host {
      --preview-head: calc(var(--control-xxl) + var(--space-8));
      --preview-head-rule: inset 0 -1px 0 var(--hairline);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-8);
      box-sizing: border-box;
      min-block-size: var(--preview-head);
      padding: 0 var(--space-10) 0 var(--space-20);
      box-shadow: var(--preview-head-rule);
    }
    .walk {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      margin-inline-end: auto;
      white-space: nowrap;
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .walk > span {
      margin-inline: var(--space-4) var(--space-8);
    }
    /* Only where a pointer hovers: a touch screen has no J and K at hand. */
    @media (hover: none) {
      .walk {
        display: none;
      }
    }
    .open {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .key {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
    }
    .close {
      --button-width: var(--button-height);
      --button-pad: 0;
      color: var(--text2);
    }
  `,
})
export class PreviewHead {
  readonly key = input.required<string>();
  /** The view walks while the frame is open: the J K hint is drawn. */
  readonly walk = input(false);
  /** Open is offered (not in the missing state, where there is no page to open). */
  readonly open = input(true);
  readonly toPage = output<void>();
  readonly dismissed = output<void>();
}
