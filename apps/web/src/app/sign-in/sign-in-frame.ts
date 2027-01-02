import { Component, booleanAttribute, input } from '@angular/core';
import { BeaconBackdrop } from '../ui/atoms/beacon-backdrop';
import { Stage } from '../ui/layout/stage';

/** The frame of the team's sign-in pages (signin mockup; email-sign-in prototype, look A): the backdrop, the 440 card and the footer. The card's content is the page's. `ring` sends one ring out from behind the card, once: a link is on its way. */
@Component({
  selector: 'app-sign-in-frame',
  imports: [BeaconBackdrop, Stage],
  template: `
    <app-stage>
      <app-beacon-backdrop backdrop [ring]="ring()" />
      <section class="wl-card card" [attr.aria-busy]="busy() ? true : null">
        <ng-content />
      </section>
      <footer foot class="wl-quiet">
        <span i18n>Runs on wilco</span>&ngsp;<span i18n>Open source</span>
      </footer>
    </app-stage>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      --page-header-space: 0;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      inline-size: 100%;
      padding: var(--space-36) var(--space-36) var(--space-32);
    }
    footer {
      display: flex;
      justify-content: space-between;
      gap: var(--space-16);
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-28) var(--space-20) var(--space-24);
      }
    }
  `,
})
export class SignInFrame {
  readonly busy = input(false, { transform: booleanAttribute });
  readonly ring = input(false, { transform: booleanAttribute });
}
