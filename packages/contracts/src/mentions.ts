// Mentions in a description or a comment (For you design, "Mentions"): the product design's reserved form `[@Anna K.](mention:user/<uuid>)`, the label the name as written with `\`, `[` and `]` escaped. One matcher for every side: the API's `mentionsIn` (which rows a save writes), the editor's tokenizer and the read view's. No zod and no import: plain functions any chunk can take.

/** Where a mention came from, decided when it is written (`issue_mention.source`): with an assignment of the issue to that person, with a move of the issue, or neither, by the same author in the same request or `COMES_WITH` before; or a description. */
export type MentionSource =
  'comment' | 'comment_with_move' | 'comment_with_assignment' | 'description';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// The label: any character but a bracket, a backslash or a line break, or one of those three escaped. A strict lower-case uuid: what a save stores (`lowerMentionIds`) and what a read checks the text for.
const form = (uuid: string) =>
  String.raw`\[@((?:[^\\\[\]\n]|\\[\\\[\]])+)\]\(mention:user\/(${uuid})\)`;
const FORM = form(UUID);
// Not after an odd run of backslashes (the bracket is escaped) nor an unescaped `!` (an image).
const NOT_ESCAPED = String.raw`(?<!(?<!\\)(?:\\\\)*[\\!])`;
const AT_START = new RegExp(`^${FORM}`);
const ANYWHERE = new RegExp(`${NOT_ESCAPED}${FORM}`, 'g');
const ANY_CASE = new RegExp(`${NOT_ESCAPED}${form(UUID.replaceAll('a-f', 'a-fA-F'))}`, 'g');

const unescape = (label: string) => label.replace(/\\([\\[\]])/g, '$1');

/** The mention the text starts with, as a Markdown tokenizer reads it: its source, the person's id and the label as written. */
export function mentionAt(src: string): { raw: string; id: string; label: string } | null {
  const match = AT_START.exec(src);
  return match ? { raw: match[0], id: match[2]!, label: unescape(match[1]!) } : null;
}

/** The stored form of a mention. */
export function mentionForm(id: string, label: string): string {
  return `[@${label.replace(/[\\[\]]/g, (char) => `\\${char}`)}](mention:user/${id})`;
}

/** Every mention's text replaced by `name(id, label)`, in prose only (as `mentionsIn` reads it); MCP prints "@" and the current name. */
export function withMentions(
  markdown: string,
  name: (id: string, label: string) => string,
): string {
  const prose = proseRanges(markdown);
  return markdown.replace(ANYWHERE, (whole, label: string, id: string, at: number) =>
    prose.some(([from, to]) => at >= from && at + whole.length <= to)
      ? name(id, unescape(label))
      : whole,
  );
}

/** The text with every mention's id in lower case, in prose only, as a save stores it: an assistant may copy an id from find_users in upper case. */
export function lowerMentionIds(markdown: string): string {
  if (!/mention:user\/[^)]*[A-F]/.test(markdown)) return markdown;
  const lower = (whole: string, id: string) =>
    `${whole.slice(0, -id.length - 1)}${id.toLowerCase()})`;
  // The prose is read with every candidate lowered (same length): an upper-case id is not a mention to the reader, so its link would not count as prose.
  const prose = proseRanges(
    markdown.replace(ANY_CASE, (whole, _label: string, id: string) => lower(whole, id)),
  );
  return markdown.replace(ANY_CASE, (whole, _label: string, id: string, at: number) =>
    prose.some(([from, to]) => at >= from && at + whole.length <= to) ? lower(whole, id) : whole,
  );
}

/** The people a text mentions, each once, in order: outside fenced and indented code, code spans, HTML blocks and tags, and link reference definitions, as marked reads the text with the mention tokenizer (the agreement spec on the web side holds the two together). */
export function mentionsIn(markdown: string): string[] {
  const prose = proseRanges(markdown);
  const found = new Set<string>();
  for (const match of markdown.matchAll(ANYWHERE)) {
    const at = match.index;
    if (prose.some(([from, to]) => at >= from && at + match[0].length <= to)) found.add(match[2]!);
  }
  return [...found];
}

// HTML block starts (CommonMark 4.6): kinds 1 to 5 end at their closing text, 6 and 7 at a blank line; 7 cannot interrupt a paragraph.
const HTML_ENDS: [RegExp, RegExp][] = [
  [/^<(?:script|pre|style|textarea)(?:\s|>|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^<!--/, /-->/],
  [/^<\?/, /\?>/],
  [/^<![A-Za-z]/, />/],
  [/^<!\[CDATA\[/, /\]\]>/],
];
const HTML_BLOCK =
  /^<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|meta|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?:\s|\/?>|$)/i;
const HTML_TAG_LINE =
  /^(?:<[A-Za-z][\w-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>|<\/[A-Za-z][\w-]*\s*>)\s*$/;
const DEF =
  /^\[(?:[^\\\]]|\\.)+\]:[ \t]*(?:<[^>\n]*>|\S+)(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/;
// What opens each line before its content: block quote marks and list markers, with their spaces.
const CONTAINER = /^(?:[ \t]{0,3}(?:>|[-*+](?=[ \t]|$)|\d{1,9}[.)](?=[ \t]|$))[ \t]?)*/;

// What is not prose inside a stretch, read left to right as marked reads it: first a mention (marked's extension takes it before anything else, so what its label holds is no hole), then code spans, bare web addresses (GitHub's autolink, to the next space or `<`), comments, autolinks, tags, and a link's destination and title after the `]` of an unescaped `[`.
const INLINE = [
  String.raw`(?<!(?<!\\)(?:\\\\)*[\\!])(${FORM.replace(/(?<!\\)\((?!\?)/g, '(?:')})`,
  String.raw`(?<!(?<!\\)(?:\\\\)*\\)(` + '`+)',
  String.raw`(?<![\w@[\]/.:-])(?:(?:https?|ftp):\/\/|www\.)[^\s<]*`,
  String.raw`<!--[\s\S]*?-->`,
  String.raw`<(?:[A-Za-z][A-Za-z0-9.+-]{1,31}:[^\s<>]*|[^\s@<>]+@[^\s@<>]+)>`,
  String.raw`<\/?[A-Za-z][\w-]*(?:\s+[A-Za-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>` +
    '`' +
    String.raw`]+|'[^']*'|"[^"]*"))?)*\s*\/?>`,
  String.raw`(?=\]\()(?<=(?<!\\)\[(?:[^[\]\\]|\\.|\[(?:[^[\]\\]|\\.)*\])*)\]\(\s*(?:<[^<>\n]*>|(?:[^\s()\\]|\\.|\((?:[^\s()\\]|\\.)*\))*)(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?\s*\)`,
].join('|');

const DELIMITER_ROW = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;

/** Where each cell of a table row ends, as marked cuts it: at each pipe no backslash escapes, a leading and a trailing pipe aside. */
function cellEnds(row: string): number[] {
  const ends: number[] = [];
  const start = row.startsWith('|') ? 1 : 0;
  for (let at = start; at < row.length; at++) {
    if (row[at] !== '|') continue;
    let slashes = 0;
    while (row[at - 1 - slashes] === '\\') slashes++;
    if (slashes % 2 === 0) ends.push(at);
  }
  const rest = row.slice((ends[ends.length - 1] ?? start - 1) + 1).trim();
  if (rest || ends.length === 0) ends.push(row.length);
  return ends;
}

const indentOf = (text: string) => {
  let width = 0;
  for (const char of text) {
    if (char === ' ') width++;
    else if (char === '\t') width += 4 - (width % 4);
    else break;
  }
  return width;
};

/** The stretches of `markdown` that marked lexes as inline text, as [from, to) offsets: the block structure first, then code spans, autolinks, HTML tags and comments taken out of each stretch. */
function proseRanges(markdown: string): [number, number][] {
  const lines: { from: number; text: string }[] = [];
  let offset = 0;
  for (const text of markdown.split('\n')) {
    lines.push({ from: offset, text });
    offset += text.length + 1;
  }
  const blocks: [number, number, boolean?][] = []; // a table row's cells are never taken with the next line
  let fence: { char: string; length: number; column: number; opening: boolean } | null = null;
  let afterBlank = true;
  let table: { columns: number; delimiter: number } | null = null;
  let html: RegExp | 'blank' | null = null;
  let paragraph = false; // the line before was prose an indented line or an HTML kind 7 cannot interrupt
  let listColumn = 0; // the content column of the list item the text is in, 0 outside lists
  for (const [index, { from, text }] of lines.entries()) {
    const blank = !text.trim();
    const wasBlank = afterBlank;
    afterBlank = blank;
    const lead = CONTAINER.exec(text)?.[0] ?? '';
    const content = text.slice(lead.length);
    const quoted = /^[ \t]{0,3}>/.test(text);
    const item = lead.replace(/^[ \t]*(?:>[ \t]?)*/, '').length > 0 && /[-*+\d]/.test(lead);
    // A fence in a list item ends with the item: a line less indented than its content after a blank line or right after the opening line; any other is taken into the item (marked's lazy line) and stays code.
    if (fence && !blank && !quoted && indentOf(text) < fence.column && (wasBlank || fence.opening))
      fence = null;
    if (fence) fence.opening = false;
    if (fence) {
      const close = new RegExp(`^[ \\t]{0,3}\\${fence.char}{${fence.length},}[ \\t]*$`);
      if (close.test(content)) fence = null;
      paragraph = false;
      continue;
    }
    if (html) {
      if (html === 'blank' ? blank : html.test(text)) html = null;
      paragraph = false;
      continue;
    }
    if (blank) {
      paragraph = false;
      table = null;
      continue;
    }
    // A table's header and rows: only as many cells as the delimiter row has columns are read.
    const delimiter = lines[index + 1]?.text.trim() ?? '';
    if (!table && /\|/.test(text) && DELIMITER_ROW.test(delimiter)) {
      const columns = cellEnds(delimiter).length;
      if (cellEnds(text.trim()).length === columns) table = { columns, delimiter: index + 1 };
    }
    if (table) {
      if (index !== table.delimiter) {
        const start = from + (text.length - text.trimStart().length);
        const ends = cellEnds(text.trimStart());
        blocks.push([start, start + (ends[table.columns - 1] ?? text.trimStart().length), true]);
      }
      paragraph = false;
      continue;
    }
    if (item) listColumn = lead.replace(/\t/g, '    ').length + (/[ \t]$/.test(lead) ? 0 : 1);
    else if (!quoted && !paragraph && indentOf(text) < listColumn) listColumn = 0;
    const indent = item || quoted ? indentOf(content) : indentOf(text) - listColumn;
    if (!paragraph && indent >= 4) continue; // indented code
    const trimmed = item || quoted ? content.trimStart() : text.trimStart();
    const opens = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
    if (opens && !(opens[1]![0] === '`' && opens[2]!.includes('`'))) {
      fence = { char: opens[1]![0]!, length: opens[1]!.length, column: listColumn, opening: true };
      paragraph = false;
      continue;
    }
    const kind = HTML_ENDS.find(([start]) => start.test(trimmed));
    if (kind) {
      if (!kind[1].test(trimmed.slice(1))) html = kind[1];
      paragraph = false;
      continue;
    }
    if (HTML_BLOCK.test(trimmed) || (!paragraph && HTML_TAG_LINE.test(trimmed))) {
      html = 'blank';
      paragraph = false;
      continue;
    }
    if (!paragraph && DEF.test(trimmed)) continue;
    blocks.push([from + (text.length - trimmed.length), from + text.length]);
    paragraph = !/^(?:#{1,6}(?:[ \t]|$)|(?:[-*_][ \t]*){3,}$)/.test(trimmed);
  }
  // Inline: code spans (a run of backticks to the next run of the same length), autolinks, tags and comments are not prose. A span may run over lines of one paragraph, so the paragraph's lines are taken together.
  const out: [number, number][] = [];
  const merged: [number, number][] = [];
  let previous: (typeof blocks)[number] | undefined;
  for (const block of blocks) {
    const last = merged[merged.length - 1];
    const between = last ? markdown.slice(last[1], block[0]) : '';
    if (last && !previous?.[2] && !block[2] && between.split('\n').length === 2) last[1] = block[1];
    else merged.push([block[0], block[1]]);
    previous = block;
  }
  for (const [from, to] of merged) {
    const text = markdown.slice(from, to);
    const holes: [number, number][] = [];
    const inline = new RegExp(INLINE, 'g');
    let match: RegExpExecArray | null;
    while ((match = inline.exec(text))) {
      if (match[1]) continue; // a mention: its own span is prose, whatever its label holds
      const ticks = match[2];
      if (!ticks) {
        holes.push([match.index, match.index + match[0].length]);
        continue;
      }
      const close = new RegExp(`(?<!\`)${ticks}(?!\`)`, 'g');
      close.lastIndex = match.index + ticks.length;
      const end = close.exec(text);
      if (!end) continue; // a lone run is text
      holes.push([match.index, end.index + ticks.length]);
      inline.lastIndex = end.index + ticks.length;
    }
    let at = 0;
    for (const [start, end] of holes) {
      if (start > at) out.push([from + at, from + start]);
      at = end;
    }
    if (at < text.length) out.push([from + at, to]);
  }
  return out;
}
