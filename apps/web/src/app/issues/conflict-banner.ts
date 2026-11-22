import { Component, input, output } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';

/** The version conflict above the issue's header (issue-c frame 20, the owner's choice over the toast, wave C decision 13): the sentence as an alert beside a warning sign, and Dismiss. The page decides when it shows and goes; it enters with wl-enter. At 390 the sentence wraps beside Dismiss (app-designed, not drawn). */
@Component({
  selector: 'app-conflict-banner',
  imports: [ButtonDirective, Icon],
  template: `
    <div class="banner wl-enter">
      <app-icon name="warning" [size]="16" />
      <!-- A new element for each conflict counted, so a repeated one is said again while Dismiss keeps its place (and its focus). -->
      @for (said of [count()]; track said) {
        <p role="alert">{{ message() }}</p>
      }
      <button type="button" appButton="line" size="sm" (click)="dismissed.emit()" i18n>
        Dismiss
      </button>
    </div>
  `,
  styles: `
    :host {
      --conflict-banner-ring: inset 0 0 0 1.5px var(--chip-warn);
      display: block;
    }
    .banner {
      display: flex;
      align-items: center;
      gap: var(--space-12);
      padding-block: var(--space-10);
      padding-inline: var(--space-16) var(--space-10);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--conflict-banner-ring), var(--card-shadow);
      font-weight: var(--fw-ui);
    }
    app-icon {
      color: var(--chip-warn);
    }
    p {
      flex: 1;
      min-inline-size: 0;
      margin: 0;
    }
  `,
})
export class ConflictBanner {
  readonly message = input.required<string>();
  /** Counts the conflicts while the banner is shown; the alert is rendered anew for each. */
  readonly count = input(0);
  readonly dismissed = output<void>();
}
