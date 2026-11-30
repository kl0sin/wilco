import { Node } from '@tiptap/core';
import { mentionAt, mentionForm } from '@wilco/contracts';

/**
 * A mention in the editor (For you design, "Mentions", "Writing"): one inline atom with the person's id and the label as stored, drawn as `@` and the label at the text's weight 600, no pill and no colour, the caret moving over it as over one character, Backspace after it taking it whole. It comes in from Markdown through a marked inline tokenizer that matches the stored form before the link tokenizer runs (so the Link mark, `isAllowedUri`, `SAFE_HREF` and `unsafeLink` never see it), following the inline Image's path through the schema and the save; it is written back as the stored form with its stored label, so an untouched mention keeps its bytes. The id never reaches the DOM: a mention copied as HTML pastes as its text.
 */
export const Mention = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  addAttributes: () => ({
    id: { default: null, rendered: false },
    label: { default: '', rendered: false },
  }),
  renderHTML: ({ node }) => ['span', { class: 'wl-mention' }, `@${String(node.attrs['label'])}`],
  markdownTokenizer: {
    name: 'mention',
    level: 'inline',
    start: (src: string) => src.indexOf('[@'),
    tokenize: (src: string) => {
      const found = mentionAt(src);
      return found ? { type: 'mention', ...found } : undefined;
    },
  },
  parseMarkdown: (token, helpers) =>
    helpers.createNode('mention', { id: token['id'], label: token['label'] }),
  renderMarkdown: (node) =>
    mentionForm(String(node.attrs?.['id'] ?? ''), String(node.attrs?.['label'] ?? '')),
  addKeyboardShortcuts() {
    return {
      // The whole mention, never half a name: the browser's own deletion of an atom differs from one browser to the next.
      Backspace: ({ editor }) => {
        const { selection } = editor.state;
        const before = selection.$from.nodeBefore;
        if (!selection.empty || before?.type.name !== this.name) return false;
        const at = selection.from;
        return editor.commands.deleteRange({ from: at - before.nodeSize, to: at });
      },
    };
  },
});
