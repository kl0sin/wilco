import type { Editor, JSONContent } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Marked, type Token, type Tokens } from 'marked';

/**
 * Loading a description into the editor and writing it back (docs/superpowers/specs/2026-11-24-wilco-description-editor-design.md). What a person did not touch is written back byte for byte: every top-level block keeps its source, and so does every list item and table row of a list or a table that was edited; only what changed is written by the editor's serializer. A block the editor could not write back the way it came opens as a "Kept as Markdown" block: shown, edited and saved as its source. No Angular and no DOM of its own: it works on a Tiptap editor of `description-schema.ts`.
 */

/** A list item or a table row with its exact source: `body` without the line break after it, `sep` the line breaks that follow it. */
interface Part {
  readonly node: ProseNode;
  readonly body: string;
  readonly sep: string;
}

/** A top-level block of the source: its exact text (with the blank lines after it), what it became in the editor, and its parts one level down when it is a list or a table that can be written back part by part. */
interface Block {
  readonly raw: string;
  readonly nodes: JSONContent[];
  pm: ProseNode[];
  readonly kept: boolean;
  readonly items?: readonly Part[];
  readonly rows?: { readonly parts: readonly Part[]; readonly delimiter: string };
}

/** What a description was when it was loaded: the blocks the save matches against, and its line endings. */
export interface Baseline {
  readonly source: string;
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

const LISTS = ['bulletList', 'orderedList', 'taskList'];
const LIST_MARKER = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|(?=\n)|$)/;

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

/** A cell's text as one line of Markdown, its pipes escaped; null when it would need a second line. */
function cellText(editor: Editor, cell: ProseNode): string | null {
  if (cell.childCount !== 1) return null;
  const text = editor.markdown?.serialize({
    type: 'doc',
    content: [cell.child(0).toJSON() as JSONContent],
  });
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
  if (segments.length - first - (trail ? 1 : 0) !== row.childCount) {
    if (was) return null;
  }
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

/** A list written item by item, or null when it can only be written whole. */
function writeList(
  editor: Editor,
  block: Block,
  list: ProseNode,
  items: readonly Part[],
): string | null {
  const before = block.pm[0];
  if (
    !before ||
    list.type !== before.type ||
    JSON.stringify(list.attrs) !== JSON.stringify(before.attrs)
  )
    return null;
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
      body = writeItem(editor, list, node, marker);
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

/** A block one level down: its lead (blank lines before the first block) and its parts, or null. */
function writeParts(editor: Editor, block: Block, node: ProseNode): string | null {
  const lead = /^\n*/.exec(block.raw)?.[0] ?? '';
  const body = block.items
    ? writeList(editor, block, node, block.items)
    : block.rows
      ? writeTable(editor, block, node, block.rows)
      : null;
  return body === null ? null : lead + body;
}

/** The items of a list with their exact source (as marked reads the block: the editor's own lexer keeps no source for task items), or null when they do not add up to it. */
function itemsOf(body: string, list: ProseNode): Part[] | null {
  const tokens = compare.lexer(body).filter((token) => token.type !== 'space');
  const token = tokens[0] as Tokens.List | undefined;
  if (tokens.length !== 1 || token?.type !== 'list' || token.items.length !== list.childCount)
    return null;
  if (withoutTrailing(token.items.map((item) => item.raw).join('')) !== body) return null;
  // The last item's line breaks are the block's own, written after it.
  return token.items.map((item, i) => {
    const text = withoutTrailing(item.raw);
    return {
      node: list.child(i),
      body: text,
      sep: i === token.items.length - 1 ? '' : item.raw.slice(text.length),
    };
  });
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
    parts.push({ node: row, body: line, sep: '\n' });
  }
  return { parts, delimiter: lines[1] ?? '' };
}

/** Each item written back by itself gives its own source: an edit of one then changes only its own lines. An item of one line always passes: its edit changes that line alone. */
function itemsHold(editor: Editor, list: ProseNode, items: readonly Part[]): boolean {
  return items.every((item) => {
    const marker = LIST_MARKER.exec(item.body)?.[0];
    if (marker === undefined) return false;
    const back = writeItem(editor, list, item.node, marker);
    return (
      back === item.body || (back !== null && !back.includes('\n') && !item.body.includes('\n'))
    );
  });
}

interface Options {
  /** Lists and tables find their parts, and one that cannot be written back part by part opens kept. Off for pasted text, which has no source to keep. */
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
    const nodes = wrapInline(editor, manager.parse(source).content ?? []);
    const back = manager.serialize({ type: 'doc', content: nodes });
    const kept = (): Block => ({
      raw,
      nodes: [keptNode(source.replace(/^\n+/, ''))],
      pm: [],
      kept: true,
    });
    if (nodes.length === 0 || drawn(withDefs(source)) !== drawn(withDefs(back))) return kept();
    // A list or a table the editor makes two of (task and plain items mixed) cannot be written back where it came from.
    if (
      options.parts &&
      nodes.length !== 1 &&
      nodes.some((node) => node.type === 'table' || LISTS.includes(node.type ?? ''))
    )
      return kept();
    const pm = nodes.map((node) => editor.schema.nodeFromJSON(node));
    const body = source.replace(/^\n+/, '');
    const only = pm.length === 1 ? pm[0] : undefined;
    if (!options.parts || !only) return { raw, nodes, pm, kept: false };
    if (LISTS.includes(only.type.name)) {
      const items = itemsOf(body, only);
      if (!items || !itemsHold(editor, only, items)) return kept();
      return { raw, nodes, pm, kept: false, items };
    }
    if (only.type.name === 'table') {
      const rows = rowsOf(body, only);
      if (!rows) return kept();
      return { raw, nodes, pm, kept: false, rows };
    }
    return { raw, nodes, pm, kept: false };
  });
}

/** The nodes for pasted Markdown: the same block check as loading, so what the editor cannot draw arrives as a kept block. */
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
export function loadDescription(editor: Editor, source: string): Baseline {
  const crlf = source.includes('\r\n'); // worked on with LF, written back with CRLF
  const markdown = crlf ? source.replace(/\r\n/g, '\n') : source;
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
  return { source: markdown, crlf, blocks, kept: blocks.filter((block) => block.kept).length };
}

/** Matches two lists of nodes in order (a longest common subsequence after the common start and end): for each node of `now`, the index of the same node in `before`, or -1. */
function match(before: readonly ProseNode[], now: readonly ProseNode[]): number[] {
  const out = new Array<number>(now.length).fill(-1);
  let start = 0;
  while (
    start < before.length &&
    start < now.length &&
    before[start]?.eq(now[start] as ProseNode)
  ) {
    out[start] = start;
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < now.length - start &&
    before[before.length - 1 - end]?.eq(now[now.length - 1 - end] as ProseNode)
  ) {
    out[now.length - 1 - end] = before.length - 1 - end;
    end++;
  }
  const n = before.length - start - end;
  const m = now.length - start - end;
  // ponytail: O(n·m) on what lies between; a 50,000-character description has a few hundred blocks. Past this the middle is written anew, the start and the end still kept.
  if (n === 0 || m === 0 || n * m > 4e6) return out;
  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  const same = (i: number, j: number) =>
    (before[start + i] as ProseNode).eq(now[start + j] as ProseNode);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * width + j] = same(i, j)
        ? (dp[(i + 1) * width + j + 1] ?? 0) + 1
        : Math.max(dp[(i + 1) * width + j] ?? 0, dp[i * width + j + 1] ?? 0);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (same(i, j) && dp[i * width + j] === (dp[(i + 1) * width + j + 1] ?? 0) + 1) {
      out[start + j] = start + i;
      i++;
      j++;
    } else if ((dp[(i + 1) * width + j] ?? 0) >= (dp[i * width + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

type Piece = { raw: string; at: number } | { md: string };

/** Writes the editor's document back as Markdown, keeping the source of everything that was not touched: whole blocks, and the items and rows of an edited list or table. */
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
  // What lies between two kept blocks: paired one to one with the old blocks there, a list or a table is written part by part.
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
        const written =
          (block.items || block.rows ? writeParts(editor, block, node) : null) ?? serialize([node]);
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
  const end = pieces[pieces.length - 1];
  if (end && 'md' in end && base.source.endsWith('\n')) out += '\n';
  return base.crlf ? out.replace(/\r?\n/g, '\r\n') : out;
}
