import { Component, computed, input } from '@angular/core';
import type { IdeaHealth } from '@wilco/contracts';
import { Dial } from './dial';
import { StatusGlyph } from './status-glyph';

/** What the health part draws: an idea's newest health, a done idea's end, or nothing posted yet (null). */
export type HealthMark = IdeaHealth | 'shipped' | 'not_doing' | null;

const WORDS: Record<IdeaHealth | 'shipped' | 'not_doing', () => string> = {
  on_track: () => $localize`On track`,
  at_risk: () => $localize`At risk`,
  off_track: () => $localize`Off track`,
  shipped: () => $localize`Shipped`,
  not_doing: () => $localize`Not doing`,
};

/** An idea's health, the one part the list, the idea's page, Details and Briefing draw it with (ideas design, "The web: the list"): the dial (`app-dial`) and the word on one line that never wraps. On track is quiet (`--text2`, 500); At risk (`--chip-warn`) and Off track (`--danger-text`) stand out by the dial, the word and the weight alone (600), never by a tint. A shipped idea shows the done status's dial, a declined one the closed status's, as their stage shows elsewhere; with no update, "No update yet" in `--text3` and no dial, starting where the dial would. Its size is the text around it. The dial is hidden from screen readers: the word says the health. */
@Component({
  selector: 'app-health',
  imports: [Dial, StatusGlyph],
  host: { '[attr.data-health]': 'health() ?? "none"' },
  template: `
    @switch (health()) {
      @case ('on_track') {
        <app-dial look="on" />
      }
      @case ('at_risk') {
        <app-dial look="risk" />
      }
      @case ('off_track') {
        <app-dial look="off" />
      }
      @case ('shipped') {
        <app-status-glyph color="st-done" />
      }
      @case ('not_doing') {
        <app-status-glyph color="st-closed" />
      }
    }
    <span>{{ word() }}</span>
  `,
  styles: `
    /* The prototype's .hl: the dial and the word 7 px apart. */
    :host {
      --health-gap: calc(var(--space-14) / 2);
      display: inline-flex;
      align-items: center;
      gap: var(--health-gap);
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
      color: var(--text2);
      font-weight: var(--fw-medium);
    }
    :host([data-health='at_risk']) {
      color: var(--chip-warn);
      font-weight: var(--fw-semibold);
    }
    :host([data-health='off_track']) {
      color: var(--danger-text);
      font-weight: var(--fw-semibold);
    }
    /* Words where there is no health: as quiet as the prototype's (450 and 500). */
    :host([data-health='none']) {
      color: var(--text3);
      font-weight: calc((var(--fw-regular) + var(--fw-medium)) / 2);
    }
    :host([data-health='not_doing']) {
      color: var(--text3);
    }
    app-status-glyph {
      flex-shrink: 0;
    }
    span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  `,
})
export class Health {
  readonly health = input.required<HealthMark>();
  protected readonly word = computed(() => {
    const health = this.health();
    return health === null ? $localize`No update yet` : WORDS[health]();
  });
}
