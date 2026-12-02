import { Editor } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import corpus from './description-corpus.json';
import hostile from './description-hostile.json';
import mentions from './description-mentions.json';
import { blocksOf, loadDescription, saveDescription } from './description-save';
import { descriptionExtensions } from './description-schema';

// The fidelity test of the description editor (design 2026-11-24, "Verification"; review fix round 1): the spike's corpus of 63 documents and the review's hostile ones (CRLF, mixed line endings, hard-wrapped paragraphs and items, autolinks, `<br>` in a table, `*` and `+` nested lists, `[X]`, escapes), run through the real editor and the real save on the pinned packages, and judged by bytes: a document opened and saved untouched comes back byte for byte; after typing into a paragraph, the middle of one, any list item or any table cell, the result less the typed text is the document byte for byte; a new list item adds its own line and changes no other; a ticked box changes its own line only. A block that still cannot be written back that way opens as "Kept as Markdown", and the counts below pin which. Typing in a real browser is the flow `e2e/flows/description-fidelity.spec.ts`.

// jsdom draws nothing: ProseMirror asks for rectangles when it scrolls a selection into view.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const DOCUMENTS = [...corpus, ...hostile];
const TYPED = ' (edited)';

function opened(markdown: string) {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: descriptionExtensions(),
    injectCSS: false,
  });
  const base = loadDescription(editor, markdown);
  return { editor, base, save: () => saveDescription(editor, base) };
}

type Kind = 'paragraph' | 'middle' | 'two paragraphs' | 'list item' | 'table cell';

/** The places `kind` types at: positions in the document, after which the text goes. */
function places(doc: ProseNode, kind: Kind): number[] {
  const out: number[] = [];
  if (kind === 'list item' || kind === 'table cell') {
    const parent = kind === 'list item' ? /^(listItem|taskItem)$/ : /^(tableCell|tableHeader)$/;
    doc.descendants((node, pos, inside) => {
      if (
        node.type.name === 'paragraph' &&
        inside &&
        parent.test(inside.type.name) &&
        node.textContent.trim()
      )
        out.push(pos + node.nodeSize - 1);
      return true;
    });
    return out;
  }
  let offset = 0;
  doc.forEach((child) => {
    const text = child.textContent;
    if ((child.type.name === 'paragraph' || child.type.name === 'rawMarkdown') && text.trim()) {
      if (kind === 'middle') {
        // After the first word: inside the text, not at its end.
        let found = -1;
        child.descendants((node, pos) => {
          if (found < 0 && node.isText && node.text) {
            const space = node.text.indexOf(' ', 1);
            if (space > 0) found = offset + 1 + pos + space;
          }
          return found < 0;
        });
        if (found >= 0) out.push(found);
      } else out.push(offset + child.nodeSize - 1);
    }
    offset += child.nodeSize;
  });
  if (kind === 'two paragraphs') return out.length < 2 ? [] : [out[0]!, out[out.length - 1]!];
  return out.slice(0, 1);
}

const count = (text: string, part: string) => text.split(part).length - 1;

interface Result {
  name: string;
  kept: number;
  untouched: boolean;
  /** Each typed edit: where, and whether the result less the typed text is the source byte for byte. */
  typed: { kind: Kind; nth: number; clean: boolean; out: string }[];
  /** A new list item after the first one: no line of the source lost or changed. */
  newItem: { clean: boolean; out: string } | null;
  /** The first box ticked or unticked: its own line changed, nothing else. */
  tick: { clean: boolean; out: string } | null;
}

function lines(text: string) {
  return text.split('\n');
}

/** Whether every line of `before` is in `after`, in order (the rest of `after` is added). */
function keepsEveryLine(before: string, after: string, added: (line: string) => boolean): boolean {
  const x = lines(before);
  const y = lines(after);
  let i = 0;
  for (const line of y) {
    if (i < x.length && line === x[i]) i++;
    else if (!added(line)) return false;
  }
  return i === x.length;
}

function measure(name: string, markdown: string): Result {
  const first = opened(markdown);
  const result: Result = {
    name,
    kept: first.base.kept,
    untouched: first.save() === markdown,
    typed: [],
    newItem: null,
    tick: null,
  };
  const doc = first.editor.state.doc;
  first.editor.destroy();
  for (const kind of [
    'paragraph',
    'middle',
    'two paragraphs',
    'list item',
    'table cell',
  ] as const) {
    const all = places(doc, kind);
    // Every place, or in a very long document its first and last few (each place is a fresh editor).
    const some = all.length > 16 ? [...all.slice(0, 8), ...all.slice(-8)] : all;
    const each = kind === 'two paragraphs' ? [all] : some.map((at) => [at]);
    each.forEach((at, nth) => {
      if (!at.length) return;
      const { editor, save } = opened(markdown);
      let tr = editor.state.tr;
      for (const pos of [...at].sort((a, b) => b - a)) tr = tr.insertText(TYPED, pos);
      editor.view.dispatch(tr);
      const out = save();
      const clean = count(out, TYPED) === at.length && out.split(TYPED).join('') === markdown;
      result.typed.push({ kind, nth, clean, out: clean ? '' : out });
      editor.destroy();
    });
  }
  // Enter at the end of the first item that ends with its text (Enter in an item followed by its own nested list or code moves them into the new item).
  let item: number | undefined;
  doc.descendants((node, pos, inside) => {
    if (
      item === undefined &&
      node.type.name === 'paragraph' &&
      inside &&
      /^(listItem|taskItem)$/.test(inside.type.name) &&
      inside.lastChild === node &&
      node.textContent.trim()
    )
      item = pos + node.nodeSize - 1;
    return item === undefined;
  });
  if (item !== undefined) {
    const { editor, save } = opened(markdown);
    editor.commands.setTextSelection(item);
    const type = editor.state.selection.$from.node(-1).type.name;
    editor.commands.splitListItem(type);
    editor.commands.insertContent('(new)');
    const out = save();
    result.newItem = {
      clean:
        count(out, '(new)') === 1 &&
        keepsEveryLine(
          markdown.replace(/\r\n/g, '\n'),
          out.replace(/\r\n/g, '\n'),
          (line) => line.includes('(new)') || !line.replace(/^[\s>]*/, ''),
        ),
      out,
    };
    editor.destroy();
  }
  let box = -1;
  doc.descendants((node, pos) => {
    if (box < 0 && node.type.name === 'taskItem') box = pos;
    return box < 0;
  });
  if (box >= 0) {
    const { editor, save } = opened(markdown);
    const node = editor.state.doc.nodeAt(box)!;
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(box, undefined, {
        ...node.attrs,
        checked: !node.attrs['checked'],
      }),
    );
    const out = save();
    const x = lines(markdown);
    const y = lines(out);
    const changed = x.flatMap((line, i) => (line === y[i] ? [] : [[line, y[i] ?? '']]));
    result.tick = {
      clean:
        x.length === y.length &&
        changed.length === 1 &&
        changed[0]![0]!.replace(/\[[ xX]\]/, '[?]') === changed[0]![1]!.replace(/\[[ xX]\]/, '[?]'),
      out,
    };
    editor.destroy();
  }
  return result;
}

const results = DOCUMENTS.map(({ name, markdown }) => measure(name, markdown));
const mentionResults = mentions.map(({ name, markdown }) => measure(name, markdown));
const tally = (kind: Kind) => {
  const all = results.flatMap((result) => result.typed.filter((edit) => edit.kind === kind));
  return `${kind}: ${all.filter((edit) => edit.clean).length} of ${all.length}`;
};

describe('the description corpus', () => {
  it('has the 63 documents of the spike, the 3 of the files and the 43 of the review', () => {
    expect([corpus.length, hostile.length]).toEqual([66, 43]);
  });

  it('gives back every document byte for byte when it is opened and saved untouched, line endings included', () => {
    expect(results.filter((result) => !result.untouched).map((result) => result.name)).toEqual([]);
  });

  it('changes no other byte when text is typed into a paragraph, the middle of one, two paragraphs, any list item or any table cell', () => {
    const dirty = results.flatMap((result) =>
      result.typed
        .filter((edit) => !edit.clean)
        .map(
          (edit) => `${result.name}, ${edit.kind} ${edit.nth + 1}:\n${JSON.stringify(edit.out)}`,
        ),
    );
    expect(dirty).toEqual([]);
    expect(
      (['paragraph', 'middle', 'two paragraphs', 'list item', 'table cell'] as const).map(tally),
    ).toEqual(TALLY);
  });

  it('adds a new list item on its own line and loses or changes no other line, in the list’s own marker', () => {
    const dirty = results.flatMap((result) =>
      result.newItem && !result.newItem.clean
        ? [`${result.name}:\n${JSON.stringify(result.newItem.out)}`]
        : [],
    );
    expect(dirty).toEqual([]);
    expect(results.filter((result) => result.newItem).length).toBe(NEW_ITEMS);
  });

  it('changes the ticked box’s line only, and only its box', () => {
    const dirty = results.flatMap((result) =>
      result.tick && !result.tick.clean
        ? [`${result.name}:\n${JSON.stringify(result.tick.out)}`]
        : [],
    );
    expect(dirty).toEqual([]);
    expect(results.filter((result) => result.tick).length).toBe(TICKS);
  });

  it('opens as "Kept as Markdown" exactly the blocks it cannot draw or write back as they came', () => {
    const kept = Object.fromEntries(
      results.filter((result) => result.kept).map((result) => [result.name, result.kept]),
    );
    expect(kept).toEqual(KEPT);
  });

  it('keeps a pasted link to an address a link may not keep as its text, and checks a paste as it checks a load', () => {
    const { editor } = opened('');
    const blocks = blocksOf(
      editor,
      'Click [here](javascript:alert(1)) or [ok](https://example.com).',
      { parts: false },
    );
    expect(JSON.stringify(blocks[0]?.nodes)).not.toContain('javascript:');
    expect(JSON.stringify(blocks[0]?.nodes)).toContain('https://example.com');
    editor.destroy();
  });
});

// Mentions in the stored form (For you design, "The documents already stored"): the 106 above hold none; these hold them alone, in a list item, a table cell, beside a link, with an escaped label, and mention-shaped in code, which stays code.
describe('the description corpus with mentions', () => {
  it('gives back every document byte for byte, and opens none of them as "Kept as Markdown"', () => {
    expect(
      mentionResults.filter((result) => !result.untouched).map((result) => result.name),
    ).toEqual([]);
    expect(mentionResults.filter((result) => result.kept).map((result) => result.name)).toEqual([]);
  });

  it('changes no other byte when text is typed anywhere, a new item is added or a box ticked', () => {
    const dirty = mentionResults.flatMap((result) => [
      ...result.typed
        .filter((edit) => !edit.clean)
        .map(
          (edit) => `${result.name}, ${edit.kind} ${edit.nth + 1}:\n${JSON.stringify(edit.out)}`,
        ),
      ...(result.newItem && !result.newItem.clean ? [`${result.name}: new item`] : []),
      ...(result.tick && !result.tick.clean ? [`${result.name}: tick`] : []),
    ]);
    expect(dirty).toEqual([]);
    expect(mentionResults.flatMap((result) => result.typed).length).toBeGreaterThan(20);
  });
});

/** Every typed place of the documents above, all clean. */
const TALLY = [
  'paragraph: 76 of 76',
  'middle: 59 of 59',
  'two paragraphs: 41 of 41',
  'list item: 109 of 109',
  'table cell: 76 of 76',
];
/** Documents with a list that took a new item, and with a box that was ticked. */
const NEW_ITEMS = 32;
const TICKS = 8;
/** The blocks that open as "Kept as Markdown", by document. */
const KEPT: Record<string, number> = {
  // Raw HTML, comments and entities: drawn as they are only by marked.
  'Assistant wrote this': 4,
  Entities: 1,
  'H10 entities': 1,
  'H25 html then markdown no blank': 1,
  'H9 raw html, inline html, comments': 3,
  'HTML comment': 1,
  'Inline HTML': 1,
  'Over-escaping risks': 1,
  'Raw HTML block <details>': 2,
  // Footnotes and reference links with their definitions: the serializer would write them as escaped text.
  'Footnote-like line': 2,
  'H11 references and footnotes': 4,
  'H43 three-space hard break and escapes': 2,
  'Reference-style links': 3,
  // A link to an address a link may not keep.
  'H12 javascript link': 1,
  'Unsafe links': 1,
  // A table whose cells marked cuts otherwise than the editor (`x||y` in code).
  'H6 table escaped pipes and code': 1,
  // Lists the editor nests or numbers otherwise than marked draws them: a 0 start, an ordered list under a bullet at its content column, a bullet under a number at two spaces, task and plain items in one list.
  'H31 ordered from 0 and )': 1,
  'H7 nested 4 levels mixed': 1,
  'H41 ordered with a 2-space bullet': 1,
  'Task and plain items mixed': 1,
};
