import { Editor } from '@tiptap/core';
import corpus from './description-corpus.json';
import { blocksOf, drawn, loadDescription, saveDescription } from './description-save';
import { descriptionExtensions } from './description-schema';

// The fidelity test of the description editor (design 2026-11-24, "Verification"): the spike's corpus of 63 documents, run through the real editor and the real save on the pinned packages. It fails on any change or loss of content after load and save, and on any other line changing after an edit in a paragraph, two paragraphs, a list item or a table cell. A document that still cannot be clean opens that block as "Kept as Markdown", and the counts below pin which.

// jsdom draws nothing: ProseMirror asks for rectangles when it scrolls a selection into view.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const editorFor = (markdown: string) =>
  new Editor({
    element: document.createElement('div'),
    extensions: descriptionExtensions(),
    content: markdown,
    contentType: 'markdown',
    injectCSS: false,
  });

/** Appends " (edited)" to the end of a textblock picked by `where`, as a person typing there would; the number of places edited, 0 when the document has none. */
function editAt(editor: Editor, where: Edit, nth = 0): number {
  const doc = editor.state.doc;
  const targets: number[] = [];
  if (where === 'paragraph' || where === 'two paragraphs') {
    let offset = 0;
    doc.forEach((child) => {
      const isText =
        (child.type.name === 'paragraph' || child.type.name === 'rawMarkdown') &&
        child.textContent.trim() &&
        !(
          child.type.name === 'rawMarkdown' &&
          /^\s*([-*+]|\d+[.)]|\||<|#|>)/.test(child.textContent)
        );
      if (isText) targets.push(offset + child.nodeSize - 1);
      offset += child.nodeSize;
    });
    if (where === 'paragraph') targets.splice(1);
    else if (targets.length < 2) return 0;
    else targets.splice(1, targets.length - 2);
  } else {
    const parent = where === 'list item' ? /^(listItem|taskItem)$/ : /^(tableCell|tableHeader)$/;
    doc.descendants((node, pos, inside) => {
      if (
        node.type.name === 'paragraph' &&
        inside &&
        parent.test(inside.type.name) &&
        node.textContent.trim()
      )
        targets.push(pos + node.nodeSize - 1);
      return true;
    });
    // The first one by default, as the spike measured; `nth` picks another, nested items and body cells included.
    targets.splice(0, targets.length, ...targets.slice(nth, nth + 1));
  }
  if (!targets.length) return 0;
  let tr = editor.state.tr;
  for (const at of targets.sort((a, b) => b - a))
    tr = tr.insert(at, editor.schema.text(' (edited)'));
  editor.view.dispatch(tr);
  return targets.length;
}

const EDITS = ['paragraph', 'two paragraphs', 'list item', 'table cell'] as const;
type Edit = (typeof EDITS)[number];

/** Lines that differ between two texts (a line diff by longest common subsequence). */
function changedLines(a: string, b: string): number {
  const x = a.split('\n');
  const y = b.split('\n');
  const dp = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      dp[i]![j] = x[i] === y[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  return x.length + y.length - 2 * dp[0]![0]!;
}

/** Lines changed beyond the edited ones (one removed and one added per edit), with a dropped final newline not counted. */
const churn = (before: string, after: string, edits: number) => {
  const norm = (text: string) => text.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  return Math.max(0, changedLines(norm(before), norm(after)) - 2 * edits);
};

interface Row {
  name: string;
  kept: number;
  /** Blocks kept by the drawing check alone, as in the spike, before lists and tables were checked part by part. */
  keptByDrawing: number;
  identical: boolean;
  /** Tiptap's own round trip, without this module: same bytes, same drawing, or changed. */
  plain: 'identical' | 'same drawing' | 'changed';
  edits: Partial<Record<Edit, { plain: number; keep: number; edited: string }>>;
}

function measure(name: string, markdown: string): Row {
  const plainEditor = editorFor(markdown);
  const once = plainEditor.getMarkdown();
  plainEditor.destroy();
  const editor = editorFor('');
  const base = loadDescription(editor, markdown);
  const saved = saveDescription(editor, base);
  editor.destroy();
  const check = editorFor('');
  const keptByDrawing = blocksOf(check, markdown.replace(/\r\n/g, '\n'), { parts: false }).filter(
    (block) => block.kept,
  ).length;
  check.destroy();
  const row: Row = {
    name,
    kept: base.kept,
    keptByDrawing,
    identical: saved === markdown,
    plain:
      once === markdown
        ? 'identical'
        : drawn(once) === drawn(markdown)
          ? 'same drawing'
          : 'changed',
    edits: {},
  };
  for (const where of EDITS) {
    const alone = editorFor(markdown);
    const n1 = editAt(alone, where);
    const plain = n1 ? churn(markdown, alone.getMarkdown(), n1) : 0;
    alone.destroy();
    const kept = editorFor('');
    const loaded = loadDescription(kept, markdown);
    const n2 = editAt(kept, where);
    if (n2) {
      const edited = saveDescription(kept, loaded);
      row.edits[where] = { plain, keep: churn(markdown, edited, n2), edited };
    }
    kept.destroy();
  }
  return row;
}

const rows = corpus.map(({ name, markdown }) => measure(name, markdown));

/** Every list item paragraph (nested ones too) and every table cell of every document, each edited alone in a fresh editor: the lines changed beyond it. */
function everyPlace(where: 'list item' | 'table cell') {
  const dirty: string[] = [];
  let places = 0;
  for (const { name, markdown } of corpus) {
    for (let nth = 0; ; nth++) {
      const editor = editorFor('');
      const base = loadDescription(editor, markdown);
      const edited = editAt(editor, where, nth);
      if (edited) {
        places++;
        const out = saveDescription(editor, base);
        const extra = churn(markdown, out, edited);
        if (extra) dirty.push(`${name}, ${where} ${nth + 1}: ${extra} other lines\n${out}`);
      }
      editor.destroy();
      if (!edited) break;
    }
  }
  return { dirty, places };
}
const tally = (where: Edit, key: 'plain' | 'keep') => {
  const has = rows.filter((row) => row.edits[where]);
  return `${has.filter((row) => row.edits[where]?.[key] === 0).length} of ${has.length}`;
};

describe('the description corpus', () => {
  it('has the 63 documents of the spike', () => {
    expect(rows.length).toBe(63);
  });

  it('gives back every document byte for byte when it is opened and saved untouched', () => {
    expect(rows.filter((row) => !row.identical).map((row) => row.name)).toEqual([]);
  });

  it('changes no other line when a paragraph, two paragraphs, a list item or a table cell is edited', () => {
    const dirty = rows.flatMap((row) =>
      Object.entries(row.edits)
        .filter(([, edit]) => edit.keep !== 0)
        .map(([where, edit]) => `${row.name}, ${where}: ${edit.keep} other lines\n${edit.edited}`),
    );
    expect(dirty).toEqual([]);
    expect(EDITS.map((where) => `${where}: ${tally(where, 'keep')}`)).toEqual([
      'paragraph: 37 of 37',
      'two paragraphs: 12 of 12',
      'list item: 15 of 15',
      'table cell: 6 of 6',
    ]);
  });

  it('changes no other line when any one list item, nested or not, or any one table cell is edited', () => {
    const items = everyPlace('list item');
    const cells = everyPlace('table cell');
    expect([...items.dirty, ...cells.dirty]).toEqual([]);
    expect([items.places, cells.places]).toEqual([PLACES.items, PLACES.cells]);
  });

  it('keeps every edit it was given: the text is there, drawn, as often as it was typed', () => {
    const lost = rows.flatMap((row) =>
      Object.entries(row.edits)
        .filter(([where, edit]) => {
          const times = where === 'two paragraphs' ? 2 : 1;
          return (drawn(edit.edited).match(/\(edited\)/g) ?? []).length !== times;
        })
        .map(([where]) => `${row.name}, ${where}`),
    );
    expect(lost).toEqual([]);
  });

  it('opens as "Kept as Markdown" exactly the blocks it cannot write back as they came', () => {
    const kept = Object.fromEntries(
      rows.filter((row) => row.kept).map((row) => [row.name, row.kept]),
    );
    expect(kept).toEqual(KEPT);
    // Where the part-by-part check keeps more than the drawing check did: a list whose items do not come back as written.
    const byParts = rows
      .filter((row) => row.kept !== row.keptByDrawing)
      .map((row) => [row.name, row.keptByDrawing, row.kept]);
    expect(byParts).toEqual(KEPT_BY_PARTS);
  });
});

/** The blocks of the corpus that open as "Kept as Markdown", by document. */
const KEPT: Record<string, number> = {
  'Assistant wrote this': 2,
  'Code block inside a list': 1,
  'Code containing backticks': 1,
  Entities: 1,
  'HTML comment': 1,
  'Inline HTML': 1,
  'Loose list (blank lines between items)': 1,
  'Over-escaping risks': 1,
  'Raw HTML block <details>': 2,
  'Reference-style links': 3,
  'Tabs as indentation': 1,
  'Task and plain items mixed': 1,
};
/** Documents where checking lists and tables part by part keeps a block the drawing check let through: [name, by drawing, in all]. */
const KEPT_BY_PARTS: [string, number, number][] = [['Tabs as indentation', 0, 1]];
/** How many list item paragraphs and table cells the corpus has outside kept blocks: each is edited alone. */
const PLACES = { items: 47, cells: 44 };
