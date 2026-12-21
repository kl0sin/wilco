import type {
  ForYou,
  ForYouAct,
  ForYouActKind,
  ForYouItem,
  IdeaHealth,
  PersonRef,
  StatusCategory,
} from '@wilco/contracts';
import { withMentions } from '@wilco/contracts';
import { httpsImage } from '../people/https-image.js';

// Folding the classified rows of the read into For you's items (design "The sentence on each row"'s data). Nothing here decides what reaches a person: every row given is shown; the read's SQL decided.

/** Rows per part (design call 18). */
export const FOR_YOU_CAP = 100;
/** Acts per row, the newest; `more` says there were others. */
const ACTS_CAP = 12;
/** A quote's length (design call 34). */
const QUOTE_MAX = 280;

/** One act shown, as the read selects it: the row's place (`part`, `n`), the act, and the row issue's own columns repeated on each act. */
export type ActRow = {
  row_id: string;
  part: 'needs' | 'follow';
  n: number | string;
  row_at: Date;
  row_opened: boolean;
  /** A mention that waits: true while it still does (rule (c)), false once answered or released; null for any other act. */
  pending: boolean | null;
  /** The status a mention with a move named. */
  moved_to: string | null;
  event_id: string;
  kind: ForYouActKind;
  at: Date;
  via_mcp: boolean;
  /** A customer's act in the portal. */
  via_portal: boolean;
  field_key: string | null;
  new_display: string | null;
  old_display: string | null;
  health: IdeaHealth | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_image: string | null;
  new_v: string | null;
  new_name: string | null;
  new_image: string | null;
  old_v: string | null;
  old_name: string | null;
  old_image: string | null;
  custom_name: string | null;
  comment_id: string | null;
  body: string | null;
  on_key: string;
  on_project_id: string;
  on_visibility: string;
  project_key: string;
  project_id: string;
  visibility: string;
  project_kind: string;
  key: string;
  title: string;
  type_name: string;
  type_icon: string;
  status_name: string;
  status_color: string;
  status_category: StatusCategory;
  /** A `late` act's target, from its event's meta. */
  late_target: 'reply' | 'solve' | null;
  /** A request's company mark (Customer Service design); null on a team issue. */
  customer: string | null;
  /** A customer's message on a done request: after it was solved or closed, or while its fix was on its way; null otherwise. */
  after: 'fixed' | 'solved' | 'closed' | null;
};

const person = (id: string | null, name: string | null, image: string | null): PersonRef | null =>
  id === null ? null : { id, name: name ?? '', image: httpsImage(image) };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function actOf(row: ActRow): ForYouAct {
  const act: ForYouAct = {
    kind: row.kind,
    actor: person(row.actor_id, row.actor_name, row.actor_image),
    viaMcp: row.via_mcp,
    ...(row.via_portal ? { viaPortal: true as const } : {}),
    at: row.at.toISOString(),
  };
  const next = person(row.new_v, row.new_name, row.new_image);
  switch (row.kind) {
    case 'moved':
      return { ...act, status: row.new_display ?? '' };
    case 'mentioned':
      return row.moved_to === null ? act : { ...act, status: row.moved_to };
    case 'took_off_you':
      return { ...act, person: next };
    case 'blocker_closed':
      return { ...act, blocker: { key: row.on_key } };
    case 'delivered':
      return { ...act, delivery: { key: row.on_key } };
    case 'late':
      return row.late_target === null ? act : { ...act, target: row.late_target };
    case 'commented':
      return row.after === null ? act : { ...act, after: row.after };
    case 'health':
    case 'updated':
      return row.health === null ? act : { ...act, health: row.health };
    case 'changed':
      if (row.field_key === 'assignee')
        return {
          ...act,
          field: 'assignee',
          value: next?.name ?? null,
          person: next ?? person(row.old_v, row.old_name, row.old_image),
        };
      if (row.field_key !== null && UUID.test(row.field_key))
        return { ...act, field: 'custom', value: row.custom_name };
      return { ...act, field: row.field_key ?? '', value: row.new_display, was: row.old_display };
    default:
      return act;
  }
}

// The ASCII punctuation the marks are made of, and that a backslash escapes (CommonMark 2.4): hidden from the marks' patterns as private-use characters, and given back at the end, so an escaped character, a code span and a name read as written.
const hide = (text: string) =>
  text.replace(/[!-/:-@[-`{-~]/g, (char) => String.fromCharCode(0xe000 + char.charCodeAt(0)));
const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', amp: '&' };
const shown = (text: string) =>
  text.replace(/[\ue021-\ue07e]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xe000));

/** A comment's words as plain text: a leading mention of the reader (`me`) dropped, Markdown marks and escapes dropped (an escaped character is itself, code is as written), a mention as "@" and the person's current name from `names` (the readers of the row's project, as the issue draws them), or its stored words for a person who has left, been disabled or no longer reads it (For you design, "The sentence on each row"); at most 280 characters, cut at a word with "…". */
export function quoteOf(
  markdown: string,
  me?: string,
  names: ReadonlyMap<string, string> = new Map(),
): string {
  const kept = me ? markdown.replace(leadingMention(me), '') : markdown;
  const text = withMentions(kept, (id, label) => `@${hide(names.get(id) ?? label)}`)
    .replace(/```[^\n]*\n?/g, ' ')
    // A code span as its text, an escaped character as itself, a backslash's line break as a space.
    .replace(
      /(`+)([\s\S]*?)\1|\\([!-/:-@[-`{-~])|\\\n/g,
      (_, _ticks, code?: string, char?: string) => hide(code ?? char ?? ' '),
    )
    // The editor writes & < > outside code as entities (tiptap's encodeHtmlEntities): each as its character, hidden like an escaped one; one pass, so "&amp;lt;" reads "&lt;" (review 2026-12-18).
    .replace(
      /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(lt|gt|quot|amp));/g,
      (entity, dec?: string, hex?: string, name?: string) => {
        const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
        if (name) return hide(ENTITIES[name]!);
        return code > 0 && code <= 0x10ffff ? hide(String.fromCodePoint(code)) : entity;
      },
    )
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\W)[*_](\S[^*_]*?)[*_](?=\W|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
  const said = shown(text);
  if (said.length <= QUOTE_MAX) return said;
  const cut = said.slice(0, QUOTE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// The reader's own mention at the very start of a comment ("@Anna K. can you…"), with what follows it up to the words.
const leadingMention = (me: string) =>
  new RegExp(String.raw`^\s*\[@(?:[^\\\[\]\n]|\\[\\\[\]])+\]\(mention:user\/${me}\)[\s,:]*`);

/** The current names of the people a row's quotes mention, by the row's project id, then the person's id: only the project's readers now. */
export type MentionNames = ReadonlyMap<string, ReadonlyMap<string, string>>;

function itemOf(rows: ActRow[], me: string, names: MentionNames): ForYouItem {
  const first = rows[0] as ActRow;
  const shown = rows.slice(-ACTS_CAP);
  const said = [...rows].reverse().find((row) => row.comment_id !== null && row.body);
  // The newest mention still waiting on the person.
  const ask = [...rows].reverse().find((row) => row.pending === true);
  const by = ask && person(ask.actor_id, ask.actor_name, ask.actor_image);
  return {
    issue: {
      key: first.key,
      title: first.title,
      kind: first.project_kind === 'ideas' ? 'idea' : 'issue',
      type: { name: first.type_name, icon: first.type_icon },
      status: {
        name: first.status_name,
        color: first.status_color,
        category: first.status_category,
      },
      projectKey: first.project_key,
      customer: first.customer,
    },
    at: first.row_at.toISOString(),
    opened: first.row_opened,
    waits:
      ask && by && ask.comment_id
        ? { since: ask.at.toISOString(), by, commentId: ask.comment_id }
        : null,
    acts: shown.map(actOf),
    more: rows.length > shown.length,
    quote:
      said?.comment_id && said.body
        ? { commentId: said.comment_id, text: quoteOf(said.body, me, names.get(said.project_id)) }
        : null,
  };
}

/** The rows of the read, in its order (part, the row's place, the act's time), folded into the two parts. Rows placed past `cap` say only that older moves exist; with `cap` null nothing is past it. */
export function fold(
  rows: readonly ActRow[],
  cap: number | null,
  me: string,
  names: MentionNames = new Map(),
): Omit<ForYou, 'readAt' | 'look'> {
  const groups = new Map<string, ActRow[]>();
  for (const row of rows) {
    const group = groups.get(row.row_id);
    if (group) group.push(row);
    else groups.set(row.row_id, [row]);
  }
  const answer: Omit<ForYou, 'readAt' | 'look'> = {
    needs: [],
    follow: [],
    older: { needs: false, follow: false },
  };
  for (const group of groups.values()) {
    const first = group[0] as ActRow;
    if (cap !== null && Number(first.n) > cap) answer.older[first.part] = true;
    else answer[first.part].push(itemOf(group, me, names));
  }
  return answer;
}
