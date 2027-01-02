import { Component, input } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';

/** An epic, the one shape it has everywhere (epics design, "The web: the tag"): a tinted pill with the outlined epic glyph and the name in the epic's colour, the name whole, wrapping in whole words inside whatever width the caller gives (the glyph stays on its first line). Hidden from screen readers: the row, card or control it sits in says "Epic: <name>". A page that makes it act wraps it. */
@Component({
  selector: 'app-epic-tag',
  host: {
    '[attr.data-color]': 'epic().color',
    '[attr.data-name]': 'name()',
    '[attr.title]': 'epic().title',
    'aria-hidden': 'true',
  },
  // The epic path of type-icon.html, stroked as the prototype's tag draws it (1.8 on a 14 grid, at 12 px).
  template: `<svg
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
    >
      <path d="M2.5 4h9M2.5 7h9M2.5 10h6" />
    </svg>
    @if (name() === 'shown') {
      <span class="name">{{ epic().title }}</span>
    }`,
  styles: `
    :host {
      --tag-pad-start: 5px;
      --tag-pad-end: 7px;
      --tag-glyph: 12px;
      display: inline-flex;
      align-items: flex-start;
      gap: var(--space-4);
      box-sizing: border-box;
      min-block-size: var(--control-tag);
      min-inline-size: 0;
      max-inline-size: 100%;
      padding: var(--space-2) var(--tag-pad-end) var(--space-2) var(--tag-pad-start);
      border-radius: var(--radius-key);
      background: var(--tag-tint);
      color: var(--tag-ink);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      white-space: normal;
      text-align: start;
    }
    :host([data-name='hidden']) {
      padding-inline: var(--space-4);
    }
    svg {
      flex: none;
      inline-size: var(--tag-glyph);
      block-size: var(--tag-glyph);
      margin-block: calc((var(--lh-caption) - var(--tag-glyph)) / 2);
    }
    .name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    :host([data-color='indigo']) {
      --tag-ink: var(--epic-indigo-ink);
      --tag-tint: var(--epic-indigo-tint);
    }
    :host([data-color='violet']) {
      --tag-ink: var(--epic-violet-ink);
      --tag-tint: var(--epic-violet-tint);
    }
    :host([data-color='plum']) {
      --tag-ink: var(--epic-plum-ink);
      --tag-tint: var(--epic-plum-tint);
    }
    :host([data-color='olive']) {
      --tag-ink: var(--epic-olive-ink);
      --tag-tint: var(--epic-olive-tint);
    }
    :host([data-color='moss']) {
      --tag-ink: var(--epic-moss-ink);
      --tag-tint: var(--epic-moss-tint);
    }
  `,
})
export class EpicTag {
  readonly epic = input.required<EpicRef>();
  readonly name = input<'shown' | 'hidden'>('shown');
}
