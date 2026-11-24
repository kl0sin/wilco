import type { Editor, JSONContent } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Marked, type Token, type Tokens } from 'marked';
import { SAFE_HREF, withSoftBreaks } from './description-schema';

/**
 * Loading a description into the editor and writing it back (docs/superpowers/specs/2026-11-24-wilco-description-editor-design.md). What a person did not touch is written back byte for byte, line endings included: every top-level block keeps its source. In a block that was edited, typed or deleted text is put into the block's own source where it belongs (the author's emphasis, escapes, links, soft line breaks and spacing stay), checked by reading the result back; a list or a table whose items or rows changed keeps the source of every item and row that did not; only what cannot be placed that way is written by the editor's serializer. A block the editor could not write back the way it came opens as a "Kept as Markdown" block: shown, edited and saved as its source. No Angular and no DOM of its own: it works on a Tiptap editor of `description-schema.ts`.
 */

/** A list item or a table row with its exact source: `body` without the line break after it, `sep` the line breaks that follow it, and for an item how many lines its first block takes. */
interface Part {
  readonly node: ProseNode;
  readonly body: string;
  readonly sep: string;
  readonly head: number;
}

/** A top-level block of the source: its exact text (with the blank lines after it), what it became in the editor, and whether it is a list or a table that can be written back part by part. */
interface Block {
  readonly raw: string;
  readonly nodes: JSONContent[];
  pm: ProseNode[];
  readonly kept: boolean;
  readonly list?: boolean;
  readonly rows?: { readonly parts: readonly Part[]; readonly delimiter: string };
}

/** What a description was when it was loaded: the blocks the save matches against (worked on with LF line endings) and the text as it came. */
export interface Baseline {
  /** The description as it came, line endings and all. */
  readonly original: string;
  /** The same with LF line endings: what the blocks are cut from. */
  readonly source: string;
  /** Every line ending of the description is CRLF: new lines are written with CRLF too. */
  readonly crlf: boolean;
  readonly blocks: readonly Block[];
  /** How many blocks opened as "Kept as Markdown". */
  readonly kept: number;
}

const compare = new Marked({ gfm: true });
/** Whitespace collapses outside code blocks only: a space added inside a <pre> is a change. */
const collapse = (html: string) =>
  html
    .split(/(<pre[\s\S]*?<\/pre>)/)
    .map((part, i) => (i % 2 ? part : part.replace(/\s+/g, ' ').replace(/> </g, '><')))
    .join('')
    .trim();

/** How marked draws a source (GitHub flavour, raw HTML passed through so that a change to it shows): two sources that draw the same are the same to a reader. */
export function drawn(markdown: string): string {
  return collapse(compare.parse(markdown.replace(/\r\n/g, '\n'), { async: false }));
}

const keptNode = (text: string): JSONContent => ({
  type: 'rawMarkdown',
  content: text ? [{ type: 'text', text }] : [],
});

const trailing = (text: string) => /\n*$/.exec(text)?.[0] ?? '';
const withoutTrailing = (text: string) => text.slice(0, text.length - trailing(text).length);
const leading = (text: string) => /^\n*/.exec(text)?.[0] ?? '';

/** A block that is only an image comes back from the parser as a bare inline node; the document would merge it with its neighbours into one paragraph. */
function wrapInline(editor: Editor, nodes: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  let open: JSONContent | null = null;
  for (const node of nodes) {
    if (node.type && editor.schema.nodes[node.type]?.isInline) {
      if (open) open.content?.push(node);
      else out.push((open = { type: 'paragraph', content: [node] }));
    } else {
      open = null;
      out.push(node);
    }
  }
  return out;
}

/** The editor's nodes for a piece of Markdown, as loading makes them. */
function parsed(editor: Editor, markdown: string): JSONContent[] {
  return withSoftBreaks(wrapInline(editor, editor.markdown?.parse(markdown).content ?? []));
}

/** Whether nodes hold a link to an address a link may not keep (`javascript:`, `data:`). */
function unsafeLink(nodes: readonly JSONContent[]): boolean {
  return nodes.some(
    (node) =>
      node.marks?.some(
        (mark) => mark.type === 'link' && !SAFE_HREF.test(String(mark.attrs?.['href'] ?? '')),
      ) || unsafeLink(node.content ?? []),
  );
}

/** The nodes with every link to an address a link may not keep taken off; the text stays. */
function withoutUnsafeLinks(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    const out: JSONContent = { ...node };
    if (node.marks)
      out.marks = node.marks.filter(
        (mark) => mark.type !== 'link' || SAFE_HREF.test(String(mark.attrs?.['href'] ?? '')),
      );
    if (node.content) out.content = withoutUnsafeLinks(node.content);
    return out;
  });
}

const LISTS = ['bulletList', 'orderedList', 'taskList'];
const LIST_MARKER = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|(?=\n)|$)/;
const TASK_BOX = /^\[([ xX])\]/;
/** A footnote reference or definition: the serializer would escape it into plain text. */
const FOOTNOTE = /\[\^[^\]\s]+\]/;

/** A list item written by the serializer with the author's marker (bullet, number and the spaces after it): continuation lines move with the marker's width. */
function writeItem(
  editor: Editor,
  list: ProseNode,
  item: ProseNode,
  marker: string,
): string | null {
  const markdown = editor.markdown?.serialize({
    type: 'doc',
    content: [{ type: list.type.name, attrs: list.attrs, content: [item.toJSON() as JSONContent] }],
  });
  const own = markdown === undefined ? null : LIST_MARKER.exec(markdown);
  if (!markdown || !own) return null;
  const from = own[0].length;
  const to = marker.length;
  return (marker + withoutTrailing(markdown.slice(from)))
    .split('\n')
    .map((line, i) =>
      i === 0 || line === '' || !line.startsWith(' '.repeat(from))
        ? line
        : ' '.repeat(to) + line.slice(from),
    )
    .join('\n');
}

/** The marker of a new item after `previous`: the same bullet, or the next number when the list counts up. */
function nextMarker(previous: string, counts: boolean): string {
  const found = LIST_MARKER.exec(previous);
  if (!found || !counts || !/^\d/.test(found[2] ?? '')) return found?.[0] ?? previous;
  const number = parseInt(found[2] ?? '1', 10) + 1;
  return `${found[1]}${number}${(found[2] ?? '.').slice(-1)}${found[3] ?? ' '}`;
}

/** Where the cells of a table row start and end: the unescaped pipes. */
function splitRow(line: string): { segments: string[]; lead: boolean; trail: boolean } {
  const segments = line.split(/(?<!\\)\|/);
  const lead = segments.length > 1 && (segments[0] ?? '').trim() === '';
  const trail = segments.length > 1 && (segments[segments.length - 1] ?? '').trim() === '';
  return { segments, lead, trail };
}

const cellCount = (line: string) => {
  const { segments, lead, trail } = splitRow(line);
  return segments.length - (lead ? 1 : 0) - (trail ? 1 : 0);
};

/** A cell's text as one line of Markdown, its pipes escaped and a line break written as `<br>`, the one way a cell holds one; null when it would need a second line. */
function cellText(editor: Editor, cell: ProseNode): string | null {
  if (cell.childCount !== 1) return null;
  const text = editor.markdown
    ?.serialize({
      type: 'doc',
      content: [cell.child(0).toJSON() as JSONContent],
    })
    .replace(/(?: {2,}|\\)\n/g, '<br>');
  if (text === undefined || text.includes('\n')) return null;
  return text.replace(/(?<!\\)\|/g, '\\|');
}

/** A table row: on its own line, only the cells that changed are written anew, with the author's spacing around them; a new row follows the pipes of the one before it. */
function writeRow(
  editor: Editor,
  was: ProseNode | null,
  row: ProseNode,
  line: string,
): string | null {
  const { segments, lead, trail } = splitRow(line);
  const first = lead ? 1 : 0;
  if (segments.length - first - (trail ? 1 : 0) !== row.childCount && was) return null;
  const cells: string[] = [];
  for (let c = 0; c < row.childCount; c++) {
    const cell = row.child(c);
    const segment = segments[first + c];
    if (
      was &&
      segment !== undefined &&
      was.childCount === row.childCount &&
      was.child(c).eq(cell)
    ) {
      cells.push(segment);
      continue;
    }
    const text = cellText(editor, cell);
    if (text === null) return null;
    if (was && segment !== undefined && segment.trim() !== '') {
      cells.push((/^\s*/.exec(segment)?.[0] ?? '') + text + (/\s*$/.exec(segment)?.[0] ?? ''));
    } else cells.push(` ${text} `);
  }
  if (!was) return `${lead ? '|' : ''}${cells.join('|')}${trail ? '|' : ''}`.trim();
  return [
    ...(lead ? [segments[0] ?? ''] : []),
    ...cells,
    ...(trail ? [segments[segments.length - 1] ?? ''] : []),
  ].join('|');
}

/** Pairs the parts of a block with the parts it has now, in order (`match`): one that is still the same keeps its source, one in a stretch between the same ones takes the place of an old one there (an edit), and the rest are new. */
type Fate = { same: number } | { edited: number } | { added: true };
function fates(before: readonly ProseNode[], now: readonly ProseNode[]): Fate[] {
  const matched = match(before, now);
  const out: Fate[] = [];
  let last = -1;
  let start = 0;
  for (let j = 0; j <= now.length; j++) {
    const at = j < now.length ? (matched[j] ?? -1) : before.length;
    if (j < now.length && at < 0) continue;
    let old = last + 1;
    for (let x = start; x < j; x++) out.push(old < at ? { edited: old++ } : { added: true });
    if (j < now.length) {
      out.push({ same: at });
      last = at;
    }
    start = j + 1;
  }
  return out;
}

const childrenOf = (node: ProseNode) => {
  const out: ProseNode[] = [];
  node.forEach((child) => out.push(child));
  return out;
};

/** The items of a list with their exact source (as marked reads it: the editor's own lexer keeps no source for task items), or null when they do not add up to it. */
function itemsOf(body: string, list: ProseNode): Part[] | null {
  const tokens = compare.lexer(body).filter((token) => token.type !== 'space');
  const token = tokens[0] as Tokens.List | undefined;
  if (tokens.length !== 1 || token?.type !== 'list' || token.items.length !== list.childCount)
    return null;
  if (withoutTrailing(token.items.map((item) => item.raw).join('')) !== body) return null;
  // The last item's line breaks are the block's own, written after it.
  return token.items.map((item, i) => {
    const text = withoutTrailing(item.raw);
    const first = item.tokens.find((child) => child.type !== 'space');
    const head = first ? withoutTrailing(first.raw).split('\n').length : 1;
    return {
      node: list.child(i),
      body: text,
      sep: i === token.items.length - 1 ? '' : item.raw.slice(text.length),
      head,
    };
  });
}

/** Lines indented by one shared prefix, without it; null when a line does not carry it. */
function dedent(text: string): { text: string; indent: string } | null {
  const lines = text.split('\n');
  const indent = /^[ \t]*/.exec(lines.find((line) => line.trim()) ?? '')?.[0] ?? '';
  if (!indent || lines.some((line) => line.trim() && !line.startsWith(indent))) return null;
  return {
    text: lines.map((line) => line.slice(line.trim() ? indent.length : 0)).join('\n'),
    indent,
  };
}

const indented = (text: string, indent: string) =>
  text
    .split('\n')
    .map((line) => (line.trim() ? indent + line : line))
    .join('\n');

/** An item that changed: its typed text put into its own source, its box ticked in place, the lines of its nested list kept (or that list written item by item), or else the item written anew with the list's marker. */
function writeEdited(
  editor: Editor,
  list: ProseNode,
  part: Part,
  marker: string,
  now: ProseNode,
): string | null {
  const was = part.node;
  const asList = (source: string) => {
    // The blank lines before the first block are the document's, not the block's.
    const nodes = parsed(editor, source.replace(/^\n+/, ''));
    const only = nodes.length === 1 ? editor.schema.nodeFromJSON(nodes[0]!) : null;
    return only && only.type === list.type && only.childCount === 1 ? only.child(0) : null;
  };
  const typed = splice(part.body, was.textContent, now.textContent, (source) => {
    const item = asList(source);
    return !!item && item.eq(now) && bareMarkers(source) <= bareMarkers(part.body);
  });
  if (typed !== null) return typed;
  if (was.content.eq(now.content) && was.attrs['checked'] !== now.attrs['checked']) {
    const box = part.body.slice(marker.length);
    if (TASK_BOX.test(box))
      return marker + box.replace(TASK_BOX, now.attrs['checked'] ? '[x]' : '[ ]');
  }
  const lines = part.body.split('\n');
  const head = lines.slice(0, part.head).join('\n');
  const tail = lines.slice(part.head).join('\n');
  if (tail && was.childCount === now.childCount && was.childCount > 1) {
    const first = now.copy(now.content.cut(0, now.child(0).nodeSize));
    const top = was.child(0).eq(now.child(0)) ? head : writeItem(editor, list, first, marker);
    const below = writeBelow(editor, tail, was, now);
    if (top !== null && below !== null) return `${top}\n${below}`;
  }
  // Written whole: only when it reads back as the item it is.
  const whole = writeItem(editor, list, now, marker);
  return whole !== null && asList(whole)?.eq(now) ? whole : null;
}

/** The sources of an item's blocks after its first (its nested lists, code, quotes), dedented, as marked cuts them, or null when they do not add up to the item's lines. */
function blocksBelow(
  tail: string,
  item: ProseNode,
): { indent: string; lead: string; parts: string[] } | null {
  const lead = leading(tail);
  const inner = dedent(tail.slice(lead.length));
  if (!inner) return null;
  const parts: string[] = [];
  for (const token of compare.lexer(inner.text)) {
    if (token.type === 'space' && parts.length) parts[parts.length - 1] += token.raw;
    else if (token.type !== 'space') parts.push(token.raw);
  }
  if (parts.join('') !== inner.text || parts.length !== item.childCount - 1) return null;
  return { indent: inner.indent, lead, parts };
}

/** An item's lines after its first block: each block that did not change as it was, a nested list that did written item by item. */
function writeBelow(editor: Editor, tail: string, was: ProseNode, now: ProseNode): string | null {
  if (
    childrenOf(was)
      .slice(1)
      .every((child, i) => child.eq(now.child(i + 1)))
  )
    return tail;
  const below = blocksBelow(tail, was);
  if (!below) return null;
  let out = '';
  for (const [i, part] of below.parts.entries()) {
    const before = was.child(i + 1);
    const after = now.child(i + 1);
    if (before.eq(after)) {
      out += part;
      continue;
    }
    if (!LISTS.includes(after.type.name)) return null;
    const written = writeListFrom(editor, withoutTrailing(part), before, after);
    if (written === null) return null;
    out += written + trailing(part);
  }
  return below.lead + indented(out, below.indent);
}

/** A list written item by item from its source, or null when it can only be written whole. */
function writeListFrom(
  editor: Editor,
  source: string,
  before: ProseNode,
  list: ProseNode,
): string | null {
  if (list.type !== before.type || JSON.stringify(list.attrs) !== JSON.stringify(before.attrs))
    return null;
  const items = itemsOf(source, before);
  if (!items) return null;
  const now = childrenOf(list);
  const markers = items.map((item) => LIST_MARKER.exec(item.body)?.[0] ?? '- ');
  const counts = markers.length > 1 && markers[0] !== markers[1];
  const inner = items.length > 1 ? (items[0]?.sep ?? '\n') : '\n';
  const last = items.length - 1;
  let out = '';
  let marker = markers[0] ?? '- ';
  const all = fates(
    items.map((item) => item.node),
    now,
  );
  for (const [j, fate] of all.entries()) {
    const node = now[j];
    if (!node) return null;
    let body: string | null;
    let own: number | null = null;
    if ('same' in fate) {
      own = fate.same;
      body = items[own]?.body ?? null;
      marker = markers[own] ?? marker;
    } else if ('edited' in fate) {
      own = fate.edited;
      marker = markers[own] ?? marker;
      const part = items[own];
      body = part ? writeEdited(editor, list, part, marker, node) : null;
    } else {
      marker = j === 0 ? marker : nextMarker(marker, counts);
      body = writeItem(editor, list, node, marker);
    }
    if (body === null) return null;
    const end = j === all.length - 1;
    out +=
      body +
      (end
        ? (items[last]?.sep ?? '')
        : own !== null && own < last
          ? (items[own]?.sep ?? inner)
          : inner);
  }
  return out;
}

/** A table written row by row, or null when it can only be written whole (a column added or taken away, a cell of two lines). */
function writeTable(
  editor: Editor,
  block: Block,
  table: ProseNode,
  rows: NonNullable<Block['rows']>,
): string | null {
  const before = block.pm[0];
  if (!before || table.type !== before.type) return null;
  const now = childrenOf(table);
  const all = fates(
    rows.parts.map((row) => row.node),
    now,
  );
  const head = all[0];
  if (!head || 'added' in head || ('same' in head ? head.same : head.edited) !== 0) return null;
  const lines: string[] = [];
  let previous = rows.parts[0]?.body ?? '';
  for (const [j, fate] of all.entries()) {
    const node = now[j];
    if (!node) return null;
    const own = 'same' in fate ? fate.same : 'edited' in fate ? fate.edited : null;
    const part = own === null ? null : rows.parts[own];
    const line =
      'same' in fate
        ? (part?.body ?? null)
        : writeRow(editor, part?.node ?? null, node, part?.body ?? previous);
    if (line === null) return null;
    lines.push(line);
    if (j === 0) lines.push(rows.delimiter);
    previous = line;
  }
  return lines.join('\n');
}

/** The rows of a table with their lines (the delimiter apart), or null when a line's cells do not match its row. */
function rowsOf(body: string, table: ProseNode): Block['rows'] | null {
  const lines = withoutTrailing(body).split('\n');
  if (lines.length < 2 || lines.length - 1 !== table.childCount) return null;
  const rowLines = [lines[0] ?? '', ...lines.slice(2)];
  const parts: Part[] = [];
  for (const [i, line] of rowLines.entries()) {
    const row = table.child(i);
    if (cellCount(line) !== row.childCount) return null;
    parts.push({ node: row, body: line, sep: '\n', head: 1 });
  }
  return { parts, delimiter: lines[1] ?? '' };
}

/** Two nodes that draw alike: the same, or the same but for bold or italic on spaces (invisible there), which typing on after a mark that ends (a link) gives. */
function alike(a: ProseNode, b: ProseNode): boolean {
  if (a.eq(b)) return true;
  if (a.type !== b.type || JSON.stringify(a.attrs) !== JSON.stringify(b.attrs)) return false;
  if (!a.isTextblock) {
    if (a.childCount !== b.childCount) return false;
    return childrenOf(a).every((child, i) => alike(child, b.child(i)));
  }
  const runs = (node: ProseNode) => {
    const out: string[] = [];
    node.forEach((child) => {
      if (!child.isText) {
        out.push(JSON.stringify(child.toJSON()));
        return;
      }
      for (const char of child.text ?? '') {
        const marks = child.marks.filter(
          (mark) => !/\s/.test(char) || !['bold', 'italic'].includes(mark.type.name),
        );
        out.push(char + JSON.stringify(marks.map((mark) => mark.toJSON())));
      }
    });
    return out.join('\u0000');
  };
  return runs(a) === runs(b);
}

/** Lines that hold a list marker and nothing else. */
const bareMarkers = (text: string) =>
  (text.match(/^[ \t>]*(?:[-*+]|\d{1,9}[.)])[ \t]*$/gm) ?? []).length;

/** Characters Markdown reads as markup: typed text holding them is tried escaped too. */
const escapeInline = (text: string) => text.replace(/[\\`*_[\]<>#~|!]/g, (char) => `\\${char}`);

/** Where `text` sits in `source` as a subsequence, from the start (the end of its earliest match) or from the end (the start of its latest match); -1 when it is not one. */
function earliest(source: string, text: string, from = 0): number {
  let at = from;
  for (const char of text) {
    at = source.indexOf(char, at);
    if (at < 0) return -1;
    at++;
  }
  return at;
}
function latest(source: string, text: string): number {
  let at = source.length;
  for (let i = text.length - 1; i >= 0; i--) {
    at = source.lastIndexOf(text[i] ?? '', at - 1);
    if (at < 0) return -1;
  }
  return at;
}

/** The ways typed text may stand in the source: as it is, escaped, or inside the delimiters of a mark it took from its neighbour (typing on at the end of bold text that is a link: the link ends, the bold goes on), its spaces outside them. */
function typings(typed: string): string[] {
  const [, before = '', core = '', after = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(typed) ?? [];
  const wrapped = core
    ? ['**', '__', '*', '_', '~~', '`'].map((mark) => `${before}${mark}${core}${mark}${after}`)
    : [];
  return [...new Set([typed, escapeInline(typed), ...wrapped])];
}

/** Most places a typed or deleted stretch is tried at before the block is written by other means. */
const MOST_TRIES = 1200;

/**
 * Puts a text edit into a block's own source: the text before and after the change is found in the source (as a subsequence: the characters of the text in order, the markup between them), the deleted characters are taken out and the typed ones put in at each place between those two that is possible, and the first source that `fits` (reads back as the edited node) wins. Everything around the change, delimiters, escapes and line breaks included, stays as the author wrote it. Null when no place fits: the change was more than text (a mark, a new block), or the text is not in the source as it is (an entity).
 */
function splice(
  source: string,
  before: string,
  after: string,
  fits: (source: string) => boolean,
): string | null {
  if (before === after) return fits(source) ? source : null;
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix])
    prefix++;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  )
    suffix++;
  const removed = before.slice(prefix, before.length - suffix);
  const typed = after.slice(prefix, after.length - suffix);
  const start = earliest(source, before.slice(0, prefix));
  const end = suffix ? latest(source, before.slice(before.length - suffix)) : source.length;
  if (start < 0 || end < 0 || start > end) return null;
  const window = source.slice(start, end);
  // What the window can become once the deleted characters are out: the stretch from their first to their last, or the characters alone.
  const left: string[] = [];
  if (!removed) left.push(window);
  else
    for (let a = 0; a < window.length && left.length < 40; a++) {
      if (window[a] !== removed[0]) continue;
      const b = earliest(window, removed, a);
      if (b < 0) break;
      left.push(window.slice(0, a) + window.slice(b));
      let out = window.slice(0, a);
      let at = a;
      for (const char of removed) {
        const found = window.indexOf(char, at);
        out += window.slice(at, found);
        at = found + 1;
      }
      left.push(out + window.slice(at));
    }
  let tries = 0;
  for (const rest of new Set(left))
    for (const text of typed ? typings(typed) : ['']) {
      for (let k = 0; k <= rest.length; k++) {
        if (++tries > MOST_TRIES) return null;
        const candidate =
          source.slice(0, start) + rest.slice(0, k) + text + rest.slice(k) + source.slice(end);
        if (fits(candidate)) return candidate;
        if (!text) break;
      }
    }
  return null;
}

/** A block that changed: its text edit put into its source, or a list or a table written part by part; null when it must be written anew. */
function writeChanged(editor: Editor, block: Block, node: ProseNode): string | null {
  const was = block.pm[0];
  const source = withoutTrailing(block.raw);
  if (!was || block.pm.length !== 1) return null;
  const lead = leading(source);
  const body = source.slice(lead.length);
  // Read back as the edited node, and no bare list marker left behind (the parser drops an empty item that marked still draws).
  const fits = (candidate: string) => {
    if (block.kept) return node.eq(editor.schema.nodeFromJSON(keptNode(candidate)));
    const nodes = parsed(editor, candidate);
    return (
      nodes.length === 1 &&
      alike(editor.schema.nodeFromJSON(nodes[0]!), node) &&
      bareMarkers(candidate) <= bareMarkers(body)
    );
  };
  const typed = splice(body, was.textContent, node.textContent, fits);
  if (typed !== null) return lead + typed;
  const parts = block.list
    ? writeListFrom(editor, body, was, node)
    : block.rows
      ? writeTable(editor, block, node, block.rows)
      : null;
  return parts === null ? null : lead + parts;
}

/** Whether a list can be edited item by item without changing what it draws: each item with its first block written by the serializer (with the list's own marker) and the rest of its lines as they are, and each nested list the same, one level further down. An item written whole (a new one, or one whose nested blocks changed in more than one place) is checked when it is written. */
function listHolds(editor: Editor, body: string, list: ProseNode): boolean {
  const items = itemsOf(body, list);
  if (!items) return false;
  let out = '';
  for (const item of items) {
    const marker = LIST_MARKER.exec(item.body)?.[0];
    const node = item.node;
    const first = node.childCount ? node.copy(node.content.cut(0, node.child(0).nodeSize)) : node;
    const head = marker === undefined ? null : writeItem(editor, list, first, marker);
    if (head === null) return false;
    const tail = item.body.split('\n').slice(item.head).join('\n');
    out += (tail ? `${head}\n${tail}` : head) + item.sep;
    if (node.childCount > 1) {
      const below = blocksBelow(tail, node);
      if (!below) return false;
      for (const [i, part] of below.parts.entries())
        if (
          LISTS.includes(node.child(i + 1).type.name) &&
          !listHolds(editor, withoutTrailing(part), node.child(i + 1))
        )
          return false;
    }
  }
  return drawn(body) === drawn(out);
}

/** The nesting of a list as marked reads it: list kinds, items, the blocks in each. */
function shapeOfToken(token: Token): string {
  if (token.type === 'list') {
    const list = token as Tokens.List;
    const kind = list.ordered
      ? `ol${list.start === '' || list.start === 1 ? '' : list.start}`
      : list.items.every((item) => item.task)
        ? 'task'
        : list.items.some((item) => item.task)
          ? 'mixed'
          : 'ul';
    // An empty item is an empty paragraph to the editor.
    const item = (tokens: Token[]) =>
      tokens
        .filter((child) => child.type !== 'space' && child.type !== 'checkbox')
        .map(shapeOfToken)
        .join(',') || 'p';
    return `${kind}[${list.items.map((each) => item(each.tokens)).join('|')}]`;
  }
  if (token.type === 'text' || token.type === 'paragraph') return 'p';
  if (token.type === 'blockquote')
    return `q(${(token as Tokens.Blockquote).tokens
      .filter((child) => child.type !== 'space')
      .map(shapeOfToken)
      .join(',')})`;
  return token.type;
}

/** The same nesting as the editor holds it. */
function shapeOfNode(node: ProseNode): string {
  const kinds: Record<string, string> = { bulletList: 'ul', taskList: 'task' };
  if (LISTS.includes(node.type.name)) {
    const start = node.attrs['start'] as number | undefined;
    const kind = kinds[node.type.name] ?? `ol${start === undefined || start === 1 ? '' : start}`;
    return `${kind}[${childrenOf(node)
      .map((item) => childrenOf(item).map(shapeOfNode).join(','))
      .join('|')}]`;
  }
  if (node.type.name === 'paragraph') return 'p';
  if (node.type.name === 'blockquote') return `q(${childrenOf(node).map(shapeOfNode).join(',')})`;
  if (node.type.name === 'codeBlock') return 'code';
  return node.type.name;
}

interface Options {
  /** Lists and tables are checked part by part, and one that cannot be written back that way opens kept. Off for pasted text, which has no source to keep. */
  readonly parts: boolean;
}

/** The top-level blocks of a source, each with what it became; a block that would not draw the same after the editor wrote it is kept as its source. */
export function blocksOf(
  editor: Editor,
  markdown: string,
  options: Options = { parts: true },
): Block[] {
  const manager = editor.markdown;
  if (!manager) throw new Error('The editor has no Markdown extension');
  const tokens: Token[] = manager.instance.lexer(markdown);
  const groups: { raw: string; token: Token | null }[] = [];
  let lead = '';
  for (const token of tokens) {
    if (token.type === 'space') {
      const last = groups[groups.length - 1];
      if (last) last.raw += token.raw;
      else lead += token.raw;
      continue;
    }
    groups.push({ raw: lead + token.raw, token });
    lead = '';
  }
  if (lead) groups.push({ raw: lead, token: null });
  // The editor's lexer gives some blocks (a task list) the blank lines before them: they belong to the block before.
  for (let i = 1; i < groups.length; i++) {
    const group = groups[i] as (typeof groups)[number];
    const before = /^\n+/.exec(group.raw)?.[0] ?? '';
    if (before && group.token) {
      (groups[i - 1] as (typeof groups)[number]).raw += before;
      group.raw = group.raw.slice(before.length);
    }
  }
  if (groups.map((group) => group.raw).join('') !== markdown)
    throw new Error('The blocks do not add up');
  // Reference definitions are context: a block is judged with them present.
  const defs = tokens
    .filter((token) => token.type === 'def')
    .map((token) => token.raw.trim())
    .join('\n');
  const withDefs = (text: string) => (defs ? `${text}\n\n${defs}` : text);
  return groups.map(({ raw }): Block => {
    const source = withoutTrailing(raw);
    if (!source.trim()) return { raw, nodes: [], pm: [], kept: false };
    // The blank lines before the first block are the document's, not the block's.
    const nodes = parsed(editor, source.replace(/^\n+/, ''));
    const kept = (): Block => ({
      raw,
      nodes: [keptNode(source.replace(/^\n+/, ''))],
      pm: [],
      kept: true,
    });
    if (nodes.length === 0) return kept();
    if (!options.parts) {
      if (drawn(source) !== drawn(manager.serialize({ type: 'doc', content: nodes })))
        return kept();
      return { raw, nodes: withoutUnsafeLinks(nodes), pm: [], kept: false };
    }
    // A link the editor would refuse, and footnotes the serializer would escape into plain text, stay as they came.
    if (unsafeLink(nodes) || FOOTNOTE.test(source)) return kept();
    const only = nodes.length === 1 ? editor.schema.nodeFromJSON(nodes[0]!) : null;
    const body = source.replace(/^\n+/, '');
    // A list is judged as the editor would write it item by item (its markers and blank lines kept); anything else as the serializer writes it whole.
    if (only && LISTS.includes(only.type.name)) {
      // The editor nests the list as marked does (a list the editor would nest otherwise is kept), and every item can be written back by itself.
      const tokens = compare.lexer(body).filter((token) => token.type !== 'space');
      if (tokens.length !== 1 || shapeOfToken(tokens[0]!) !== shapeOfNode(only)) return kept();
      if (!listHolds(editor, body, only)) return kept();
      return { raw, nodes, pm: [], kept: false, list: true };
    }
    // A list or a table the editor makes two of (task and plain items mixed) cannot be written back where it came from.
    if (
      nodes.length !== 1 &&
      nodes.some((node) => node.type === 'table' || LISTS.includes(node.type ?? ''))
    )
      return kept();
    const back = manager.serialize({ type: 'doc', content: nodes });
    if (drawn(withDefs(source)) !== drawn(withDefs(back))) return kept();
    if (only?.type.name === 'table') {
      const rows = rowsOf(body, only);
      if (!rows) return kept();
      return { raw, nodes, pm: [], kept: false, rows };
    }
    return { raw, nodes, pm: [], kept: false };
  });
}

/** The nodes for pasted Markdown: the same block check as loading, so what the editor cannot draw arrives as a kept block, and a link to an address a link may not keep arrives as its text. */
export function pastedNodes(editor: Editor, markdown: string): JSONContent[] {
  try {
    return blocksOf(editor, markdown.replace(/\r\n/g, '\n'), { parts: false }).flatMap(
      (block) => block.nodes,
    );
  } catch {
    return [keptNode(markdown)];
  }
}

/** Puts the blocks into the editor (not a step to undo) and says whether the document came out as the blocks one by one. */
function place(editor: Editor, blocks: readonly Block[]): boolean {
  const content = blocks.flatMap((block) => block.nodes);
  editor
    .chain()
    .setMeta('addToHistory', false)
    .setContent(
      { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] },
      { emitUpdate: false },
    )
    .run();
  const doc = editor.state.doc;
  for (const block of blocks)
    block.pm = block.nodes.map((node) => editor.schema.nodeFromJSON(node));
  const flat = blocks.flatMap((block) => block.pm);
  if (flat.length === 0) return doc.childCount === 1 && doc.child(0).content.size === 0;
  return flat.length === doc.childCount && flat.every((node, i) => node.eq(doc.child(i)));
}

/** Loads a description into the editor. When its blocks do not line up with the document they make, or the source is nested too deep to read, the whole description opens as one kept block, never rewritten. */
export function loadDescription(editor: Editor, original: string): Baseline {
  // Worked on with LF; every line written back that was there keeps its own ending.
  const markdown = original.replace(/\r\n/g, '\n');
  const endings = original.match(/\r?\n/g) ?? [];
  const crlf = endings.length > 0 && endings.every((ending) => ending === '\r\n');
  editor.storage.hardBreak.style.markdown =
    /\\\n/.test(markdown) && !/ {2}\n/.test(markdown) ? '\\\n' : '  \n';
  let blocks: Block[] | null;
  try {
    blocks = blocksOf(editor, markdown);
  } catch {
    blocks = null;
  }
  if (!blocks || !place(editor, blocks)) {
    const text = withoutTrailing(markdown);
    blocks = [{ raw: markdown, nodes: [keptNode(text)], pm: [], kept: true }];
    place(editor, blocks);
  }
  return {
    original,
    source: markdown,
    crlf,
    blocks,
    kept: blocks.filter((block) => block.kept).length,
  };
}

/** Matches two lists of nodes in order (a longest common subsequence after the common start and end): for each node of `now`, the index of the same node in `before`, or -1. */
function match<T extends { eq(other: T): boolean }>(
  before: readonly T[],
  now: readonly T[],
): number[] {
  return matchBy(before, now, (a, b) => a.eq(b));
}

function matchBy<T>(
  before: readonly T[],
  now: readonly T[],
  same: (a: T, b: T) => boolean,
): number[] {
  const out = new Array<number>(now.length).fill(-1);
  let start = 0;
  while (start < before.length && start < now.length && same(before[start]!, now[start]!)) {
    out[start] = start;
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < now.length - start &&
    same(before[before.length - 1 - end]!, now[now.length - 1 - end]!)
  ) {
    out[now.length - 1 - end] = before.length - 1 - end;
    end++;
  }
  const n = before.length - start - end;
  const m = now.length - start - end;
  // ponytail: O(n·m) on what lies between; a 50,000-character description has a few hundred blocks and lines. Past this the middle counts as written anew, the start and the end still kept.
  if (n === 0 || m === 0 || n * m > 4e6) return out;
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  const equal = (i: number, j: number) => same(before[start + i]!, now[start + j]!);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * width + j] = equal(i, j)
        ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
        : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (equal(i, j) && dp[i * width + j] === (dp[(i + 1) * width + j + 1] ?? 0) + 1) {
      out[start + j] = start + i;
      i++;
      j++;
    } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

/** The written text with each line that was there before given back its own line ending (a description may mix CRLF and LF); a new line takes CRLF when every line of the description had it. */
function withEndings(base: Baseline, written: string): string {
  if (written === base.source) return base.original;
  const before = base.source.split('\n');
  const endings = (base.original.match(/\r?\n/g) ?? []) as string[];
  const now = written.split('\n');
  const matched = matchBy(before, now, (a, b) => a === b);
  const fresh = base.crlf ? '\r\n' : '\n';
  let out = '';
  for (let j = 0; j < now.length; j++) {
    out += now[j];
    if (j === now.length - 1) break;
    // The ending before the next line that was there, or else after this line if it was there; else the new one.
    const next = matched[j + 1] ?? -1;
    const was = matched[j] ?? -1;
    out += next > 0 ? (endings[next - 1] ?? fresh) : was >= 0 ? (endings[was] ?? fresh) : fresh;
  }
  return out;
}

type Piece = { raw: string; at: number } | { md: string };

/** Writes the editor's document back as Markdown, keeping the source of everything that was not touched: whole blocks, and in an edited block its text around the edit, or its items and rows. */
export function saveDescription(editor: Editor, base: Baseline): string {
  const manager = editor.markdown;
  if (!manager) throw new Error('The editor has no Markdown extension');
  const blocks = base.blocks;
  const flat: { node: ProseNode; at: number; k: number }[] = [];
  blocks.forEach((block, at) => block.pm.forEach((node, k) => flat.push({ node, at, k })));
  const kids = childrenOf(editor.state.doc);
  const matched = match(
    flat.map((each) => each.node),
    kids,
  );
  // A block is written back as it was only if all its nodes survived, side by side.
  const kept = blocks.map((block, at) => {
    if (!block.pm.length) return false;
    const where = matched.flatMap((f, j) => (f >= 0 && flat[f]?.at === at ? [j] : []));
    return (
      where.length === block.pm.length &&
      where.every((j, k) => k === 0 || j === (where[k - 1] ?? -2) + 1)
    );
  });
  const done = blocks.map(() => false);
  /** The blocks that draw nothing (blank lines, definitions) right after a block go with it. */
  const silentAfter = (at: number) => {
    let out = '';
    for (let x = at + 1; x < blocks.length && !blocks[x]?.pm.length && !blocks[x]?.kept; x++) {
      out += blocks[x]?.raw ?? '';
      done[x] = true;
    }
    return out;
  };
  const pieces: Piece[] = [];
  const serialize = (nodes: readonly ProseNode[]) =>
    manager
      .serialize({ type: 'doc', content: nodes.map((node) => node.toJSON() as JSONContent) })
      .replace(/^\n+|\n+$/g, '');
  const write = (nodes: readonly ProseNode[]) => {
    const md = nodes.length ? serialize(nodes) : '';
    if (md) pieces.push({ md });
  };
  // What lies between two kept blocks: paired one to one with the old blocks there, each is written from its own source where it can be.
  let last = -1;
  let pending: ProseNode[] = [];
  const flush = (until: number) => {
    const gap: number[] = [];
    for (let at = last + 1; at < until; at++) if (blocks[at]?.pm.length && !kept[at]) gap.push(at);
    if (gap.length === pending.length && gap.every((at) => blocks[at]?.pm.length === 1)) {
      // Each in the place of its old block, with the blank lines that block had after it.
      gap.forEach((at, i) => {
        const block = blocks[at] as Block;
        const node = pending[i] as ProseNode;
        const written = writeChanged(editor, block, node) ?? serialize([node]);
        done[at] = true;
        if (written) pieces.push({ raw: written + trailing(block.raw) + silentAfter(at), at });
      });
    } else write(pending);
    pending = [];
  };
  if (blocks[0] && !blocks[0].pm.length && !blocks[0].kept) {
    done[0] = true;
    pieces.push({ raw: (blocks[0].raw ?? '') + silentAfter(0), at: 0 });
    last = 0;
  }
  for (const [j, kid] of kids.entries()) {
    const f = matched[j] ?? -1;
    const at = f >= 0 ? (flat[f]?.at ?? -1) : -1;
    if (at >= 0 && kept[at]) {
      if (flat[f]?.k === 0) {
        flush(at);
        done[at] = true;
        pieces.push({ raw: (blocks[at]?.raw ?? '') + silentAfter(at), at });
        last = at;
      }
    } else pending.push(kid);
  }
  flush(blocks.length);
  // Definitions and other blocks that draw nothing cannot be edited away: they stay, at the end.
  const orphans = blocks
    .filter((block, at) => !block.pm.length && !block.kept && !done[at] && block.raw.trim())
    .map((block) => withoutTrailing(block.raw.replace(/^\n+/, '')));
  if (orphans.length) pieces.push({ md: orphans.join('\n\n') });
  let out = '';
  for (const [x, piece] of pieces.entries()) {
    if ('raw' in piece) {
      // A block after a rewritten stretch keeps the blank lines its predecessor had.
      const previous = pieces[x - 1];
      if (previous && 'md' in previous) {
        const before = piece.at > 0 ? trailing(blocks[piece.at - 1]?.raw ?? '') : '';
        out += before.length >= 2 ? before : '\n\n';
      }
      out += piece.raw;
    } else {
      if (out && !out.endsWith('\n\n')) out += out.endsWith('\n') ? '\n' : '\n\n';
      out += piece.md;
    }
  }
  // The end of the description is its own: when its last block went (or something new came last), it ends as it ended before.
  const lastBlock = blocks.reduce((found, block, at) => (block.pm.length ? at : found), -1);
  const end = pieces[pieces.length - 1];
  if (end && !('raw' in end && end.at === lastBlock))
    out = withoutTrailing(out) + trailing(base.source);
  return withEndings(base, out);
}
