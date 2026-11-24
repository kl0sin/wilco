import { createRequire } from 'node:module';

// The two checks every description edit is held to (fix rounds 2 and 3), with no expectation written per case:
// 1. Every line outside the units the edit touched is byte for byte as it was, line ending included; a blank line, an added line and the final line ending count too. A unit is a top-level block, or one item of a top-level list, or one row of a table, as marked reads the source.
// 2. The stored Markdown, drawn as the read view draws it, holds what the editor showed when the person saved, in the strict canonical form the save itself checks (blocks kept as their Markdown source are left out: they are the person's source, verbatim).
// `canonical` runs in the page (it is handed to page.evaluate), so it uses the DOM and nothing from its module's scope.

const markedFrom = createRequire(new URL('../apps/web/package.json', import.meta.url))(
  'marked',
) as {
  Marked: new (options: object) => {
    parse(markdown: string, options: { async: false }): string;
    lexer(markdown: string): { type: string; raw: string; items?: { raw: string }[] }[];
  };
};
const marked = new markedFrom.Marked({ gfm: true });

/** The stored Markdown as marked draws it, with the kept blocks' source taken out (they are compared by bytes, not drawing). */
export function readView(markdown: string, kept: readonly string[]): string {
  let text = markdown.replace(/\r\n?/g, '\n');
  for (const block of kept) text = text.replace(block.replace(/\r\n?/g, '\n'), '\n\n');
  return marked.parse(text, { async: false });
}

/** The one canonical drawing, shared with the save's own read-back: code text verbatim, link addresses, hard breaks apart from soft ones, block types, nesting, list boundaries and task states. */
export { canonical } from '../apps/web/src/app/issues/description-drawing.js';

/** The units of a source as marked cuts it: line ranges [first, last] of each top-level block, each top-level list item and each table row. */
export function unitsOf(markdown: string): [number, number][] {
  const text = markdown.replace(/\r\n?/g, '\n');
  const units: [number, number][] = [];
  let line = 0;
  const lines = (raw: string) => raw.replace(/\n+$/, '').split('\n').length;
  for (const token of marked.lexer(text)) {
    if (token.type === 'space') {
      line += token.raw.split('\n').length - 1;
      continue;
    }
    if (token.type === 'list' && token.items) {
      let at = line;
      for (const item of token.items) {
        const n = lines(item.raw);
        units.push([at, at + n - 1]);
        at += item.raw.split('\n').length - 1;
      }
    } else if (token.type === 'table') {
      const n = lines(token.raw);
      units.push([line, line + 1]); // the header with its delimiter row
      for (let i = 2; i < n; i++) units.push([line + i, line + i]);
    } else units.push([line, line + lines(token.raw) - 1]);
    line += token.raw.split('\n').length - 1;
  }
  return units;
}

/** The lines of each text, each with its own ending, so an ending that changed is a line that changed. */
const withEndings = (text: string) => text.split(/(?<=\n)|(?<=\r)(?!\n)/);

/** The lines that changed, by longest common subsequence of the lines with their endings: each original line that did not survive (`gone`), and each new line with the index of the original line it was put before (`added`). */
export function linesChanged(before: string, after: string): { gone: number[]; added: number[] } {
  const x = withEndings(before);
  const y = withEndings(after);
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let end = 0;
  while (
    end < x.length - start &&
    end < y.length - start &&
    x[x.length - 1 - end] === y[y.length - 1 - end]
  )
    end++;
  const a = x.slice(start, x.length - end);
  const b = y.slice(start, y.length - end);
  const w = b.length + 1;
  const dp = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i * w + j] =
        a[i] === b[j]
          ? dp[(i + 1) * w + j + 1]! + 1
          : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!);
  const gone: number[] = [];
  const added: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) gone.push(start + i++);
    else {
      added.push(start + i);
      j++;
    }
  }
  while (i < a.length) gone.push(start + i++);
  while (j++ < b.length) added.push(start + i);
  return { gone, added };
}

/** The original lines that did not survive, by index. */
export const linesGone = (before: string, after: string) => linesChanged(before, after).gone;

/** How many units the changed lines belong to. A changed line of text belongs to its own unit; a blank line that changed belongs to a unit deleted beside it, else, like a line added and the final line ending, to the unit of the nearest line of text before it (the first unit when there is none), so they count too. */
export function unitsTouched(before: string, after: string): number {
  const text = before.replace(/\r\n?/g, '\n').split('\n');
  const units = unitsOf(before);
  const unitAt = (line: number) =>
    units.findIndex(([first, last]) => line >= first && line <= last);
  const owner = (line: number) => {
    for (let at = Math.min(line, text.length - 1); at >= 0; at--)
      if (text[at]?.trim()) return unitAt(at);
    return units.length ? 0 : -1;
  };
  const touched = new Set<number>();
  const { gone, added } = linesChanged(before, after);
  const goneText = new Set(gone.filter((at) => text[at]?.trim()));
  for (const at of gone)
    touched.add(
      goneText.has(at)
        ? unitAt(at)
        : // A blank line that went with a unit around it (a block deleted with its separator) is that unit's.
          goneText.has(at + 1)
          ? unitAt(at + 1)
          : goneText.has(at - 1)
            ? unitAt(at - 1)
            : owner(at),
    );
  for (const at of added) touched.add(owner(at - 1));
  return touched.size;
}
