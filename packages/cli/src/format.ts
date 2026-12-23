// How the CLI prints: plain text sized to the terminal, whole words, no box drawing, and dates as the app writes them.

type Env = Record<string, string | undefined>;

// Bold and dim only, and only on a terminal: never when NO_COLOR is set (https://no-color.org), TERM is dumb, or the output goes to a file or a pipe.
export function colours(stream: { isTTY?: boolean }, env: Env = process.env): boolean {
  return stream.isTTY === true && !env['NO_COLOR'] && env['TERM'] !== 'dumb';
}

export type Style = { bold(text: string): string; dim(text: string): string };
export const PLAIN: Style = { bold: (text) => text, dim: (text) => text };
export const ANSI: Style = {
  bold: (text) => `\u001b[1m${text}\u001b[22m`,
  dim: (text) => `\u001b[2m${text}\u001b[22m`,
};

// What a terminal gives a character cluster: two columns for a wide one (East Asian Wide or Fullwidth: CJK, kana, Hangul, an emoji drawn as a picture), one for any other.
// ponytail: the main blocks of East Asian Width W and F, not the whole table; a rare wide symbol outside them counts one.
const WIDE =
  /^(?:[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}|.\ufe0f)/u;
const clusters = new Intl.Segmenter('en', { granularity: 'grapheme' });
const wide = (cluster: string) => WIDE.test(cluster);

// How many columns the text takes in a terminal.
export function columns(text: string): number {
  let count = 0;
  for (const { segment } of clusters.segment(text)) count += wide(segment) ? 2 : 1;
  return count;
}

// The places a line may break in a word: around each wide character, as text without spaces (Chinese, Japanese) breaks anywhere.
// ponytail: no rule keeps a closing mark such as 。 off the start of a line.
function pieces(word: string): string[] {
  const parts: string[] = [];
  for (const { segment } of clusters.segment(word)) {
    const last = parts.length - 1;
    if (last >= 0 && !wide(segment) && !wide(parts[last] ?? '')) parts[last] += segment;
    else parts.push(segment);
  }
  return parts;
}

// Pieces in lines of at most `width` columns: each joins its line after its `gap`, or starts the next line without it; a piece wider than a line stays whole on a line of its own, and the spaces that end a piece count only when another follows it. Lines after the first start with `hang` spaces.
function fill(parts: readonly { gap: string; text: string }[], width: number, hang: number) {
  const lines: string[] = [];
  let line = '';
  for (const { gap, text } of parts) {
    const room = width - (lines.length > 0 ? hang : 0);
    if (line !== '' && columns(line) + columns(gap) + columns(text.trimEnd()) > room) {
      lines.push(line);
      line = text;
    } else line = line === '' ? text : `${line}${gap}${text}`;
  }
  lines.push(line);
  return lines.map((each, i) => (i === 0 ? each : `${' '.repeat(hang)}${each}`));
}

// The text in lines of at most `width` columns, broken between words only (and around a wide character): a word longer than a line stays whole on a line of its own. Lines after the first start with `hang` spaces. An infinite width (a pipe) never breaks.
export function wrap(text: string, width: number, hang = 0): string[] {
  if (!Number.isFinite(width) || columns(text) <= width) return [text];
  return fill(
    text
      .split(/ +/)
      .flatMap((word) => pieces(word).map((part, i) => ({ gap: i === 0 ? ' ' : '', text: part }))),
    width,
    hang,
  );
}

const GAP = '  ';
const LAST_AT_LEAST = 20;
const UNDER = 2;
const padded = (text: string, width: number) =>
  text + ' '.repeat(Math.max(0, width - columns(text)));

// Text two spaces in, wrapped in the room left. A line the indent would push past the end starts without it, but a title's word wider than the whole line stays whole, two spaces in, as before.
const hung = (text: string, width: number, title = false) =>
  wrap(text, width - UNDER).map((line) =>
    columns(line) + UNDER > width && !(title && columns(line) > width)
      ? line
      : `${' '.repeat(UNDER)}${line}`,
  );

// Rows as aligned columns two spaces apart; the last column wraps in the room left, under itself. Where that room is under 20 columns, the last column goes under its row, two spaces in, and the row's other columns break between them, at the same cells in every row (worked out once from the column widths), the lines after the first two spaces in. With `header`, the first row is the column names, dim on a terminal.
export function table(
  rows: readonly (readonly string[])[],
  width: number,
  { header = false, style = PLAIN }: { header?: boolean; style?: Style } = {},
): string[] {
  const first = rows[0];
  if (first === undefined) return [];
  const widths = first
    .slice(0, -1)
    .map((_, column) => Math.max(...rows.map((row) => columns(row[column] ?? ''))));
  const lead = widths.reduce((sum, each) => sum + each + GAP.length, 0);
  const under = width - lead < LAST_AT_LEAST;
  const breaks: number[][] = [];
  let used = 0;
  widths.forEach((each, column) => {
    const line = breaks.at(-1);
    if (line && used + GAP.length + each <= width - (breaks.length > 1 ? UNDER : 0)) {
      line.push(column);
      used += GAP.length + each;
    } else {
      breaks.push([column]);
      used = each;
    }
  });
  return rows.flatMap((row, at) => {
    const cells = widths.map((each, column) => padded(row[column] ?? '', each));
    const last = row[row.length - 1] ?? '';
    const lines = under
      ? [
          ...breaks.flatMap((line, i) => {
            const text = line.map((column) => cells[column]).join(GAP);
            return i === 0 ? [text] : hung(text.trimEnd(), width);
          }),
          ...hung(last, width, true),
        ].map((line) => line.trimEnd())
      : wrap(last, width - lead).map((part, i) =>
          `${i === 0 ? cells.join(GAP) + GAP : ' '.repeat(lead)}${part}`.trimEnd(),
        );
    return header && at === 0 ? lines.map(style.dim) : lines;
  });
}

const DAY = 86_400_000;
const pad = (value: number) => String(value).padStart(2, '0');
const month = (at: Date) => at.toLocaleString('en-US', { month: 'short' });

// Days between two dates on this computer's calendar, whatever the hours in between.
function calendarDays(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(to) - day(from)) / DAY);
}

// When something last changed, as the app says it (apps/web/src/app/ui/format/last-change.ts), in this computer's zone: "Today, 14:35", "Yesterday", "Mon 16 Nov" within six days, "16 Nov" this year, "16 Nov 2025" before.
export function lastChange(at: Date, now = new Date()): string {
  if (Number.isNaN(at.getTime())) return '';
  const days = calendarDays(at, now);
  if (days === 0) return `Today, ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  if (days === 1) return 'Yesterday';
  const day = `${at.getDate()} ${month(at)}`;
  if (days > 1 && days <= 6) return `${at.toLocaleString('en-US', { weekday: 'short' })} ${day}`;
  return at.getFullYear() === now.getFullYear() ? day : `${day} ${at.getFullYear()}`;
}

// A day alone ("2026-12-01") as the app writes one: "1 Dec", with the year when it is not this year.
export function dayOf(date: string, now = new Date()): string {
  const [year, monthNumber, day] = date.split('-').map(Number);
  const at = new Date(year ?? 0, (monthNumber ?? 1) - 1, day ?? 1);
  const short = `${at.getDate()} ${month(at)}`;
  return at.getFullYear() === now.getFullYear() ? short : `${short} ${at.getFullYear()}`;
}

// The times wilco's tool texts write ("2026-12-10 14:02 UTC") as the app writes them, in this computer's zone.
export function localTimes(text: string, now = new Date()): string {
  return text.replace(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/g, (_, day: string, time: string) =>
    lastChange(new Date(`${day}T${time}:00Z`), now),
  );
}

// One line of Markdown as it reads: pictures as [picture: name], a link as its words (and its address when that is a web address other than the words), a mention as @name, emphasis, code marks and escapes dropped.
// An escaped mark is held as a private-use character while the marks are read, so `\*` never starts emphasis.
const HELD = 0xe000;
function inline(text: string): string {
  return text
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, (_, mark: string) =>
      String.fromCharCode(HELD + mark.charCodeAt(0)),
    )
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => `[picture${alt ? `: ${alt}` : ''}]`)
    .replace(/\[((?:[^\]\\]|\\.)*)\]\(([^)\s]+)[^)]*\)/g, (_, label: string, url: string) => {
      const words = label.replace(/\\(.)/g, '$1');
      return /^https?:/.test(url) && url !== words ? `${words} (${url})` : words;
    })
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(^|[^\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/[\ue000-\ue07f]/g, (held) => String.fromCharCode(held.charCodeAt(0) - HELD));
}

// A description or a comment, Markdown, as plain text: headings as their words, lists with "-", code blocks indented by four spaces and left as written.
// ponytail: line by line with regular expressions, not a Markdown parser; nested emphasis or a link that spans lines keeps a mark or two.
export function plainText(markdown: string): string {
  let code = false;
  return markdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        code = !code;
        return [];
      }
      if (code) return [`    ${line}`];
      return [inline(line.replace(/^#{1,6}\s+/, '').replace(/^(\s*)[*+]\s+/, '$1- '))];
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Plain text wrapped to the width, each line under itself: a list item or a quote hangs under its first word; code (four spaces in) is left as it is. Every line starts with `indent` spaces.
export function paragraphs(text: string, width: number, indent = 0): string[] {
  const margin = ' '.repeat(indent);
  return text.split('\n').flatMap((line) => {
    if (line.startsWith('    ') || line === '') return [`${margin}${line}`.trimEnd()];
    const lead = /^\s*(?:(?:[-+*]|\d+[.)]|>)\s+)?/.exec(line)?.[0] ?? '';
    return wrap(line.slice(lead.length), width - indent - lead.length).map(
      (part, i) => `${margin}${i === 0 ? lead : ' '.repeat(lead.length)}${part.trimStart()}`,
    );
  });
}
