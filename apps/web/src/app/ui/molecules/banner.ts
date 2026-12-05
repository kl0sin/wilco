import { Component, input } from '@angular/core';
import { Icon, type IconName } from '../atoms/icon';
import { Enter } from '../atoms/enter-leave';

/** A notice about the whole page above its content (settings-general frame 11, settings-issue-fields frames 08 to 10: "Fleet is archived. It is read-only."): a 16 px icon, the sentence, and an optional action projected with the `action` attribute (the settings' Unarchive, the issue pages' "Unarchive in settings"). In the reading order where a person meets it, with `role="status"`, and it enters with `wl-enter`. A live region inserted together with its words is not announced reliably, so nothing may rely on the banner being said when it appears: a page that needs a change said announces it (`announcePolitely`). The list cards' look (`--card`, `--radius-panel`, `--card-shadow`), no ring (the mockups report's ruling C1-M1). */
@Component({
  selector: 'app-banner',
  imports: [Enter, Icon],
  template: `
    <div class="banner" role="status" [appEnter]="'wl-enter'">
      <div class="line">
        <app-icon [name]="icon()" [size]="16" />
        <p class="words"><ng-content /></p>
      </div>
      <ng-content select="[action]" />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .banner {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-10) var(--space-12);
      padding-block: var(--space-10);
      padding-inline: var(--space-16) var(--space-10);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    /* The icon stays beside the sentence's first line however it wraps; only the action goes under it. */
    .line {
      display: flex;
      flex: 1 1 auto;
      align-items: flex-start;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    .words {
      flex: 1 1 auto;
      min-inline-size: 0;
      margin: 0;
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
    app-icon {
      display: flex;
      align-items: center;
      block-size: var(--lh-body);
      flex: none;
      color: var(--text2);
    }
  `,
})
export class Banner {
  readonly icon = input.required<IconName>();
}
