import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, LOCALE_ID, inject, input } from '@angular/core';
import type {
  HistoryChange,
  HistoryEntry,
  PersonRef,
  ProjectField,
  Size,
  Status,
  Via,
} from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusLabel } from '../ui/atoms/status-label';
import { dateWords } from './custom-value';

const VIA: Record<Via, string> = {
  web: $localize`web`,
  api: $localize`API`,
  mcp: $localize`over MCP`,
  email: $localize`by email`,
  form: $localize`through the form`,
  automation: $localize`automation`,
  import: $localize`imported`,
};

/** One side of a custom value change: a person, or the words history froze (a date as `d MMM y`, a text quoted). */
interface CustomSide {
  person: PersonRef | null;
  words: string;
}

/** A custom field change, worded (plan M7 Task 25): `touched` when history keeps no words for it (a checkbox). */
interface CustomChange {
  name: string;
  verb: 'set' | 'changed' | 'cleared' | 'touched';
  old: CustomSide | null;
  next: CustomSide | null;
}

/** A field id: the history field of a custom value (decision 23); the built-in fields are words. */
const FIELD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The issue's history (issue-c frames 01, 07 and 08; custom values, plan M7 Task 25: "set Customer to Northwind", "changed Due from 12 Dec 2026 to 19 Dec 2026", "cleared Reviewer"): one row per save with the actor's face, the first change as a sentence followed by its channel, the other changes of the same save under it, the notes after them, and the time in its own column (under the sentence below 640). */
@Component({
  selector: 'app-activity-list',
  imports: [DatePipe, NgTemplateOutlet, Face, PersonLabel, PriorityLabel, SizeChip, StatusLabel],
  templateUrl: './activity-list.html',
  styles: `
    /* The rows, their dividers and the time column are the shared .wl-entries (ui/molecules/entries.css). */
    :host {
      --activity-value-gap: 5px; /* a glyph or face and its name inside a sentence, as drawn */
      display: block;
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
    blockquote {
      margin: var(--space-8) 0 var(--space-2);
      padding: var(--space-10) var(--space-14);
      border-radius: var(--radius-md);
      background: var(--canvas);
      color: var(--text);
    }
  `,
})
export class ActivityList {
  readonly entries = input.required<HistoryEntry[]>();
  readonly statuses = input.required<Status[]>();
  /** The project's custom fields, for the type of a value a change names (a date, a text); a field it no longer shows is worded as history froze it. */
  readonly fields = input<readonly ProjectField[]>([]);
  private readonly locale = inject(LOCALE_ID);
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

  /** A change of a custom value as a sentence's parts, or null for a change of anything else. "a field" when the field has no name any more. */
  protected custom(change: HistoryChange, entry: HistoryEntry): CustomChange | null {
    if (change.fieldName === undefined && !FIELD_ID.test(change.field ?? '')) return null;
    const name = change.fieldName ?? $localize`a field`;
    const type = this.fields().find((field) => field.id === change.field)?.type;
    const side = (id: string | null, display: string | null): CustomSide | null => {
      if (id !== null) return { person: this.person(id, display, entry), words: display ?? '' };
      if (display === null) return null;
      if (type === 'date') return { person: null, words: dateWords(display, this.locale) };
      if (type === 'text') return { person: null, words: $localize`“${display}:value:”` };
      return { person: null, words: display };
    };
    const old = side(change.oldId, change.oldDisplay);
    const next = side(change.newId, change.newDisplay);
    const verb = !old && !next ? 'touched' : !old ? 'set' : !next ? 'cleared' : 'changed';
    return { name, verb, old, next };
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
