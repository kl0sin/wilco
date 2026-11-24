import { Editor } from '@tiptap/core';
import { loadDescription, pastedNodes, saveDescription } from './description-save';
import { descriptionExtensions } from './description-schema';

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

describe('the description save', () => {
  it('gives back what was not touched byte for byte, its style and line endings included', () => {
    const source = 'Title\r\n=====\r\n\r\n* one\r\n* two\r\n\r\n__bold__ and *it*  \r\n';
    const { editor, base, save } = open(source);
    expect([save(), base.kept, base.crlf]).toEqual([source, 0, true]);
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
});
