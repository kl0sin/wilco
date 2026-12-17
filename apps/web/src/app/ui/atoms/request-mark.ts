import { Component, input } from '@angular/core';
import { Icon } from './icon';

/** A request's company mark (Customer Service design, "Keeping requests in sight"): the organisation glyph and the company's short name in ink, no ring (a label has one, and nobody can take this off), never orange. The name ends in an ellipsis only where its cell is narrower; its whole name is its title. */
@Component({
  selector: 'app-request-mark',
  imports: [Icon],
  host: { '[attr.title]': 'mark()' },
  template: `<app-icon name="organisation" [size]="14" /><span class="name">{{ mark() }}</span>`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      min-inline-size: 0;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
      white-space: nowrap;
    }
    app-icon {
      flex: none;
      color: var(--text3);
    }
    .name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class RequestMark {
  readonly mark = input.required<string>();
}
