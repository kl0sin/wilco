import {
  Component,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  inject,
  input,
  signal,
} from '@angular/core';
import { Face } from './face';

/** Who changed it (live updates design, option B, the owner's choice of 2026-12-11): the face and name of whoever changed a card, a row or a field just now, filled in ink, with the assistant after a dot ("Maja W. · Claude Code") where there is room; in a narrow place it keeps the name whole and drops the assistant, which Activity names (the owner's call, 2026-12-11), and a name too long for the place alone is cut last. It fades in, stands for 4 s, then fades out (opacity only; under reduced motion it appears and goes without fading), and its page takes it away after (the styleguide keeps it standing with `--who-motion: none`). The words beside it (a card's foot line, Activity) say the same, so it is hidden from screen readers. The card places it on its top edge (`edge`), a field beside its value. */
@Component({
  selector: 'app-who-tag',
  imports: [Face],
  host: { 'aria-hidden': 'true', '[class.edge]': 'edge()', '[class.tight]': 'tight()' },
  template: `<app-face [person]="person()" [size]="18" decorative /><span class="name">{{
      person().name
    }}</span>
    @if (client(); as client) {
      <span class="client"> · {{ client }}</span>
    }`,
  styles: `
    :host {
      --who-stand: 4s;
      --who-face-ring: 1.5px;
      /* As high as a column's sticky head, and later in the page: the tag on a column's first card sits over the head's edge, not under it. */
      --who-z: var(--z-sticky);
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      max-inline-size: 100%;
      min-inline-size: 0;
      block-size: var(--control-tag);
      padding: 0 var(--space-8) 0 var(--space-2);
      border-radius: var(--radius-pill);
      background: var(--ink);
      color: var(--on-ink);
      font-size: var(--fs-caption);
      line-height: 1;
      font-weight: var(--fw-semibold);
      white-space: nowrap;
      pointer-events: none;
      animation:
        wl-fade-in var(--dur-base) var(--curve-out) both,
        wl-fade-out var(--dur-base) var(--curve-in) var(--who-stand) forwards;
      /* The styleguide keeps it standing, still: --who-motion: none. */
      animation-name: var(--who-motion, wl-fade-in, wl-fade-out);
    }
    /* Under reduced motion it appears and goes without fading: its page takes it away. */
    @media (prefers-reduced-motion: reduce) {
      :host {
        animation: none;
      }
    }
    :host(.edge) {
      position: absolute;
      inset-block-start: calc(-1 * var(--space-8));
      inset-inline-end: var(--space-10);
      z-index: var(--who-z);
      max-inline-size: calc(100% - var(--space-20));
    }
    app-face {
      border-radius: 50%;
      box-shadow: 0 0 0 var(--who-face-ring) var(--ink);
    }
    .name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Drawn whole beside the name, and dropped when that cuts the name (\`tight\`). */
    .client {
      flex: none;
      /* Its leading space kept (the words read "Maja W. · Claude Code"), the gap given back. */
      white-space: pre;
      margin-inline-start: calc(-1 * var(--space-4));
    }
    :host(.tight) .client {
      display: none;
    }
  `,
})
export class WhoTag {
  readonly person = input.required<{ id: string; name: string; image: string | null }>();
  /** What the person used, when it was not wilco itself: "Claude Code". */
  readonly client = input<string | null>(null);
  /** On a card's top edge, right. */
  readonly edge = input(false, { transform: booleanAttribute });
  /** The name would be cut beside the assistant: the assistant goes. Measured once, as it fades in (a tag shown again is drawn anew). */
  protected readonly tight = signal(false);

  constructor() {
    const host = inject(ElementRef).nativeElement as HTMLElement;
    afterNextRender(() => {
      const name = host.querySelector<HTMLElement>('.name');
      if (this.client() && name && name.scrollWidth > name.clientWidth) this.tight.set(true);
    });
  }
}
