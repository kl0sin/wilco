import { Component, inject } from '@angular/core';
import { SessionStore } from '../session/session.store';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { Mark } from '../ui/atoms/mark';

/** The connect empty state's drawing (connect-empty mockup): the person's face, the wilco mark and an assistant's tile, joined by a dotted line whose second half is orange and runs three times, then stands still (still from the start under reduced motion). Decorative: the heading and the lead say it. */
@Component({
  selector: 'app-assistant-art',
  imports: [Face, Mark, Icon],
  host: { 'aria-hidden': 'true' },
  template: `
    @if (person(); as person) {
      <app-face [person]="person" [size]="40" decorative />
    }
    <span class="line"></span>
    <app-mark [size]="40" />
    <span class="line lit"></span>
    <span class="bot"><app-icon name="terminal" [size]="16" /></span>
  `,
  styles: `
    :host {
      --art-size: 40px;
      --art-line-length: 44px;
      --art-line-thickness: 2px;
      --art-dot: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-10);
    }
    /* The line clips its dots; the dots are a strip two periods longer that slides by transform alone (motion.css, wl-flow). */
    .line {
      --art-line: var(--control-ring);
      --flow-shift: calc(2 * var(--art-dot));
      position: relative;
      overflow: hidden;
      inline-size: var(--art-line-length);
      block-size: var(--art-line-thickness);
    }
    .line::before {
      content: '';
      position: absolute;
      inset-block: 0;
      left: calc(-1 * var(--flow-shift));
      inline-size: calc(100% + var(--flow-shift));
      background-image: linear-gradient(90deg, var(--art-line) 50%, transparent 50%);
      background-size: var(--art-dot) 100%;
    }
    .lit {
      --art-line: var(--accent);
    }
    .lit::before {
      animation: wl-flow var(--dur-flow) linear 3;
    }
    .bot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--art-size);
      block-size: var(--art-size);
      border-radius: var(--radius-lg);
      background: var(--ink);
      box-shadow: var(--ring-ink);
      color: var(--on-ink);
    }
    @media (prefers-reduced-motion: reduce) {
      .lit::before {
        animation: none;
      }
    }
  `,
})
export class AssistantArt {
  protected readonly person = inject(SessionStore).person;
}
