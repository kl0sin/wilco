import { Component, ElementRef, computed, inject, input } from '@angular/core';
import type { IdeaRow } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { Health } from '../ui/atoms/health';
import { NOW } from '../ui/format/now';
import { dayWords } from './idea-words';

/**
 * THE SEAM of Status updates (ideas design, "The web: the idea's page"; plan task 4.3): the body of the section's one card on an idea's page. Delivery 4's first half draws the design's read-only state here: the latest update as the row shows it (the health in the stream's 132 px column, the face, the name, the day, "edited", the sentence as plain text, "Set to At risk" for a health alone), or "No update yet.". Task 4.3 replaces this component's body with the composer as the card's first row and the stream from `GET /issues/:key/updates`, keeping its selector, its inputs and `focusComposer()`, so `IdeaBody` and the header's "Post an update" need no change.
 *
 * Inputs: `key`, the idea's key (the stream's address); `latest`, the idea's newest live update as `GET /ideas/:key` answers it (null for none); `mayPost`, whether this person may post one now (on the board, and the idea not done).
 */
@Component({
  selector: 'app-update-stream',
  imports: [Face, Health],
  host: { tabindex: '-1' },
  template: `
    @if (latest(); as update) {
      <div class="entry">
        <span class="health"><app-health [health]="update.health" /></span>
        <div class="said">
          <p class="head">
            <app-face [person]="update.author" [size]="20" decorative />
            <span class="who">{{ update.author.name }}</span>
            <span class="day">{{ day() }}</span>
            @if (update.editedAt) {
              <span class="edited" i18n>edited</span>
            }
          </p>
          <p class="say" [class.bare]="!update.body">{{ update.body || bare() }}</p>
        </div>
      </div>
    } @else {
      <p class="none" i18n>No update yet.</p>
    }
  `,
  styles: `
    /* The prototype's .ups li: the health in a 132 px column, then who and when over the sentence. */
    :host {
      --health-column: calc(var(--space-32) * 4 + var(--space-4));
      --say-line: calc(var(--lh-body) + var(--space-2));
      display: block;
      padding: var(--space-16) var(--space-24) var(--space-16) var(--space-20);
    }
    :host:focus {
      outline: none;
    }
    .entry {
      display: grid;
      grid-template-columns: var(--health-column) minmax(0, 1fr);
      align-items: start;
    }
    .health {
      display: flex;
      min-block-size: var(--control-tag);
      font-size: var(--fs-small);
    }
    .head {
      display: flex;
      align-items: center;
      gap: calc(var(--space-14) / 2);
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--control-tag);
      color: var(--text3);
    }
    .who {
      font-weight: var(--fw-ui);
      color: var(--text2);
    }
    .say,
    .none {
      margin: var(--space-4) 0 0;
      font-size: var(--fs-body);
      line-height: var(--say-line);
      color: var(--text);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .bare,
    .none {
      color: var(--text3);
    }
    .none {
      margin: 0;
    }
    @media (width < 640px) {
      :host {
        padding-inline: var(--space-16);
      }
      .entry {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-4);
      }
    }
  `,
})
export class UpdateStream {
  readonly key = input.required<string>();
  readonly latest = input.required<IdeaRow['latestUpdate']>();
  readonly mayPost = input(false);
  private readonly now = inject(NOW);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly day = computed(() => {
    const update = this.latest();
    return update ? dayWords(update.occurredAt, this.now()) : '';
  });
  protected readonly bare = computed(() => {
    const health = this.latest()?.health;
    return health ? $localize`Set to ${HEALTH_WORDS[health]()}:health:` : '';
  });

  /** "Post an update" and "Post the first update" land here: the composer's field once task 4.3 draws it; until then the card itself, brought into view. */
  focusComposer(): void {
    this.host.scrollIntoView({ block: 'center' });
    this.host.focus({ preventScroll: true });
  }
}

/** The healths' names, the same messages the row and the health part say. */
export const HEALTH_WORDS = {
  on_track: () => $localize`On track`,
  at_risk: () => $localize`At risk`,
  off_track: () => $localize`Off track`,
} as const;
