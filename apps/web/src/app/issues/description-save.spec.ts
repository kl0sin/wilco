import { Editor, type JSONContent } from '@tiptap/core';
import { Marked } from 'marked';
import { loadDescription, pastedNodes, saveDescription } from './description-save';
import { SAFE_HREF, descriptionExtensions } from './description-schema';

Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

function open(markdown: string) {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: descriptionExtensions(),
    injectCSS: false,
  });
  const base = loadDescription(editor, markdown);
  return { editor, base, save: () => saveDescription(editor, base) };
}

/** Types `text` at the end of the textblock whose text is `where`. */
function typeAfter(editor: Editor, where: string, text: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent === where) at = pos + node.nodeSize - 1;
    return at < 0;
  });
  if (at < 0) throw new Error(`No textblock "${where}"`);
  editor.view.dispatch(editor.state.tr.insertText(text, at));
}

/** Replaces the text `what` (the first place it is found) with `with` as typing over a selection would. */
function typeOver(editor: Editor, what: string, typed: string) {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(what)) at = pos + node.text!.indexOf(what);
    return at < 0;
  });
  if (at < 0) throw new Error(`No text "${what}"`);
  editor.view.dispatch(editor.state.tr.insertText(typed, at, at + what.length));
}

/** The document without the list markers remembered from the source (a list made in the editor has none until it is saved and opened again). */
function shape(editor: Editor): JSONContent {
  const strip = (node: JSONContent): JSONContent => ({
    ...node,
    ...(node.attrs ? { attrs: { ...node.attrs, marker: null } } : {}),
    ...(node.content ? { content: node.content.map(strip) } : {}),
  });
  return strip(editor.getJSON());
}

/** The saved Markdown opens again as what the editor holds, and nothing in it as kept Markdown: the second check of the oracle, as a unit. */
function reopens(editor: Editor, saved: string) {
  const again = open(saved);
  return [again.base.kept, shape(again.editor)] as const;
}

/** The lines of `after` that differ from `before`, by index; the count when the number of lines changed. */
function changedLines(before: string, after: string): number[] | string {
  const a = before.split('\n');
  const b = after.split('\n');
  if (a.length !== b.length) return `${a.length} lines became ${b.length}`;
  return a.flatMap((line, i) => (line === b[i] ? [] : [i]));
}

/** What marked draws, as HTML. */
const drawnBy = (markdown: string) => new Marked({ gfm: true }).parse(markdown, { async: false });

/** The position at the start of the textblock whose text is `where`. */
function startOf(editor: Editor, where: string): number {
  let at = -1;
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isTextblock && node.textContent === where) at = pos + 1;
    return at < 0;
  });
  if (at < 0) throw new Error(`No textblock "${where}"`);
  return at;
}

describe('the description save', () => {
  it('reads a description’s raw HTML away from the page, on opening and on saving, so a handler in it never runs', () => {
    const own = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML')!;
    const onPage: string[] = [];
    Object.defineProperty(Element.prototype, 'innerHTML', {
      ...own,
      set(this: Element, html: string) {
        // An element of a document with a window loads what it holds (an <img> fetches and fires onerror) even while detached.
        if (this.ownerDocument.defaultView && html.includes('onerror')) onPage.push(html);
        own.set!.call(this, html);
      },
    });
    try {
      const { editor, save } = open('Intro\n\n<img src=x onerror="alert(1)">\n\nOutro\n');
      typeAfter(editor, 'Intro', ' more');
      expect(save()).toContain('onerror');
    } finally {
      Object.defineProperty(Element.prototype, 'innerHTML', own);
    }
    expect(onPage).toEqual([]);
  });

  it('draws the editor’s blocks for its comparisons away from the page, so no picture in them loads', () => {
    const own = Element.prototype.setAttribute;
    const loads: string[] = [];
    Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
      if (this.ownerDocument.defaultView && this.tagName === 'IMG' && name === 'src')
        loads.push(value);
      own.call(this, name, value);
    };
    try {
      const { editor, save } = open('Intro\n\n![map](https://example.com/map.png)\n\nOutro\n');
      typeAfter(editor, 'Intro', ' more');
      expect(save()).toContain('![map](https://example.com/map.png)');
    } finally {
      Element.prototype.setAttribute = own;
    }
    expect(loads).toEqual([]);
  });

  it('gives back what was not touched byte for byte, its style and line endings included', () => {
    const source = 'Title\r\n=====\r\n\r\n* one\r\n* two\r\n\r\n__bold__ and *it*  \r\n';
    const { editor, base, save } = open(source);
    expect([save(), base.kept]).toEqual([source, 0]);
    typeAfter(editor, 'two', ' more');
    expect(save()).toBe('Title\r\n=====\r\n\r\n* one\r\n* two more\r\n\r\n__bold__ and *it*  \r\n');
  });

  it('writes an edited list item with the author’s marker and leaves the other items alone', () => {
    const { editor, save } = open('+ one\n+ two\n+ three\n\nAfter.\n');
    typeAfter(editor, 'two', ' (2)');
    expect(save()).toBe('+ one\n+ two (2)\n+ three\n\nAfter.\n');
  });

  it('numbers a new item after the one before it, or repeats the number of a list of ones', () => {
    const counting = open('3. three\n4. four\n');
    counting.editor.commands.setTextSelection(counting.editor.state.doc.content.size - 2);
    counting.editor.commands.splitListItem('listItem');
    counting.editor.commands.insertContent('five');
    expect(counting.save()).toBe('3. three\n4. four\n5. five\n');
    const ones = open('1. one\n1. two\n');
    ones.editor.commands.setTextSelection(ones.editor.state.doc.content.size - 2);
    ones.editor.commands.splitListItem('listItem');
    ones.editor.commands.insertContent('three');
    expect(ones.save()).toBe('1. one\n1. two\n1. three\n');
  });

  it('keeps a loose list loose and a task list’s boxes when one item changes', () => {
    const tasks = open('- [ ] write the fix\n- [x] reproduce\n');
    typeAfter(tasks.editor, 'reproduce', ' on Android 14');
    expect(tasks.save()).toBe('- [ ] write the fix\n- [x] reproduce on Android 14\n');
    const nested = open('- fruit\n  1. apple\n  2. pear\n- veg\n');
    typeAfter(nested.editor, 'veg', 'etables');
    expect(nested.save()).toBe('- fruit\n  1. apple\n  2. pear\n- vegetables\n');
  });

  it('writes an edited table cell into its own row and keeps the padding of every other line', () => {
    const source =
      '| Device    | Kept |\n|:----------|-----:|\n| Pixel 7   |   no |\n| Galaxy    |   no |\n';
    const { editor, save } = open(source);
    typeAfter(editor, 'Galaxy', ' S23');
    expect(save()).toBe(
      '| Device    | Kept |\n|:----------|-----:|\n| Pixel 7   |   no |\n| Galaxy S23    |   no |\n',
    );
  });

  it('writes a new table row with the pipes of the row before it, and a pipe typed in a cell escaped', () => {
    const { editor, save } = open('| a | b |\n|---|---|\n| 1 | 2 |\n');
    typeAfter(editor, '2', ' | 3');
    expect(save()).toBe('| a | b |\n|---|---|\n| 1 | 2 \\| 3 |\n');
    editor.commands.addRowAfter();
    expect(save()).toBe('| a | b |\n|---|---|\n| 1 | 2 \\| 3 |\n|  |  |\n');
  });

  it('keeps the blank lines between untouched blocks around an edited one', () => {
    const { editor, save } = open('One.\n\n\n\nTwo.\n\n\nThree.\n');
    typeAfter(editor, 'Two.', ' Yes.');
    expect(save()).toBe('One.\n\n\n\nTwo. Yes.\n\n\nThree.\n');
  });

  it('writes a line break the way the description already writes them', () => {
    const { editor, save } = open('line one\\\nline two\n');
    typeAfter(editor, 'line oneline two', '.');
    expect(save()).toBe('line one\\\nline two.\n');
  });

  it('escapes a typed line start that would turn into a list or a heading', () => {
    const { editor, save } = open('');
    editor.commands.insertContent('1. not a list');
    expect(save()).toBe('1\\. not a list');
  });

  it('stores nothing for empty paragraphs left at the end', () => {
    const { editor, save } = open('Text.\n');
    editor.commands.setTextSelection(editor.state.doc.content.size);
    editor.commands.splitBlock();
    editor.commands.splitBlock();
    expect(save()).toBe('Text.\n');
  });

  it('opens raw HTML as a kept block, saved as it came even after it was edited', () => {
    const { editor, base, save } = open(
      'Before.\n\n<details>\n<summary>Log</summary>\n</details>\n',
    );
    expect([base.kept, editor.state.doc.child(1).type.name]).toEqual([1, 'rawMarkdown']);
    typeAfter(editor, '<details>\n<summary>Log</summary>\n</details>', '\n<!-- seen -->');
    expect(save()).toBe(
      'Before.\n\n<details>\n<summary>Log</summary>\n</details>\n<!-- seen -->\n',
    );
  });

  it('opens a description it cannot read block by block as one kept block, never rewritten', () => {
    const editor = new Editor({
      element: document.createElement('div'),
      extensions: descriptionExtensions(),
      injectCSS: false,
    });
    // Restored at once, as every spy here.
    const lexer = vi.spyOn(editor.markdown!.instance, 'lexer').mockImplementation(() => {
      throw new RangeError('Nested too deep');
    });
    const source = '> > > deep\n\nText.\n';
    const base = loadDescription(editor, source);
    lexer.mockRestore();
    expect([base.kept, editor.state.doc.childCount, editor.state.doc.child(0).type.name]).toEqual([
      1,
      1,
      'rawMarkdown',
    ]);
    expect(saveDescription(editor, base)).toBe(source);
  });

  it('turns pasted Markdown into nodes, and what the editor cannot draw into kept blocks', () => {
    const editor = new Editor({
      element: document.createElement('div'),
      extensions: descriptionExtensions(),
      injectCSS: false,
    });
    expect(
      pastedNodes(editor, '## Steps\r\n\r\n- one\r\n\r\n<kbd>Ctrl</kbd>').map((node) => node.type),
    ).toEqual(['heading', 'bulletList', 'rawMarkdown']);
  });

  it('keeps a soft line break a soft line break when the text is drawn and read back, as a browser does on typing (B1)', () => {
    const source =
      'This paragraph is hard wrapped at\nsixty characters by an assistant.\n\n> quoted line one\nlazy line two\n';
    const { editor, save } = open(source);
    // What ProseMirror does when an input in the paragraph makes it read the DOM again.
    editor.commands.setContent(editor.getHTML(), { emitUpdate: false });
    expect(save()).toBe(source);
    typeAfter(
      editor,
      'This paragraph is hard wrapped atsixty characters by an assistant.',
      ' More.',
    );
    expect(save()).toBe(
      'This paragraph is hard wrapped at\nsixty characters by an assistant. More.\n\n> quoted line one\nlazy line two\n',
    );
  });

  it('gives back mixed line endings untouched, and writes only the edited line anew (B2)', () => {
    const source =
      'First paragraph.\r\n\r\nSecond paragraph.\n\nThird paragraph.\r\n\n* a\n* b\r\n';
    const { editor, save } = open(source);
    expect(save()).toBe(source);
    typeAfter(editor, 'Second paragraph.', ' More.');
    expect(save()).toBe(
      'First paragraph.\r\n\r\nSecond paragraph. More.\n\nThird paragraph.\r\n\n* a\n* b\r\n',
    );
  });

  it('opens a block with a mention as drawn, not kept, writes an untouched mention back as it came, and never lets the link mark see it', () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    const source = `Ask [@Ewa N. \\[Depot\\]](mention:user/${id}) today.\n\n- [@Anna K.](mention:user/${id}) checks it\n`;
    const { editor, base, save } = open(source);
    expect(base.kept).toBe(0);
    expect(JSON.stringify(editor.getJSON())).not.toContain('"link"');
    typeAfter(editor, 'Ask  today.', ' Please');
    typeAfter(editor, ' checks it', ' too');
    expect(save()).toBe(
      `Ask [@Ewa N. \\[Depot\\]](mention:user/${id}) today. Please\n\n- [@Anna K.](mention:user/${id}) checks it too\n`,
    );
  });

  it('opens a mention inside bold or italic as part of that run, not kept, and writes it back as it came', () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    const source = `**Ready for [@Anna K.](mention:user/${id})** and _[@Anna K.](mention:user/${id})_\n`;
    const { base, save } = open(source);
    expect([base.kept, save()]).toEqual([0, source]);
  });

  it('never puts a refused address on a mention that is a link’s whole text, loaded or pasted', () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    const links = (json: unknown): string[] => JSON.stringify(json).match(/"href":"[^"]*"/g) ?? [];
    for (const href of ['javascript:alert(1)', 'data:text/html,x']) {
      const source = `See [[@Anna K.](mention:user/${id})](${href}) now\n`;
      const { editor, save } = open(source);
      expect([links(editor.getJSON()), editor.view.dom.querySelector('a'), save()]).toEqual([
        [],
        null,
        source,
      ]);
      expect(links(pastedNodes(editor, source))).toEqual([]);
    }
  });

  it('opens a block kept for another reason with its source, a mention in it as written', () => {
    const id = '019aa0c0-0000-7000-8000-00000000a001';
    // A kept block is its source: a footnote, or an image inside bold (an image takes no mark).
    for (const source of [
      `Ask [@Anna K.](mention:user/${id})[^1]\n\n[^1]: soon\n`,
      `**![x](https://example.com/a.png) [@Anna K.](mention:user/${id})**\n`,
    ]) {
      const { base, save } = open(source);
      expect([base.kept > 0, save()]).toEqual([true, source]);
    }
  });

  it('refuses a script or data address as a link in the schema itself, and same-site addresses that browsers read as another host', () => {
    const { editor } = open('A word here.\n');
    for (const href of ['javascript:alert(1)', 'data:text/html,x', 'JaVaScRiPt:x'])
      expect(editor.chain().setTextSelection({ from: 3, to: 7 }).setLink({ href }).run()).toBe(
        false,
      );
    expect(
      editor
        .chain()
        .setTextSelection({ from: 3, to: 7 })
        .setLink({ href: 'https://example.com' })
        .run(),
    ).toBe(true);
    expect(
      ['/\\evil.example', '//evil.example', '/path', '#here', './x'].map((href) =>
        SAFE_HREF.test(href),
      ),
    ).toEqual([false, false, true, true, true]);
  });

  it('opens a block with a script link kept, and keeps every line around an edit in a list with an italic or an upper X item', () => {
    const { base } = open('Click [here](javascript:alert(1)).\n\nNext.\n');
    expect(base.kept).toBe(1);
    const list = open('- an _italic_ item\n- plain\n\n* [X] upper\n* [ ] lower\n');
    typeAfter(list.editor, 'plain', ' more');
    typeAfter(list.editor, 'lower', ' more');
    expect(list.save()).toBe('- an _italic_ item\n- plain more\n\n* [X] upper\n* [ ] lower more\n');
  });

  it('puts text typed on after a bold link into its own bold, leaving the link as it was written', () => {
    const { editor, save } = open('[**bold link**](https://example.com)\n');
    const end = editor.state.doc.child(0).nodeSize - 1;
    const bold = editor.schema.marks['bold']!.create();
    editor.view.dispatch(editor.state.tr.insert(end, editor.schema.text(' typed', [bold])));
    expect(save()).toBe('[**bold link**](https://example.com) **typed**\n');
  });
  it('escapes a typed line of only dashes, equals or a single dash so it never turns the line above into a heading or cuts a list (PATCHING-1)', () => {
    const sources: [string, string, string][] = [
      ['Intro _line_\nsecond line\n\nNext para\n', 'second line', '---'],
      ['Intro _line_\nsecond line\n\nNext para\n', 'second line', '==='],
      ['Total\nsum\n\nNext\n', 'sum', '-'],
      ['- first _item_\n  wrapped line\n- second\n\nNext\n', 'wrapped line', '---'],
      ['> quoted _line_\n> second\n\nNext\n', 'second', '---'],
    ];
    for (const [source, what, typed] of sources) {
      const { editor, save } = open(source);
      typeOver(editor, what, typed);
      const saved = save();
      expect([
        saved.endsWith('\n\nNext\n') || saved.endsWith('\n\nNext para\n'),
        ...reopens(editor, saved),
      ]).toEqual([true, 0, shape(editor)]);
    }
  });

  it('stores a typed entity name as the text that was typed (PATCHING-7)', () => {
    const { editor, save } = open('Plain _it_ text\n\nNext\n');
    typeAfter(editor, 'Plain it text', ' &mdash; Piotr &copy;');
    const saved = save();
    expect([saved.endsWith('\n\nNext\n'), ...reopens(editor, saved)]).toEqual([
      true,
      0,
      shape(editor),
    ]);
  });

  it('keeps two lists typed one after the other two lists (FORMATTING-3)', () => {
    const { editor, save } = open('');
    editor.commands.setContent({
      type: 'doc',
      content: [
        {
          type: 'bulletList',
          content: ['Open the cart', 'Press Retry'].map((text) => ({
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
          })),
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Reproduce on staging' }] },
              ],
            },
          ],
        },
      ],
    });
    const saved = save();
    expect(reopens(editor, saved)).toEqual([0, shape(editor)]);
  });

  it('turns soft breaks into lines in a code block and into spaces in a heading, and back loses no word (FORMATTING-1, FORMATTING-4)', () => {
    const source = 'Retry fails after a decline,\nthe page goes blank\nand the cart is lost.\n';
    const code = open(source);
    code.editor.commands.setTextSelection(3);
    code.editor.commands.toggleCodeBlock();
    expect(code.save()).toBe(
      '```\nRetry fails after a decline,\nthe page goes blank\nand the cart is lost.\n```\n',
    );
    code.editor.commands.toggleCodeBlock();
    expect(reopens(code.editor, code.save())).toEqual([0, shape(code.editor)]);
    const heading = open(source);
    heading.editor.commands.setTextSelection(3);
    heading.editor.commands.setHeading({ level: 2 });
    expect(heading.save()).toBe(
      '## Retry fails after a decline, the page goes blank and the cart is lost.\n',
    );
  });

  it('opens a wrapped task item formatted, and writes an item made from a wrapped paragraph so it opens the same (FORMATTING-4)', () => {
    const wrapped = open('- [ ] a task\n  wrapped by hand\n- [x] done\n');
    expect([wrapped.base.kept, wrapped.editor.state.doc.child(0).type.name]).toEqual([
      0,
      'taskList',
    ]);
    const made = open('Retry fails after a decline,\nthe page goes blank.\n\nNext\n');
    made.editor.commands.setTextSelection(3);
    made.editor.commands.toggleTaskList();
    expect(reopens(made.editor, made.save())).toEqual([0, shape(made.editor)]);
    const bullet = open('Retry fails after a decline,\nthe page goes blank.\n\nNext\n');
    bullet.editor.commands.setTextSelection(3);
    bullet.editor.commands.toggleBulletList();
    expect(reopens(bullet.editor, bullet.save())).toEqual([0, shape(bullet.editor)]);
  });

  it('stores an emptied nested item empty, not as &nbsp; (FIDELITY-8)', () => {
    const { editor, save } = open('> - one\r\n>   - nested\r\n> - two\r\n\r\nEnd paragraph.\r\n');
    typeOver(editor, 'nested', '');
    expect(save()).not.toContain('&nbsp;');
  });
  it('keeps a list split by Enter twice two lists, the empty paragraph between them written as one, numbered as the editor shows them (F2e of the review)', () => {
    const { editor, save } = open('1) a\n2) b\n3) c\n');
    let end = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === 'b') end = pos + node.nodeSize - 1;
    });
    editor.commands.setTextSelection(end);
    editor.commands.splitListItem('listItem');
    editor.commands.liftListItem('listItem');
    const saved = save();
    const again = open(saved);
    expect([saved, again.base.kept, shape(again.editor)]).toEqual([
      '1) a\n2) b\n\n&nbsp;\n\n1) c\n',
      0,
      shape(editor),
    ]);
  });

  it('turns a line break in a paragraph made a heading into a space (F4, hard break)', () => {
    const { editor, save } = open('First line  \nsecond line.\n');
    editor.commands.setTextSelection(3);
    editor.commands.setHeading({ level: 2 });
    expect(save()).toBe('## First line second line.\n');
  });
  describe('fix round 3', () => {
    it('escapes typed text marked would read as more inside its own item or row, every other line as it was (TYPED-2)', () => {
      const listSource =
        '* first item with _em_\n* second Dispatch\n* third item __bold__\n\nAfter by Jan S.\n';
      const tableSource =
        'Intro.\n\n| A | B |\n|:-|-:|\n|one|  two |\n| three Depot | four |\n|five|_six_|\n';
      const results: unknown[] = [];
      for (const typed of [' www.example.com', ' see https://example.com/depot', ' &copy; x']) {
        const list = open(listSource);
        typeAfter(list.editor, 'second Dispatch', typed);
        const saved = list.save();
        results.push([typed, changedLines(listSource, saved), drawnBy(saved).includes('<a ')]);
      }
      for (const typed of [' www.example.com', ' `x|y`']) {
        const table = open(tableSource);
        typeAfter(table.editor, 'three Depot', typed);
        const saved = table.save();
        results.push([typed, changedLines(tableSource, saved), drawnBy(saved).includes('<a ')]);
      }
      const starts = open('* item one _a_\n* item two Piotr\n* item three\n');
      starts.editor.view.dispatch(
        starts.editor.state.tr.insertText('1986. year ', startOf(starts.editor, 'item two Piotr')),
      );
      results.push([
        '1986',
        changedLines('* item one _a_\n* item two Piotr\n* item three\n', starts.save()),
      ]);
      expect(results).toEqual([
        [' www.example.com', [1], false],
        [' see https://example.com/depot', [1], false],
        [' &copy; x', [1], false],
        [' www.example.com', [5], false],
        [' `x|y`', [5], false],
        ['1986', [1]],
      ]);
    });

    it('stores a typed email address so the read view shows it as the editor did, plain (TYPED-3)', () => {
      const { editor, save } = open(
        'Para _one_ by Anna K.\n\nTwo Depot floor here\n\n* x _y_\n* z\n',
      );
      typeAfter(editor, 'Two Depot floor here', ' anna@example.com');
      const saved = save();
      expect([
        changedLines('Para _one_ by Anna K.\n\nTwo Depot floor here\n\n* x _y_\n* z\n', saved),
        drawnBy(saved).includes('mailto'),
      ]).toEqual([[2], false]);
    });

    it('keeps what is under an ordered item under it when its first word is deleted (TYPED-4)', () => {
      const nested = open('1. three ordered\n   - child Depot\n   - child two\n2. next Piotr\n');
      typeOver(nested.editor, 'three', '');
      const para = open('1. first word\n\n   para under\n2. next Piotr\n');
      typeOver(para.editor, 'first', '');
      expect([nested.save(), para.save()]).toEqual([
        '1. ordered\n   - child Depot\n   - child two\n2. next Piotr\n',
        '1. word\n\n   para under\n2. next Piotr\n',
      ]);
    });

    it('joins an item into the one above with Backspace twice without touching the items before it (TYPED-5)', () => {
      const source = '* one _a_ Dispatch\n* two Depot\n* three Piotr\n* four Jan\n';
      const { editor, save } = open(source);
      editor.commands.setTextSelection(startOf(editor, 'three Piotr'));
      // Backspace twice, through the editor's own keys.
      for (let i = 0; i < 2; i++)
        editor.view.someProp('handleKeyDown', (handle) =>
          handle(editor.view, new KeyboardEvent('keydown', { key: 'Backspace' })),
        );
      expect(save()).toBe('* one _a_ Dispatch\n* two Depotthree Piotr\n* four Jan\n');
    });

    it('leaves two lists of other bullets apart when an edit puts them side by side, as Markdown reads them (a join the replay caught)', () => {
      const source =
        '* parent\n* second parent\n\nParagraph between lists.\n\n- loose one\n\n- loose two\n';
      const { editor, save } = open(source);
      editor.commands.setTextSelection(startOf(editor, 'Paragraph between lists.'));
      editor.view.someProp('handleKeyDown', (handle) =>
        handle(editor.view, new KeyboardEvent('keydown', { key: 'Backspace' })),
      );
      expect([editor.state.doc.childCount, save()]).toEqual([
        2,
        '* parent\n* second parentParagraph between lists.\n\n- loose one\n\n- loose two\n',
      ]);
    });

    it('writes a list the editor joined with the list after it without touching that list, and stores what the editor shows (joins the replay caught)', () => {
      const before = open('Intro by\n\nAnna K.\n\n* open the cart\n* press Retry\n\nOutro.\n');
      before.editor.commands.setTextSelection(startOf(before.editor, 'Anna K.'));
      before.editor.commands.toggleBulletList();
      // The editor's list command joins the lists on both sides (a known limit): what it shows is still what is stored.
      const between = open(
        '+ plus one\n+ plus two\n\n1) step one\n2) step two\n\n* parent one\n* parent two\n',
      );
      between.editor.commands.setTextSelection(startOf(between.editor, 'step two'));
      between.editor.commands.toggleBulletList();
      expect([
        before.editor.state.doc.childCount,
        before.save(),
        (drawnBy(between.save()).match(/<ul/g) ?? []).length,
        between.editor.state.doc.childCount,
      ]).toEqual([3, 'Intro by\n\n* Anna K.\n* open the cart\n* press Retry\n\nOutro.\n', 1, 1]);
    });

    it('takes no block into a table cell: no list, heading, quote, code block or rule (TYPED-6, STRUCTURE-4)', () => {
      const { editor } = open('|Col|Other|\n|-|-|\n|a|b|\n|cell c|_d_|\n');
      editor.commands.setTextSelection(startOf(editor, 'cell c') + 2);
      const can = editor.can();
      expect([
        can.toggleBulletList(),
        can.toggleOrderedList(),
        can.toggleTaskList(),
        can.toggleHeading({ level: 2 }),
        can.toggleBlockquote(),
        can.toggleCodeBlock(),
      ]).toEqual([false, false, false, false, false, false]);
      // Typed Markdown block starts stay the cell's text, a rule's dashes included.
      for (const char of '--- - ') {
        const { from, to } = editor.state.selection;
        const typed = () => editor.state.tr.insertText(char, from, to);
        if (
          !editor.view.someProp('handleTextInput', (handle) =>
            handle(editor.view, from, to, char, typed),
          )
        )
          editor.view.dispatch(typed());
      }
      expect([editor.state.doc.childCount, editor.state.doc.child(0).textContent]).toEqual([
        1,
        'ColOtherabce--- - ll cd',
      ]);
    });

    it('never makes a soft wrap a line break when spaces are typed before it (TYPED-7)', () => {
      const { editor, save } = open(
        'Para by Anna K.\n\nfirst wrapped line Depot\nsecond wrapped line\n',
      );
      let at = -1;
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text === 'first wrapped line Depot') at = pos + node.nodeSize;
      });
      editor.view.dispatch(editor.state.tr.insertText(' end  ', at));
      const saved = save();
      expect([saved, drawnBy(saved).includes('<br')]).toEqual([
        'Para by Anna K.\n\nfirst wrapped line Depot end\nsecond wrapped line\n',
        false,
      ]);
    });

    it('writes a code block with a fence longer than any backtick run inside it (STRUCTURE-1)', () => {
      const { editor, save } = open(
        'Before para.\n\n```\nnpm i -g dispatch\n```\n\nAfter para here.\n\n* tail item\n',
      );
      typeAfter(editor, 'npm i -g dispatch', '\n```\nmore');
      expect(save()).toBe(
        'Before para.\n\n````\nnpm i -g dispatch\n```\nmore\n````\n\nAfter para here.\n\n* tail item\n',
      );
    });

    it('renumbers what is left of an ordered list after an item leaves it, changing nothing else (STRUCTURE-2)', () => {
      const source =
        '1) open the _cart_ page\n2) choose Dispatch\n3) press __Retry__\n   * nested _star_\n   * nested two\n4) check the [log](https://example.com/log)\n\nClosing words.\n';
      const { editor, save } = open(source);
      editor.commands.setTextSelection(startOf(editor, 'choose Dispatch') + 2);
      editor.commands.toggleOrderedList();
      expect(save()).toBe(
        '1) open the _cart_ page\n\nchoose Dispatch\n\n1) press __Retry__\n   * nested _star_\n   * nested two\n2) check the [log](https://example.com/log)\n\nClosing words.\n',
      );
    });

    it('keeps a task list apart from a bullet list beside it, new or in a quote (STRUCTURE-3)', () => {
      const fresh = open('');
      const item = (text: string, type = 'listItem') => ({
        type,
        ...(type === 'taskItem' ? { attrs: { checked: false } } : {}),
        content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
      });
      fresh.editor.commands.setContent({
        type: 'doc',
        content: [
          { type: 'bulletList', content: [item('first bullet'), item('second bullet')] },
          { type: 'taskList', content: [item('a task for Piotr', 'taskItem')] },
          { type: 'bulletList', content: [item('bullet after the task')] },
        ],
      });
      const quote = open('> Checked on the Depot floor\n> - scanner A\n> - scanner B\n\nEnd.\n');
      quote.editor.commands.setTextSelection(
        startOf(quote.editor, 'Checked on the Depot floor') + 2,
      );
      quote.editor.commands.toggleTaskList();
      const lists = (html: string) => (html.match(/<ul/g) ?? []).length;
      expect([lists(drawnBy(fresh.save())), lists(drawnBy(quote.save()))]).toEqual([3, 2]);
    });

    it('writes only the item or row whose bare address lost its link (STRUCTURE-5)', () => {
      const listSource =
        'Links from Piotr:\n\n* first _item_\n* see https://example.com/log today\n* third __item__\n\nEnd.\n';
      const tableSource =
        'Shift log for Jan S.\n\n|Col|Other|\n|-|-|\n|a|https://example.com/auto|\n|cell c|_d_|\n\nEnd.\n';
      const unlink = (source: string, address: string) => {
        const { editor, save } = open(source);
        let from = -1;
        editor.state.doc.descendants((node, pos) => {
          if (from < 0 && node.isText && node.text!.includes(address))
            from = pos + node.text!.indexOf(address);
        });
        editor
          .chain()
          .setTextSelection({ from, to: from + address.length })
          .unsetLink()
          .run();
        const saved = save();
        return [changedLines(source, saved), drawnBy(saved).includes('<a ')];
      };
      expect([
        unlink(listSource, 'https://example.com/log'),
        unlink(tableSource, 'https://example.com/auto'),
      ]).toEqual([
        [[3], false],
        [[4], false],
      ]);
    });
  });
});
