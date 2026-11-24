import { createRequire } from 'node:module';

// The two checks every description edit is held to (fix round 2), with no expectation written per case:
// 1. Every line outside the units the edit touched is byte for byte as it was, line ending included. A unit is a top-level block, or one item of a top-level list, or one row of a table, as marked reads the source.
// 2. The stored Markdown, drawn as the read view draws it, holds what the editor showed when the person saved: the same blocks, list nesting, task states, links, marks and text (blocks kept as their Markdown source are left out: they are the person's source, verbatim).
// `canonical` runs in the page (it is handed to page.evaluate), so it uses the DOM and nothing from this file's scope.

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

/** A drawing as a string of its structure and text: blocks, list kinds and task states, and the words with the marks and links on them as sets (nesting order and spaces at mark edges do not count). Runs in the page, so it uses nothing from this file's scope. */
export function canonical({ html, fromEditor }: { html: string; fromEditor: boolean }): string {
  const root = document.createElement('div');
  root.innerHTML = html;
  const out: string[] = [];
  const text = (value: string, marks: readonly string[]) => {
    if (!value) return;
    const last = out[out.length - 1];
    if (!value.trim()) {
      if (last?.startsWith('{')) out[out.length - 1] = `${last} `;
      else out.push('{} ');
      return;
    }
    const key = `{${[...new Set(marks)].sort().join('|')}}`;
    if (last?.startsWith(key)) out[out.length - 1] = last + value;
    else out.push(key + value);
  };
  const walk = (node: Node, marks: readonly string[]): void => {
    if (node.nodeType === Node.TEXT_NODE) return text(node.textContent ?? '', marks);
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (
      fromEditor &&
      (node.classList.contains('wl-kept') || node.dataset['rawMarkdown'] !== undefined)
    )
      return;
    if (node.dataset['softBreak'] !== undefined) return text(' ', marks);
    // ProseMirror's own placeholders in the editor's DOM: the break that keeps an empty or line-ending textblock tall, and the image before it.
    if (
      node.classList.contains('ProseMirror-trailingBreak') ||
      node.classList.contains('ProseMirror-separator')
    )
      return;
    if (tag === 'br') return void out.push('␤');
    if (tag === 'label' || tag === 'input' || tag === 'colgroup') return;
    const children = (inner = marks) => node.childNodes.forEach((child) => walk(child, inner));
    const wrap = (name: string) => {
      out.push(`<${name}>`);
      children();
      out.push(`</${name}>`);
    };
    if (tag === 'p' && node.parentElement?.closest('li, td, th')) {
      if (node.parentElement.querySelector(':scope > p, :scope > div > p') !== node) out.push('¶');
      return children();
    }
    if (tag === 'li') {
      const input = node.querySelector<HTMLInputElement>('input[type=checkbox]');
      const box =
        node.dataset['checked'] ??
        (input ? String(input.checked || input.hasAttribute('checked')) : undefined);
      return wrap(box === undefined ? 'li' : box === 'true' ? 'li[x]' : 'li[ ]');
    }
    if (tag === 'ol')
      return wrap(
        `ol${node.getAttribute('start') && node.getAttribute('start') !== '1' ? node.getAttribute('start') : ''}`,
      );
    const named: Record<string, string> = {
      strong: 'b',
      b: 'b',
      em: 'i',
      i: 'i',
      s: 's',
      del: 's',
    };
    if (tag === 'a') return children([...marks, `a ${node.getAttribute('href') ?? ''}`]);
    if (named[tag]) return children([...marks, named[tag]!]);
    if (tag === 'code' && node.parentElement?.tagName !== 'PRE')
      return children([...marks, 'code']);
    if (
      [
        'p',
        'ul',
        'blockquote',
        'pre',
        'table',
        'tr',
        'hr',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
      ].includes(tag)
    )
      return wrap(tag);
    if (tag === 'img') return void out.push(`<img ${node.getAttribute('src') ?? ''}>`);
    if (tag === 'td' || tag === 'th') return wrap('cell');
    children();
  };
  root.childNodes.forEach((child) => walk(child, []));
  return out
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/ ?(\{[^}]*\}) ?/g, '$1')
    .replace(/ +(?=<|␤|¶|$)/g, '')
    .replace(/\{[^}]*\}(?=<|␤|¶|\{|$)/g, '')
    .replace(/<(p|h[1-6])><\/\1>/g, '')
    .trim();
}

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

/** The original lines that did not survive (a line diff by longest common subsequence), by index. */
export function linesGone(before: string, after: string): number[] {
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
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) gone.push(start + i++);
    else j++;
  }
  while (i < a.length) gone.push(start + i++);
  return gone;
}

/** How many units the lines that changed belong to (a blank line belongs to its neighbours, so a separator never counts). */
export function unitsTouched(before: string, after: string): number {
  const text = before.replace(/\r\n?/g, '\n').split('\n');
  const units = unitsOf(before);
  const touched = new Set<number>();
  for (const at of linesGone(before, after)) {
    if (!text[at]?.trim()) continue;
    const unit = units.findIndex(([first, last]) => at >= first && at <= last);
    touched.add(unit < 0 ? -1 - at : unit);
  }
  return touched.size;
}
