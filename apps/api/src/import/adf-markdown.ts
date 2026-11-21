// Atlassian Document Format to GitHub-flavoured Markdown (facts §5, decision 20 of the milestone 4 plan). Every attribute is read defensively: the input is whatever Jira sent.

type AdfNode = { readonly [key: string]: unknown };

const MAX_DEPTH = 100;
// The whole document's Markdown stops here (`too_long`): a small document of empty table cells, colspans or quoted newlines would otherwise grow past what a string can hold. Far above Jira's own 32,767-character limit on a text field.
const MAX_LENGTH = 1_000_000;
// A table row stops at this many columns, colspans included (`too_long`).
const MAX_COLUMNS = 1000;
const INLINE = new Set([
  'text',
  'hardBreak',
  'mention',
  'emoji',
  'inlineCard',
  'status',
  'date',
  'mediaInline',
  'inlineExtension',
]);
// A Map, not an object: a panel type Jira sends is never read as an Object property.
const PANEL_LABELS: ReadonlyMap<string, string> = new Map([
  ['info', 'Info'],
  ['note', 'Note'],
  ['tip', 'Tip'],
  ['warning', 'Warning'],
  ['error', 'Error'],
  ['success', 'Success'],
]);
// Wrapped innermost first: `[~~**_text_**~~](href)`.
const MARK_ORDER = ['em', 'strong', 'strike', 'link'] as const;

const isNode = (value: unknown): value is AdfNode =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const childrenOf = (node: AdfNode): AdfNode[] =>
  Array.isArray(node.content) ? node.content.filter(isNode) : [];
const attr = (node: AdfNode, name: string): unknown =>
  isNode(node.attrs) ? node.attrs[name] : undefined;
const stringOf = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;
const typeOf = (node: AdfNode): string => stringOf(node.type) ?? '?';

// Characters Markdown reads as markup anywhere in a line.
const escapeChars = (text: string) => text.replace(/[\\`*_~[\]<>]/g, '\\$&');
// Line starts Markdown reads as a heading, a list item or an ordered list item (`1.` or `1)`); `atStart` says whether the text begins a line.
function escapeText(text: string, atStart: boolean): string {
  return escapeChars(text).replace(
    /(^|\n)([ \t]*)(?:([#+-])|(\d+)([.)]))/g,
    (
      match,
      newline: string,
      space: string,
      mark: string | undefined,
      digits: string,
      dot: string,
    ) => {
      if (newline === '' && !atStart) return match;
      return mark === undefined
        ? `${newline}${space}${digits}\\${dot}`
        : `${newline}${space}\\${mark}`;
    },
  );
}
// A loop, not Math.max(...runs): a spread of a few hundred thousand arguments overflows the stack.
const longestRun = (text: string, char: string) =>
  (text.match(new RegExp(`${char}+`, 'g')) ?? []).reduce(
    (most, run) => Math.max(most, run.length),
    0,
  );
function codeSpan(text: string): string {
  const fence = '`'.repeat(longestRun(text, '`') + 1);
  const pad = /^[`\s]|[`\s]$/.test(text) ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}
// A link destination, in angle brackets when it holds a space, a parenthesis or a bracket.
const destination = (url: string) =>
  /[\s()<>]/.test(url) ? `<${url.replace(/[\s<>]/g, encodeURIComponent)}>` : url;
const autolink = (url: string) => `<${url.replace(/[\s<>]/g, encodeURIComponent)}>`;
const prefixLines = (text: string, first: string, rest: string) =>
  text
    .split('\n')
    .map((line, i) => (line === '' ? line : `${i === 0 ? first : rest}${line}`))
    .join('\n');
const quote = (text: string) =>
  text
    .split('\n')
    .map((line) => (line === '' ? '>' : `> ${line}`))
    .join('\n');

// What a whole document's renderers report: shared by a table cell's renderer and its document's.
type Report = { unknownNodes: string[]; tooDeep: boolean; tooLong: boolean };

class Renderer {
  constructor(
    private readonly report: Report,
    private readonly inCell = false,
  ) {}

  // Blocks in order, empty ones left out; consecutive inline nodes form one paragraph.
  flow(nodes: readonly AdfNode[], depth: number, separator = '\n\n'): string {
    const parts: string[] = [];
    let size = 0;
    let run: AdfNode[] = [];
    const add = (part: string) => {
      if (part !== '') parts.push(part);
      size += part.length + separator.length;
    };
    const flush = () => {
      if (run.length > 0) add(this.inline(run, depth));
      run = [];
    };
    for (const node of nodes) {
      if (size > MAX_LENGTH) break;
      if (INLINE.has(typeOf(node))) {
        run.push(node);
        continue;
      }
      flush();
      add(this.block(node, depth));
    }
    flush();
    return this.fit(parts.join(separator));
  }

  // Past MAX_LENGTH the text is cut, `too_long` is named once and nothing more is rendered.
  private fit(text: string): string {
    if (text.length <= MAX_LENGTH) return text;
    this.tooLong();
    this.report.tooLong = true;
    const end = /[\ud800-\udbff]/.test(text.charAt(MAX_LENGTH - 1)) ? MAX_LENGTH - 1 : MAX_LENGTH;
    return text.slice(0, end);
  }

  // Named once, whether text or columns were cut.
  private tooLong(): void {
    if (!this.report.unknownNodes.includes('too_long')) this.report.unknownNodes.push('too_long');
  }

  private deeper(depth: number): boolean {
    if (depth < MAX_DEPTH) return true;
    if (!this.report.tooDeep) this.report.unknownNodes.push('too_deep');
    this.report.tooDeep = true;
    return false;
  }

  block(node: AdfNode, depth: number): string {
    if (this.report.tooLong || !this.deeper(depth)) return '';
    return this.fit(this.blockText(node, depth));
  }

  private blockText(node: AdfNode, depth: number): string {
    const next = depth + 1;
    const children = childrenOf(node);
    switch (node.type) {
      case 'doc':
      case 'bodiedExtension':
      case 'extension':
      case 'layoutSection':
      case 'layoutColumn':
      case 'syncBlock':
      case 'bodiedSyncBlock':
        return this.flow(children, next);
      case 'paragraph':
        return this.inline(children, next);
      case 'heading': {
        const level = attr(node, 'level');
        const hashes = '#'.repeat(
          typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6
            ? level
            : 1,
        );
        return `${hashes} ${this.inline(children, next)}`.trimEnd();
      }
      case 'bulletList':
        return this.list(children, next, () => '- ');
      case 'orderedList': {
        const order = attr(node, 'order');
        const start =
          typeof order === 'number' && Number.isInteger(order) && order >= 0 ? order : 1;
        return this.list(children, next, (i) => `${start + i}. `);
      }
      case 'taskList':
        return this.list(children, next, (_i, item) =>
          attr(item, 'state') === 'DONE' ? '- [x] ' : '- [ ] ',
        );
      case 'decisionList':
        return this.list(children, next, () => '- ');
      case 'codeBlock': {
        const code = children.map((child) => stringOf(child.text) ?? '').join('');
        const fence = '`'.repeat(Math.max(3, longestRun(code, '`') + 1));
        const language = (stringOf(attr(node, 'language')) ?? '').replace(/[`\s]/g, '');
        return code === ''
          ? `${fence}${language}\n${fence}`
          : `${fence}${language}\n${code}\n${fence}`;
      }
      case 'blockquote': {
        const inner = this.flow(children, next);
        return inner === '' ? '' : quote(inner);
      }
      case 'panel': {
        const label = `**${PANEL_LABELS.get(stringOf(attr(node, 'panelType')) ?? '') ?? 'Note'}:**`;
        const inner = this.flow(children, next);
        const startsWithText = children[0]?.type === 'paragraph';
        return quote(
          inner === '' ? label : startsWithText ? `${label} ${inner}` : `${label}\n\n${inner}`,
        );
      }
      case 'rule':
        return '---';
      case 'table':
        return this.table(children, next);
      case 'mediaSingle':
      case 'mediaGroup':
        return this.flow(children, next, ' ');
      case 'media':
        return media(node);
      case 'blockCard':
      case 'embedCard':
        return card(node);
      case 'expand':
      case 'nestedExpand': {
        const title = stringOf(attr(node, 'title'));
        const inner = this.flow(children, next);
        return [title ? `**${escapeChars(title)}**` : '', inner]
          .filter((p) => p !== '')
          .join('\n\n');
      }
      default:
        return escapeText(this.unknown(node, depth), true);
    }
  }

  // Items one per line; an item's later lines indented by its marker's width. A child that is not an item (a nested task list) is indented by two.
  private list(
    items: readonly AdfNode[],
    depth: number,
    marker: (index: number, item: AdfNode) => string,
  ): string {
    let index = 0;
    const lines: string[] = [];
    let size = 0;
    for (const item of items) {
      if (size > MAX_LENGTH) break;
      let line: string;
      if (!['listItem', 'taskItem', 'decisionItem'].includes(typeOf(item)))
        line = prefixLines(this.block(item, depth), '  ', '  ');
      else {
        const mark = marker(index++, item);
        const body = this.deeper(depth) ? this.flow(childrenOf(item), depth + 1, '\n') : '';
        line = body === '' ? mark.trimEnd() : prefixLines(body, mark, ' '.repeat(mark.length));
      }
      if (line !== '') lines.push(line);
      size += line.length + 1;
    }
    return this.fit(lines.join('\n'));
  }

  // GitHub tables: the first row is the header; every row padded to the widest; a cell on one line with `|` escaped.
  // Rows and cells are counted as they are rendered, so neither padding nor colspans can outgrow MAX_LENGTH.
  private table(rows: readonly AdfNode[], depth: number): string {
    const cells: string[][] = [];
    let size = 0;
    for (const row of rows) {
      if (size > MAX_LENGTH) break;
      const out: string[] = [];
      for (const cell of childrenOf(row)) {
        if (size > MAX_LENGTH) break;
        const span = attr(cell, 'colspan');
        const wanted = typeof span === 'number' && Number.isInteger(span) && span > 1 ? span : 1;
        if (out.length + wanted > MAX_COLUMNS) this.tooLong();
        if (out.length >= MAX_COLUMNS) break;
        const text = new Renderer(this.report, true).flow(childrenOf(cell), depth + 1);
        // Split and trim, not a regex around the newlines: that backtracks quadratically on long whitespace.
        const line = text
          .split('\n')
          .map((part) => part.trim())
          .filter((part) => part !== '')
          .join(' ')
          .replace(/\|/g, '\\|');
        const columns = Math.min(wanted, MAX_COLUMNS - out.length);
        out.push(line);
        for (let i = 1; i < columns; i++) out.push('');
        size += line.length + 3 * columns;
      }
      cells.push(out);
      size += 4;
    }
    const width = cells.reduce((most, row) => Math.max(most, row.length), 0);
    if (width === 0) return '';
    const line = (row: readonly string[]) =>
      `| ${[...row, ...Array<string>(width - row.length).fill('')].join(' | ')} |`;
    const [header = [], ...body] = cells;
    const lines = [line(header), line(Array<string>(width).fill('---'))];
    let length = 0;
    for (const row of body) {
      if (length > MAX_LENGTH) break;
      lines.push(line(row));
      length += (lines.at(-1)?.length ?? 0) + 1;
    }
    return this.fit(lines.join('\n'));
  }

  inline(nodes: readonly AdfNode[], depth: number): string {
    let out = '';
    let atStart = true;
    const emit = (text: string) => {
      out += text;
      if (text !== '') atStart = text.endsWith('\n');
    };
    if (this.report.tooLong || !this.deeper(depth)) return '';
    for (let i = 0; i < nodes.length && out.length <= MAX_LENGTH; i++) {
      const node = nodes[i] as AdfNode;
      switch (node.type) {
        case 'text': {
          // Adjacent runs with equal marks become one, so `**a**` `**b**` is `**ab**`.
          const key = marksKey(node);
          let text = stringOf(node.text) ?? '';
          while (nodes[i + 1]?.type === 'text' && marksKey(nodes[i + 1] as AdfNode) === key) {
            text += stringOf((nodes[i + 1] as AdfNode).text) ?? '';
            i++;
          }
          emit(marked(text, marksOf(node), atStart));
          break;
        }
        case 'hardBreak':
          emit(this.inCell ? ' ' : '\\\n');
          break;
        case 'mention': {
          const name = stringOf(attr(node, 'text'));
          emit(name ? escapeChars(name.startsWith('@') ? name : `@${name}`) : '@unknown');
          break;
        }
        case 'emoji':
          emit(
            escapeChars(stringOf(attr(node, 'text')) ?? stringOf(attr(node, 'shortName')) ?? ''),
          );
          break;
        case 'inlineCard':
          emit(card(node));
          break;
        case 'status': {
          const text = stringOf(attr(node, 'text'));
          emit(text ? codeSpan(text) : '');
          break;
        }
        case 'date':
          emit(escapeText(date(attr(node, 'timestamp')), atStart));
          break;
        case 'mediaInline':
          emit(media(node));
          break;
        case 'inlineExtension':
          emit(this.inline(childrenOf(node), depth + 1));
          break;
        default:
          emit(escapeText(this.unknown(node, depth), atStart));
      }
    }
    return this.fit(out);
  }

  // An unknown node: the text of its descendants, unescaped, its type named once.
  private unknown(node: AdfNode, depth: number): string {
    this.report.unknownNodes.push(typeOf(node));
    const collect = (current: AdfNode, level: number): string => {
      if (!this.deeper(level)) return '';
      if (current.type === 'text') return stringOf(current.text) ?? '';
      return childrenOf(current)
        .map((child) => collect(child, level + 1))
        .join('');
    };
    return collect(node, depth);
  }
}

type Mark = { type: string; href: string | undefined };
const marksOf = (node: AdfNode): Mark[] =>
  (Array.isArray(node.marks) ? node.marks.filter(isNode) : []).map((mark) => ({
    type: typeOf(mark),
    href: stringOf(attr(mark, 'href')),
  }));
const marksKey = (node: AdfNode) => JSON.stringify(marksOf(node));

// Code takes the text as it is and drops the other marks; marks without Markdown keep their text; outer whitespace stays outside the delimiters.
function marked(text: string, marks: readonly Mark[], atStart: boolean): string {
  if (marks.some((mark) => mark.type === 'code')) return text === '' ? '' : codeSpan(text);
  const wraps = MARK_ORDER.flatMap((type) => marks.filter((mark) => mark.type === type));
  const core = text.trim();
  const lead = text.slice(0, text.length - text.trimStart().length);
  const trail = text.slice(text.trimEnd().length);
  if (wraps.length === 0 || core === '') return escapeText(text, atStart);
  let inner = escapeText(core, false);
  for (const mark of wraps) {
    if (mark.type === 'em') inner = `_${inner}_`;
    else if (mark.type === 'strong') inner = `**${inner}**`;
    else if (mark.type === 'strike') inner = `~~${inner}~~`;
    else if (mark.href !== undefined) inner = `[${inner}](${destination(mark.href)})`;
  }
  return `${escapeText(lead, atStart)}${inner}${escapeText(trail, false)}`;
}

function card(node: AdfNode): string {
  const url = stringOf(attr(node, 'url'));
  return url ? autolink(url) : '[link]';
}

// A file (or a link) is named, since phase 1 imports no attachments; an external image is shown.
function media(node: AdfNode): string {
  const alt = stringOf(attr(node, 'alt'));
  const url = stringOf(attr(node, 'url'));
  if (attr(node, 'type') === 'external' && url)
    return `![${escapeChars(alt ?? '')}](${destination(url)})`;
  const name = alt || stringOf(attr(node, 'id'));
  return name ? `[attachment: ${escapeChars(name)}]` : '[attachment]';
}

// Milliseconds since the epoch as a date; anything else as its raw text.
function date(timestamp: unknown): string {
  const raw =
    typeof timestamp === 'string'
      ? timestamp
      : typeof timestamp === 'number'
        ? String(timestamp)
        : '';
  if (!/^\d{1,16}$/.test(raw)) return raw;
  const value = new Date(Number(raw));
  return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : raw;
}

// GitHub-flavoured Markdown for an Atlassian Document Format value (facts §5, decision 20). Pure: never throws, never reads anything but its argument; at most MAX_LENGTH characters.
export function adfToMarkdown(adf: unknown): { markdown: string; unknownNodes: string[] } {
  if (!isNode(adf)) return { markdown: '', unknownNodes: [] };
  const report: Report = { unknownNodes: [], tooDeep: false, tooLong: false };
  const markdown = new Renderer(report).block(adf, 0);
  return { markdown, unknownNodes: report.unknownNodes };
}
