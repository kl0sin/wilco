import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, input } from '@angular/core';
import type { HistoryChange, HistoryEntry, PersonRef, Size, Status, Via } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusLabel } from '../ui/atoms/status-label';

const VIA: Record<Via, string> = {
  web: $localize`web`,
  api: $localize`API`,
  mcp: $localize`over MCP`,
  email: $localize`by email`,
  form: $localize`through the form`,
  automation: $localize`automation`,
  import: $localize`imported`,
};

/** The issue's history (issue-c frames 01, 07 and 08): one row per save with the actor's face, the first change as a sentence followed by its channel, the other changes of the same save under it, the notes after them, and the time in its own column (under the sentence below 640). */
@Component({
  selector: 'app-activity-list',
  imports: [DatePipe, NgTemplateOutlet, Face, PersonLabel, PriorityLabel, SizeChip, StatusLabel],
  templateUrl: './activity-list.html',
  styles: `
    :host {
      --activity-rule: 1px; /* the inset divider between rows */
      --activity-inset: var(--space-20);
      --activity-value-gap: 5px; /* a glyph or face and its name inside a sentence, as drawn */
      display: block;
    }
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      position: relative;
      display: grid;
      grid-template-columns: var(--space-24) minmax(0, 1fr) auto;
      column-gap: var(--space-12);
      padding: var(--space-14) var(--activity-inset);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    li + li::before {
      content: '';
      position: absolute;
      inset-block-start: 0;
      inset-inline: var(--activity-inset);
      block-size: var(--activity-rule);
      background: var(--hairline2);
    }
    /* The actor's face, ringed by its edge as on the cards, set a little above the line. */
    .face {
      display: flex;
      align-self: start;
      inline-size: max-content;
      margin-block-start: calc(-1 * var(--space-2));
      border-radius: var(--radius-round);
      box-shadow: var(--ring-edge);
    }
    /* The System's rule face is a rounded square (face.ts), and its ring follows it. */
    .face.rule {
      border-radius: 26%;
    }
    .body {
      min-inline-size: 0;
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    .first,
    p.line {
      margin: 0;
    }
    p + p {
      margin-block-start: var(--space-4);
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .value {
      --value-label-gap: var(--activity-value-gap);
      --value-label-white-space: normal; /* a long name wraps in the sentence instead of being cut */
      --value-label-display: inline; /* the channel after a status or a name stays on its line */
      font-weight: var(--fw-ui);
      color: var(--text);
    }
    /* A chip sits in the line of text as the text does. */
    app-size-chip {
      vertical-align: top;
    }
    .via {
      margin-inline-start: var(--space-4);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    time {
      align-self: start;
      padding-block-start: var(--space-2);
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
      white-space: nowrap;
    }
    blockquote {
      margin: var(--space-8) 0 var(--space-2);
      padding: var(--space-10) var(--space-14);
      border-radius: var(--radius-md);
      background: var(--canvas);
      color: var(--text);
    }
    /* Narrow: the time goes under the sentence, in the body's column. */
    @media (width < 640px) {
      :host {
        --activity-inset: var(--space-16);
      }
      li {
        grid-template-columns: var(--space-24) minmax(0, 1fr);
      }
      time {
        grid-column: 2;
        padding-block-start: var(--space-6);
      }
    }
  `,
})
export class ActivityList {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  protected readonly system = {
    id: '00000000-0000-0000-0000-000000000000',
    name: $localize`System`,
    image: null,
  };
  protected readonly via = VIA;

  protected color(id: string | null): string {
    return this.statuses().find((status) => status.id === id)?.color ?? 'st-todo';
  }

  /** A person the history names by id and name; their face comes from the id, as everywhere else. The entry's actor is the one person the history also sends a photo for, so the same person looks the same in one row. */
  protected person(id: string | null, name: string | null, entry: HistoryEntry): PersonRef {
    if (entry.actor && entry.actor.id === id) return entry.actor;
    return { id: id ?? '', name: name ?? '', image: null };
  }

  /** History holds a size as its letters. */
  protected size(value: string | null): Size {
    return (value ?? '') as Size;
  }

  protected rest(changes: HistoryChange[]): HistoryChange[] {
    return changes.slice(1);
  }

  /** The notes of a save, after its changes (frame 07). */
  protected notes(changes: HistoryChange[]): string[] {
    return changes.flatMap((change) => (change.note ? [change.note] : []));
  }
}
