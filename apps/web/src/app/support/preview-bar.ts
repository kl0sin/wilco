import { Component, input, output } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';

/** View as customer (Customer Service design; customer-service prototype screen 9): a quiet line above the portal's header that says whose support this is and that nothing can be sent, with the way back to wilco at its end. `cut`: products the viewer cannot read are left out. Without a person, the company's people as a whole. */
@Component({
  selector: 'app-preview-bar',
  imports: [ButtonDirective, Icon],
  host: { role: 'region', '[attr.aria-label]': 'label' },
  template: `
    <div class="in">
      <p class="say">
        <app-icon name="eye" [size]="16" />
        <span>
          @if (person(); as person) {
            <ng-container i18n
              >You are seeing the support of <b>{{ company() }}</b> as <b>{{ person }}</b> sees it.
              Nothing can be sent from here.</ng-container
            >
          } @else {
            <ng-container i18n
              >You are seeing the support of <b>{{ company() }}</b> as its people see it. Nothing
              can be sent from here.</ng-container
            >
          }
          @if (cut()) {
            &ngsp;<ng-container i18n>Products you cannot see are left out.</ng-container>
          }
        </span>
      </p>
      <button type="button" appButton="line" size="sm" (click)="back.emit()">
        <app-icon name="chevron-left" [size]="14" /><span i18n>Back to wilco</span>
      </button>
    </div>
  `,
  styles: `
    /* Its ends line up with the page under it: the shell's --portal-max and --portal-pad. */
    :host {
      --nudge: 2px;
      display: block;
      background: var(--lane);
      box-shadow: var(--divider-below);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .in {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-12);
      box-sizing: border-box;
      max-inline-size: var(--portal-max, none);
      margin-inline: auto;
      padding: var(--space-8) var(--portal-pad, var(--space-32));
    }
    .say {
      display: flex;
      gap: var(--space-8);
      margin: 0;
    }
    .say app-icon {
      flex: none;
      margin-block-start: var(--nudge);
      color: var(--text3);
    }
    b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    button {
      margin-inline-start: auto;
    }
    @media (width < 640px) {
      .in {
        padding-inline: var(--portal-pad, var(--gutter-narrow));
      }
      button {
        margin-inline-start: 0;
      }
    }
  `,
})
export class PreviewBar {
  readonly company = input.required<string>();
  readonly person = input<string | null>(null);
  readonly cut = input(false);
  readonly back = output();
  protected readonly label = $localize`Viewing as a customer`;
}
