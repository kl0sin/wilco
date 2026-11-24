import { Editor } from '@tiptap/core';
import { Marked, type Tokens } from 'marked';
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

/** The saved Markdown opens again as what the editor holds, and nothing in it as kept Markdown: the second check of the oracle, as a unit. */
function reopens(editor: Editor, saved: string) {
  const again = open(saved);
  return [again.base.kept, again.editor.getJSON()] as const;
}

describe('the description save', () => {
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
      ]).toEqual([true, 0, editor.getJSON()]);
    }
  });

  it('stores a typed entity name as the text that was typed (PATCHING-7)', () => {
    const { editor, save } = open('Plain _it_ text\n\nNext\n');
    typeAfter(editor, 'Plain it text', ' &mdash; Piotr &copy;');
    const saved = save();
    expect([saved.endsWith('\n\nNext\n'), ...reopens(editor, saved)]).toEqual([
      true,
      0,
      editor.getJSON(),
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
    expect(reopens(editor, saved)).toEqual([0, editor.getJSON()]);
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
    expect(reopens(code.editor, code.save())).toEqual([0, code.editor.getJSON()]);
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
    expect(reopens(made.editor, made.save())).toEqual([0, made.editor.getJSON()]);
    const bullet = open('Retry fails after a decline,\nthe page goes blank.\n\nNext\n');
    bullet.editor.commands.setTextSelection(3);
    bullet.editor.commands.toggleBulletList();
    expect(reopens(bullet.editor, bullet.save())).toEqual([0, bullet.editor.getJSON()]);
  });

  it('stores an emptied nested item empty, not as &nbsp; (FIDELITY-8)', () => {
    const { editor, save } = open('> - one\r\n>   - nested\r\n> - two\r\n\r\nEnd paragraph.\r\n');
    typeOver(editor, 'nested', '');
    expect(save()).not.toContain('&nbsp;');
  });
  it('keeps a list split by Enter twice two lists where it is read, and whole where the editor cannot read it so (F2e of the review)', () => {
    const { editor, save } = open('1) a\n2) b\n3) c\n');
    let end = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === 'b') end = pos + node.nodeSize - 1;
    });
    editor.commands.setTextSelection(end);
    editor.commands.splitListItem('listItem');
    editor.commands.liftListItem('listItem');
    const saved = save();
    const lists = new Marked({ gfm: true })
      .lexer(saved)
      .filter((token) => token.type === 'list')
      .map((token) => [(token as Tokens.List).start, (token as Tokens.List).items.length]);
    // The editor's reader runs two ordered lists into one: they open as one kept block, word for word.
    const again = open(saved);
    expect([lists, again.base.kept, again.editor.state.doc.textContent]).toEqual([
      [
        [1, 2],
        [1, 1],
      ],
      1,
      saved.replace(/\n$/, ''),
    ]);
  });

  it('turns a line break in a paragraph made a heading into a space (F4, hard break)', () => {
    const { editor, save } = open('First line  \nsecond line.\n');
    editor.commands.setTextSelection(3);
    editor.commands.setHeading({ level: 2 });
    expect(save()).toBe('## First line second line.\n');
  });
});
