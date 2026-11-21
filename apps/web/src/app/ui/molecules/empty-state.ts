import { Component, input } from '@angular/core';
import { Mark } from '../atoms/mark';

/** A list that has nothing in it yet (projects-empty mockup): a drawing (the mark, unless the page projects its own with the `art` attribute: the connect page's), an h2 under the page's h1, a lead and the projected action, if the viewer may take one. Enters with `wl-enter` when it replaces a loading state. */
@Component({
  selector: 'app-empty-state',
  imports: [Mark],
  template: `
    <div class="frame" animate.enter="wl-enter">
      <div class="art">
        <ng-content select="[art]"><app-mark [size]="40" /></ng-content>
      </div>
      <h2>{{ heading() }}</h2>
      <p class="wl-lead">{{ lead() }}</p>
      <div class="action"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .frame {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--space-56) var(--space-24);
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
      text-align: center;
    }
    .art {
      display: flex;
      justify-content: center;
      margin-block-end: var(--space-16);
    }
    h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-section);
      line-height: var(--lh-display-section);
      font-weight: var(--fw-display);
      overflow-wrap: anywhere;
    }
    /* Balanced, as the empty mockups set it: no word alone on the last line. */
    .wl-lead {
      max-inline-size: var(--measure);
      text-wrap: balance;
    }
    .action {
      margin-block-start: var(--space-24);
    }
    .action:empty {
      display: none;
    }
  `,
})
export class EmptyState {
  readonly heading = input.required<string>();
  readonly lead = input.required<string>();
}
