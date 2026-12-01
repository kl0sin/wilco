import { Component, computed, input, output } from '@angular/core';
import type { Follow, FollowWhy } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';

/** Why the person follows, as the line says it (For you design, "The issue's follow line"). */
const FOLLOWING: Readonly<Record<FollowWhy, () => string>> = {
  assigned: () => $localize`You follow it: you are assigned.`,
  owner: () => $localize`You follow it: you own it.`,
  reported: () => $localize`You follow it: you reported it.`,
  raised: () => $localize`You follow it: you raised it.`,
  wrote: () => $localize`You follow it: you wrote on it.`,
  mentioned: () => $localize`You follow it: you were mentioned.`,
  chosen: () => $localize`You follow it: you chose to follow it.`,
};

/**
 * The issue's follow line (For you design, "Following": where the control stands): "You follow it: …" or "You do not follow it.", then the toggle, a ghost button with the eye glyph, "Following" pressed or "Follow", its F key cap beside it outside the button (left out on devices without hover). One button whose words and pressed state change, so focus stays on it through a toggle and its Undo. The same part on the issue's page, in the pane, in the board's modal and under an idea's title, because the header that draws it is the page's own part in all three. `turn` asks the holder to turn it; the line sends nothing itself.
 */
@Component({
  selector: 'app-follow-line',
  imports: [ButtonDirective, Icon, KeyCap],
  template: `
    <span class="words">{{ words() }}</span>
    <button
      type="button"
      class="toggle"
      appButton="ghost"
      size="sm"
      [attr.aria-keyshortcuts]="key"
      [attr.aria-pressed]="follow().following"
      [unavailable]="held()"
      (click)="held() || turn.emit()"
    >
      <app-icon name="eye" />{{ follow().following ? followingLabel : followLabel }}
    </button>
    <app-key-cap class="cap" [key]="key" />
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
      min-block-size: var(--control-sm);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* The ghost button's own padding stands between the words and its glyph. */
    .toggle {
      --button-font: var(--fs-small);
      --button-fg: var(--text2);
      font-weight: var(--fw-ui);
    }
    /* Pressed is said by its words and the text colour alone, never the segment's ink fill: no pill on the line (the prototype's .fol). */
    .toggle[aria-pressed='true'] {
      --button-fg: var(--text);
      background-color: transparent;
      box-shadow: none;
    }
    @media (hover: none) {
      .cap {
        display: none;
      }
    }
  `,
})
export class FollowLine {
  readonly follow = input.required<Follow>();
  /** Drawn while a toggle is on its way: the button refuses a second press. */
  readonly held = input(false);
  readonly turn = output();
  protected readonly key = 'F';
  protected readonly followingLabel = $localize`Following`;
  protected readonly followLabel = $localize`Follow`;
  protected readonly words = computed(() => {
    const { why } = this.follow();
    return why === null ? $localize`You do not follow it.` : FOLLOWING[why]();
  });
}
