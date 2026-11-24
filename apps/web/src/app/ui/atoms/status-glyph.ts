import { Component, computed, input } from '@angular/core';
import type { StatusColour } from '@wilco/contracts';

/** Each palette token named by how its dial looks, so a colour is never told by colour alone (plan M7 decision 37, the settings-controls mockup's words, with the dial of the shell redesign). */
export const STATUS_LOOK_NAMES: Readonly<Record<StatusColour, string>> = {
  'st-todo': $localize`Grey dashed ring`,
  'st-reopened': $localize`Red ring`,
  'st-progress': $localize`Amber`,
  'st-review': $localize`Blue`,
  'st-readyqa': $localize`Pink`,
  'st-inqa': $localize`Teal`,
  'st-done': $localize`Green check`,
  'st-closed': $localize`Grey cross`,
};

/** The palette in its category's order (contracts' STATUS_COLOURS_BY_CATEGORY, decision 14, copied here so the atom imports no schema): a status's token says its category and how far along the category it is. */
const BY_CATEGORY: Readonly<Record<'todo' | 'in_progress' | 'done', readonly string[]>> = {
  todo: ['st-todo', 'st-reopened'],
  in_progress: ['st-progress', 'st-review', 'st-readyqa', 'st-inqa'],
  done: ['st-done', 'st-closed'],
};

/** How full the dial of each in-progress step is: a quarter, a half, three quarters, seven eighths (d-beacon-signal README: In QA needed a step between three quarters and the check). */
const FILL = [0.25, 0.5, 0.75, 0.875];

export interface DialLook {
  /** `dashed` and `ring` are to do (a reopened issue's ring holds a dot), `wedge` in progress, `disc` done. */
  readonly shape: 'dashed' | 'dot' | 'wedge' | 'disc';
  /** The status's place in its category, from 0. */
  readonly step: number;
  /** The filled part of an in-progress dial, as an SVG path from the top, clockwise. */
  readonly wedge: string | null;
}

/** The dial of a status (design 2026-11-23, "the status dial"), one pure function of its palette token, so a status looks the same on every screen: its category gives the shape (an empty ring for to do, a filling disc for in progress, a full disc with a check or a cross for done) and its place among the category's tokens how far along it is. An unknown token is the first to-do. */
export function dialLook(token: string): DialLook {
  for (const [category, tokens] of Object.entries(BY_CATEGORY)) {
    const step = tokens.indexOf(token);
    if (step === -1) continue;
    if (category === 'todo') return { shape: step === 0 ? 'dashed' : 'dot', step, wedge: null };
    if (category === 'done') return { shape: 'disc', step, wedge: null };
    return { shape: 'wedge', step, wedge: wedge(FILL[step] ?? 0.5) };
  }
  return { shape: 'dashed', step: 0, wedge: null };
}

/** A pie slice of the inner disc (radius 3.6 about 7,7), from 12 o'clock clockwise. */
function wedge(fraction: number): string {
  const angle = 2 * Math.PI * fraction;
  const x = (7 + 3.6 * Math.sin(angle)).toFixed(2);
  const y = (7 - 3.6 * Math.cos(angle)).toFixed(2);
  return `M7 7V3.4A3.6 3.6 0 ${fraction > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

/** The status dial, drawn from the status's palette token (`dialLook`), in that token's colour; hidden from screen readers: the name beside it says the status. */
@Component({
  selector: 'app-status-glyph',
  templateUrl: './status-glyph.html',
  styles: `
    :host {
      display: inline-flex;
    }
    svg {
      flex-shrink: 0;
    }
    .mark {
      stroke: var(--card);
    }
  `,
})
export class StatusGlyph {
  readonly color = input.required<string>();
  protected readonly look = computed(() => dialLook(this.color()));
  /** The token drawn: the one given when the palette knows it, else the first to-do. */
  protected readonly drawn = computed(() =>
    Object.values(BY_CATEGORY).some((tokens) => tokens.includes(this.color()))
      ? this.color()
      : 'st-todo',
  );
  protected readonly colour = computed(() => `var(--${this.drawn()})`);
}
