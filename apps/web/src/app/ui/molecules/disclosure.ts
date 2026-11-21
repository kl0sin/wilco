import { Component, input, model } from '@angular/core';
import { Icon } from '../atoms/icon';

let disclosures = 0;

/** A button that shows and hides the content projected under it (controls mockup; docs/design/design-system.md 5.5): `aria-expanded` says whether it is open and `aria-controls` names the region, which stays in the page while closed (`hidden`), so the reference always resolves. It opens and closes at once, with no height animation; the content fades in and the chevron turns (4.2). `open` binds both ways. */
@Component({
  selector: 'app-disclosure',
  imports: [Icon],
  template: `
    <button
      type="button"
      class="toggle"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="id"
      (click)="open.set(!open())"
    >
      <app-icon name="chevron-right" [size]="12" />{{ heading() }}
    </button>
    <div class="body" [id]="id" [hidden]="!open()"><ng-content /></div>
  `,
  styles: `
    /* --disclosure-indent is public: a list card under the toggle (Ended tokens) lines up with the page instead. */
    :host {
      display: block;
    }
    /* Pulled back by its own start padding, so the chevron lines up with the text above it. */
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      margin-inline-start: calc(-1 * var(--space-6));
      padding-block: 0;
      padding-inline: var(--space-6) var(--space-10);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      font: inherit;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
      color: var(--text);
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    /* App-designed: the buttons' faint veil of the text colour, on the canvas and on a card alike. */
    @media (hover: hover) {
      .toggle:hover {
        background: var(--hover-veil);
      }
    }
    app-icon {
      transition: transform var(--dur-fast) var(--curve-out);
    }
    .toggle[aria-expanded='true'] app-icon {
      transform: rotate(90deg);
    }
    .body {
      padding-block-start: var(--space-10);
      padding-inline-start: var(--disclosure-indent, var(--space-20));
      animation: wl-fade-in var(--dur-base) var(--curve-out) both;
    }
  `,
})
export class Disclosure {
  readonly heading = input.required<string>();
  readonly open = model(false);
  protected readonly id = `wl-disclosure-${++disclosures}`;
}
