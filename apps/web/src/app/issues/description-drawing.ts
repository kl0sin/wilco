/**
 * A drawing as a string of its structure and text, the one canonical form that the save's read-back and the browser flows' oracle (`e2e/description-oracle.ts`) both compare (fix round 3): block types, list kinds, nesting and boundaries (two lists are two lists), task states, hard breaks (`␤`) apart from soft ones (a space), the words with the marks and link addresses on them as sets (nesting order and spaces at mark edges do not count), and a code block's text verbatim, every line and every space. `html` is the editor's DOM (`fromEditor`: its kept blocks and ProseMirror's placeholders left out) or what marked draws. It uses nothing from its module's scope, so a browser flow can hand it to the page as it is.
 */
export function canonical({ html, fromEditor }: { html: string; fromEditor: boolean }): string {
  // Parsed in the inert document templates use (one per page, no window): nothing in it loads or runs, as an <img onerror> in a description's raw HTML would on the page.
  const root = document.createElement('template').content.ownerDocument.createElement('div');
  root.innerHTML = html;
  const out: string[] = [];
  const text = (value: string, marks: readonly string[]) => {
    if (!value) return;
    const last = out[out.length - 1];
    // A space carries no mark a reader sees: it goes with the words before it.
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
    if (node.nodeType === 3) return text(node.textContent ?? '', marks);
    if (node.nodeType !== 1) return;
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (
      fromEditor &&
      (element.classList.contains('wl-kept') || element.hasAttribute('data-raw-markdown'))
    )
      return;
    // ProseMirror's own placeholders: the break that keeps an empty or line-ending textblock tall, and the image before it.
    if (
      element.classList.contains('ProseMirror-trailingBreak') ||
      element.classList.contains('ProseMirror-separator')
    )
      return;
    if (element.hasAttribute('data-soft-break')) return text(' ', marks);
    if (tag === 'br') return void out.push('␤');
    if (tag === 'label' || tag === 'input' || tag === 'colgroup') return;
    // A code block's text exactly, its last line break aside (marked ends it with one): encoded, so nothing below collapses it.
    if (tag === 'pre')
      return void out.push(
        `<pre>${encodeURIComponent((element.textContent ?? '').replace(/\n$/, ''))}</pre>`,
      );
    const children = (inner = marks) => element.childNodes.forEach((child) => walk(child, inner));
    const wrap = (name: string) => {
      out.push(`<${name}>`);
      children();
      out.push(`</${name}>`);
    };
    if (tag === 'p' && element.parentElement?.closest('li, td, th')) {
      if (element.parentElement.querySelector(':scope > p, :scope > div > p') !== element)
        out.push('¶');
      return children();
    }
    if (tag === 'li') {
      // The item's own box (marked puts it first in the item or in its first paragraph), never one of a task list nested in it.
      const input = element.querySelector<HTMLInputElement>(
        ':scope > input[type=checkbox], :scope > label > input[type=checkbox], :scope > p:first-child > input[type=checkbox]',
      );
      const box =
        element.getAttribute('data-checked') ??
        (input ? String(input.checked || input.hasAttribute('checked')) : null);
      return wrap(box === null ? 'li' : box === 'true' ? 'li[x]' : 'li[ ]');
    }
    if (tag === 'ol') {
      const start = element.getAttribute('start');
      return wrap(`ol${start && start !== '1' ? start : ''}`);
    }
    const named: Record<string, string> = {
      strong: 'b',
      b: 'b',
      em: 'i',
      i: 'i',
      s: 's',
      del: 's',
    };
    // A mention: the editor's atom and marked's link to the reserved form are the same words (the id is in neither drawing the editor makes).
    // The editor's link for a picture from another host stands for that picture.
    if (fromEditor && element.hasAttribute('data-image'))
      return void out.push(`<img ${element.getAttribute('data-image') ?? ''}>`);
    if (
      element.classList.contains('wl-mention') ||
      /^mention:user\//.test(element.getAttribute('href') ?? '')
    )
      return children([...marks, 'mention']);
    if (tag === 'a') return children([...marks, `a ${element.getAttribute('href') ?? ''}`]);
    const mark = named[tag];
    if (mark) return children([...marks, mark]);
    if (tag === 'code') return children([...marks, 'code']);
    if (tag === 'img') return void out.push(`<img ${element.getAttribute('src') ?? ''}>`);
    if (tag === 'td' || tag === 'th') return wrap('cell');
    if (
      ['p', 'ul', 'blockquote', 'table', 'tr', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(
        tag,
      )
    )
      return wrap(tag);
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
