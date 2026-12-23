import { NgTemplateOutlet } from '@angular/common';
import { DatePipe } from '../ui/format/date';
import { Component, LOCALE_ID, computed, inject, input, output, viewChildren } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  ActivityItem,
  HistoryChange,
  HistoryEntry,
  IdeaHealth,
  PersonRef,
  ProjectField,
  Size,
  Status,
} from '@wilco/contracts';
import { CustomerFace } from '../ui/atoms/customer-face';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { Mark } from '../ui/atoms/mark';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusLabel } from '../ui/atoms/status-label';
import { foldOrderMoves } from './activity-fold';
import { CommentEntry } from './comment-entry';
import { dateWords } from './custom-value';
import { COLOUR_NAMES } from './epic-words';
import { namesWords } from './request-line';
import { VIA } from './via';

export { VIA } from './via';

/** What the comment rows need to offer writing (comments plan Task 3.8, decision 27): who reads, whether they may work in the project and are its Admin, the one open edit with its state, and the comment whose delete is on its way. */
export interface CommentWriting {
  me: string | null;
  mayWork: boolean;
  /** A comment's "⋯" is drawn (its Copy link even for a Viewer); false on an idea's page for a person who may not change it. Drawn when absent. */
  menus?: boolean;
  admin: boolean;
  editing: string | null;
  editText: string;
  editBusy: boolean;
  editStatus: string | null;
  editReadOnly: boolean;
  editRestored: boolean;
  /** The comments whose edit draft Escape closed, each waiting for its Edit ("Draft kept"). */
  kept?: readonly string[];
  /** The comment whose mention of the person still waits (For you's rule (c)): "Nothing to answer" beside it. */
  waiting?: string | null;
  deleting: string | null;
}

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

/** A place in the order as history froze it in English (`after FLT-512`, `before FLT-530`, `top of the backlog`, `bottom of Sprint 15`: the API's rank words, plan decision 6), read back so the sentence is translated; a shape it does not know is shown as it is (`raw`). `list` null is the backlog. */
export type OrderPlace =
  | { kind: 'after' | 'before'; key: string }
  | { kind: 'top' | 'bottom'; list: string | null }
  | { kind: 'raw'; words: string }
  | { kind: 'none' };

const NEXT_TO = /^(after|before) ([A-Z][A-Z0-9]{1,9}-[1-9][0-9]*)$/;
const LIST_END = /^(top|bottom) of (.+)$/s;

export function orderPlace(display: string | null): OrderPlace {
  if (display === null) return { kind: 'none' };
  const next = NEXT_TO.exec(display);
  if (next) return { kind: next[1] as 'after' | 'before', key: next[2] ?? '' };
  const end = LIST_END.exec(display);
  if (end) {
    const list = end[2] ?? '';
    return { kind: end[1] as 'top' | 'bottom', list: list === 'the backlog' ? null : list };
  }
  return { kind: 'raw', words: display };
}

/** A field id: the history field of a custom value (decision 23); the built-in fields are words. */
const FIELD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The issue's history (issue-c frames 01, 07 and 08; custom values, plan M7 Task 25: "set Customer to Northwind", "changed Due from 12 Dec 2026 to 19 Dec 2026", "cleared Reviewer"; the order and sprints, plan P2A Task 15 and sprint frame 18: "moved this to Sprint 15", "moved this in the order, after FLT-512", the system's entries as "wilco" with its mark): one row per save with the actor's face, the first change as a sentence followed by its channel, the other changes of the same save under it, the notes after them, and the time in its own column (under the sentence below 640). Runs of order moves by one person fold into their last (`foldOrderMoves`). */
@Component({
  selector: 'app-activity-list',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    CustomerFace,
    EpicTag,
    Face,
    IssueKey,
    LinkDirective,
    Mark,
    PersonLabel,
    PriorityLabel,
    RouterLink,
    SizeChip,
    StatusLabel,
    CommentEntry,
  ],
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
    /* wilco's own changes carry its mark in ink, and a customer's their dashed face, without the faces' edge ring (sprint frame 18). */
    .face.mark,
    .face.customer {
      box-shadow: none;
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
    /* The other end of a link ("linked this issue: blocked by DSP-212"): the key as the order sentence draws one, on the sentence's line; no underline, and under the pointer the --canvas fill a list row takes (list.css), its padding outside the sentence's spaces so the fill never touches the words beside it. A link inside a sentence is the 24 px target's own exception (WCAG 2.5.8). */
    .key-link {
      padding-inline: var(--space-2);
      border-radius: var(--radius-sm);
      text-decoration: none;
      transition: var(--transition-colors);
    }
    @media (hover: hover) {
      .key-link:hover {
        background: var(--canvas);
      }
    }
    /* A key in a sentence ("after FLT-512") is never broken inside, though the body breaks long words anywhere (sprint frame 18). */
    a.value,
    app-issue-key {
      white-space: nowrap;
    }
    /* A chip or an epic's tag sits in the line of text as the text does. */
    app-size-chip,
    app-epic-tag {
      vertical-align: top;
    }
    /* A tag is as tall as the sentence's line: its margin under it grows the line it is on (the tag still level with the words), so a sentence wrapped between two tags keeps them 4 px apart. Never broken inside; a name longer than the line is cut. */
    app-epic-tag {
      margin-block-end: var(--space-4);
    }
    /* "from" or "to" with the epic after it, on one line ("to [Driver app works offline…]"): the tag gives way, its name cut, so the word never stands alone. */
    .pair {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-4);
      max-inline-size: 100%;
      white-space: nowrap;
    }
    .pair > * {
      min-inline-size: 0;
    }
    .via {
      margin-inline-start: var(--space-4);
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    /* A code rule's small print: its name links to the rules, the pull request out to GitHub; the links keep the quiet ink, underlined. */
    .rule a {
      /* Inline, its box grown to a 24 px target (WCAG 2.5.8) without growing the line. */
      --rule-link-pad: calc((var(--space-24) - 1em) / 2);
      padding: var(--rule-link-pad) var(--space-2);
      margin-inline: calc(var(--space-2) * -1);
      color: inherit;
      text-decoration: underline;
      text-underline-offset: var(--space-2);
    }
    /* The pull request number and the login stay whole ("maja-w", never "maja- / w"). */
    .rule .pr,
    .rule .login {
      white-space: nowrap;
    }
    /* The rule's name and the dot after it keep together where they fit on a line ("Merged into main ·", never "Merged into / main"); longer than the line (a 100-character branch pattern), the name wraps inside itself and the dot stays at its end. */
    .rule .name {
      display: inline-block;
      max-inline-size: 100%;
    }
    .put-back {
      margin: var(--space-4) 0 0;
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
  /** The stream, newest first: changes and comments (comments plan Task 2.6). */
  readonly items = input.required<ActivityItem[]>();
  /** The absolute address of a comment, for its time link and Copy link. */
  readonly link = input<(id: string) => string>((id) => `#comment-${id}`);
  /** Copy link's answer, for the page's toast. */
  readonly copied = output<boolean>();
  /** A plain click on a comment's time link: the page sets the address and lands. */
  readonly follow = output<string>();
  /** Writing on the rows; none: the rows only read (delivery 2's samples). */
  readonly writing = input<CommentWriting | null>(null);
  /** Edit or Delete… chosen on a comment, with its id. */
  readonly edit = output<string>();
  readonly remove = output<string>();
  /** The open edit: what is typed, Save (or Ctrl/⌘+Enter), Cancel (or Close), Escape. */
  readonly editTyped = output<string>();
  readonly editSave = output();
  readonly editCancel = output();
  readonly editEscape = output();
  /** "Nothing to answer" beside the waiting comment. */
  readonly nothingToAnswer = output<string>();
  /** The project's key, for a code rule's link to its settings. */
  readonly project = input('');
  /** The request of the one entry that offers "Put back": a code rule's move that is still the issue's newest status change, for a reader who may move the issue (code rules design, decision 6). */
  readonly undoable = input<string | null>(null);
  readonly putBack = output<string>();
  private readonly entries = viewChildren(CommentEntry);
  readonly statuses = input.required<Status[]>();
  /** The project's custom fields, for the type of a value a change names (a date, a text); a field it no longer shows is worded as history froze it. */
  readonly fields = input<readonly ProjectField[]>([]);
  private readonly locale = inject(LOCALE_ID);
  /** What an entry without a person is called: wilco wrote it (a sprint that ended, plan decision 34). */
  protected readonly system = $localize`wilco`;
  protected readonly via = VIA;
  /** "Lena P. and Kasia W.": who got a told row's email. */
  protected readonly names = namesWords;
  /** The three healths' names (Ideas design, "Status updates"), fixed. */
  protected readonly healthName: Readonly<Record<IdeaHealth, string>> = {
    on_track: $localize`On track`,
    at_risk: $localize`At risk`,
    off_track: $localize`Off track`,
  };
  /** The entries as shown: order moves folded (plan decision 40), and the place of a board move that also changed the status left out, since "moved this from Reopened to Code review" says it (P2B plan decision 12). */
  protected readonly shown = computed(() =>
    foldOrderMoves(this.items()).map((entry) =>
      entry.type === 'change' && entry.changes.some((change) => change.kind === 'transitioned')
        ? { ...entry, changes: entry.changes.filter((change) => change.field !== 'rank') }
        : entry,
    ),
  );
  protected readonly place = orderPlace;

  /** The row of a comment, for the page's focus. */
  entry(id: string): CommentEntry | undefined {
    return this.entries().find((each) => each.comment().id === id);
  }

  /** A row's identity across reloads: a comment by its id, a change by its request and time (the store's `entryKey`). */
  protected key(item: ActivityItem): string {
    return item.type === 'comment' ? item.id : `${item.requestId} ${item.occurredAt}`;
  }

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

  /** An epic's colour by its name, as history holds it ("violet"); null for none or a name it does not know. */
  protected colour(name: string | null): string | null {
    return name === null ? null : (COLOUR_NAMES[name] ?? null);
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
