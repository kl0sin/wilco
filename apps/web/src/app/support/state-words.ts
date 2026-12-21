import { Component, computed, input } from '@angular/core';
import type { PortalState } from '@wilco/contracts';

/** A request's state in the customer's words (Customer Service design, "The state in words"), never a workflow's status names. */
export function stateWords(state: PortalState): string {
  switch (state) {
    case 'fixed':
      return $localize`Fixed, on its way`;
    case 'solved':
      return $localize`Solved`;
    case 'closed':
      return $localize`Closed`;
    case 'team_replied':
      return $localize`The team replied`;
    case 'with_team':
      return $localize`With the team`;
  }
}

/** A finished request: solved or closed. */
export const finished = (state: PortalState): boolean => state === 'solved' || state === 'closed';

/** The state in words with its glyph in the status glyphs' language (customer-service prototype): the team replied a ring with a dot, in ink and the words bold, as the one to read; with the team a wedge; fixed, on its way a ring with its tick in the done colour (done for the team, not yet with the customer; cs-loops prototype); solved a disc with a tick; closed a grey disc with a bar. Never orange. */
@Component({
  selector: 'app-state-words',
  host: { '[class]': 'state()' },
  template: `
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
      @switch (state()) {
        @case ('solved') {
          <circle cx="7" cy="7" r="6.15" class="fill"></circle>
          <path d="M4.4 7.1 6.2 8.9 9.6 5.3" class="mark"></path>
        }
        @case ('closed') {
          <circle cx="7" cy="7" r="6.15" class="fill"></circle>
          <path d="M4.5 7h5" class="mark"></path>
        }
        @case ('fixed') {
          <circle cx="7" cy="7" r="5.6" class="ring"></circle>
          <path d="M4.6 7.1 6.3 8.8 9.5 5.4" class="tick"></path>
        }
        @case ('with_team') {
          <circle cx="7" cy="7" r="5.4" class="ring"></circle>
          <path d="M7 3.2A3.8 3.8 0 0 1 10.8 7H7Z" class="fill"></path>
        }
        @default {
          <circle cx="7" cy="7" r="5.4" class="ring"></circle>
          <circle cx="7" cy="7" r="2.2" class="fill"></circle>
        }
      }
    </svg>
    {{ words() }}
  `,
  styles: `
    :host {
      --glyph: var(--text);
      --glyph-line: 1.5;
      --glyph-mark: 1.6;
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      white-space: nowrap;
    }
    :host(.team_replied) {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    :host(.with_team) {
      --glyph: var(--st-progress);
    }
    :host(.solved),
    :host(.fixed) {
      --glyph: var(--st-done);
    }
    :host(.closed) {
      --glyph: var(--st-closed);
    }
    svg {
      flex: none;
    }
    .fill {
      fill: var(--glyph);
    }
    .ring {
      fill: none;
      stroke: var(--glyph);
      stroke-width: var(--glyph-line);
    }
    .tick {
      fill: none;
      stroke: var(--glyph);
      stroke-width: var(--glyph-mark);
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .mark {
      fill: none;
      stroke: var(--card);
      stroke-width: var(--glyph-mark);
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
})
export class StateWords {
  readonly state = input.required<PortalState>();
  protected readonly words = computed(() => stateWords(this.state()));
}

/** A sentence's end: a name that ends in its own full stop ("Ola S.") keeps just that one. */
export const stopped = (words: string): string => (words.endsWith('.') ? words : `${words}.`);
