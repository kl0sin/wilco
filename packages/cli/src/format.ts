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

// The text in lines of at most `width` characters, broken between words only: a word longer than a line stays whole on a line of its own. Lines after the first start with `hang` spaces. An infinite width (a pipe) never breaks.
// ponytail: counts UTF-16 units, so a wide character (CJK, emoji) counts as one or two; a real width table if people write those in titles.
export function wrap(text: string, width: number, hang = 0): string[] {
  if (!Number.isFinite(width) || text.length <= width) return [text];
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/ +/)) {
    const room = width - (lines.length > 0 ? hang : 0);
    if (line !== '' && line.length + 1 + word.length > room) {
      lines.push(line);
      line = word;
    } else line = line === '' ? word : `${line} ${word}`;
  }
  lines.push(line);
  return lines.map((each, i) => (i === 0 ? each : `${' '.repeat(hang)}${each}`));
}

const GAP = '  ';
const LAST_AT_LEAST = 20;

// Rows as aligned columns two spaces apart; the last column wraps in the room left, under itself. With `header`, the first row is the column names, dim on a terminal.
export function table(
  rows: readonly (readonly string[])[],
  width: number,
  { header = false, style = PLAIN }: { header?: boolean; style?: Style } = {},
): string[] {
  const first = rows[0];
  if (first === undefined) return [];
  const widths = first
    .slice(0, -1)
    .map((_, column) => Math.max(...rows.map((row) => (row[column] ?? '').length)));
  const lead = widths.reduce((sum, each) => sum + each + GAP.length, 0);
  const room = Math.max(width - lead, LAST_AT_LEAST);
  return rows.flatMap((row, at) => {
    const start = widths.map((each, column) => (row[column] ?? '').padEnd(each) + GAP).join('');
    const lines = wrap(row[row.length - 1] ?? '', room).map((part, i) =>
      `${i === 0 ? start : ' '.repeat(lead)}${part}`.trimEnd(),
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
