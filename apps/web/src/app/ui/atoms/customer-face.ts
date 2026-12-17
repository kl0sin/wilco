import { Component, computed, input } from '@angular/core';

/** A customer person on the team's screens (Customer Service prototype, round 3): a dashed ring in ink with their initial, never a team face and never orange, so a customer never reads as a colleague. Decorative: the name beside it names the person. */
@Component({
  selector: 'app-customer-face',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="11" stroke-width="1.5" stroke-dasharray="3.1 2.66" />
      <text x="12" y="12.5" text-anchor="middle">{{ initial() }}</text>
    </svg>
  `,
  styles: `
    :host {
      --initial-size: 11px;
      display: inline-block;
      flex: none;
      line-height: 0;
    }
    circle {
      fill: none;
      stroke: var(--text2);
    }
    text {
      dominant-baseline: central;
      fill: var(--text2);
      font-family: var(--font-sans);
      font-size: var(--initial-size);
      font-weight: var(--fw-semibold);
    }
  `,
})
export class CustomerFace {
  readonly name = input.required<string>();
  readonly size = input<20 | 24 | 28>(24);
  protected readonly initial = computed(() => [...this.name().trim()][0]?.toUpperCase() ?? '');
}
