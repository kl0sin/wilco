import { type JSONContent, Node } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';
import { DOMSerializer } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { mentionAt, mentionForm } from '@wilco/contracts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A mention in the editor (For you design, "Mentions", "Writing"): one inline atom with the person's id and the label as stored, drawn as `@` and the label at the text's weight 600, no pill and no colour, the caret moving over it as over one character, Backspace after it taking it whole. It comes in from Markdown through a marked inline tokenizer that matches the stored form before the link tokenizer runs (so the Link mark, `isAllowedUri`, `SAFE_HREF` and `unsafeLink` never see it), following the inline Image's path through the schema and the save; it is written back as the stored form with its stored label, so an untouched mention keeps its bytes. The id never reaches the page's DOM: only the editor's own clipboard carries it (`data-mention`), so a cut and paste inside the editor keeps the person, and anywhere else it pastes as its text.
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
  renderText: ({ node }) => `@${String(node.attrs['label'])}`,
  parseHTML: () => [
    {
      tag: 'span[data-mention]',
      getAttrs: (element) => {
        const id = element.getAttribute('data-mention') ?? '';
        return UUID.test(id) ? { id, label: element.getAttribute('data-label') ?? '' } : false;
      },
    },
  ],
  addProseMirrorPlugins() {
    const base = DOMSerializer.fromSchema(this.editor.schema);
    const clipboard = new DOMSerializer(
      {
        ...base.nodes,
        mention: (node) => [
          'span',
          {
            class: 'wl-mention',
            'data-mention': String(node.attrs['id']),
            'data-label': String(node.attrs['label']),
          },
          `@${String(node.attrs['label'])}`,
        ],
      },
      base.marks,
    );
    return [new Plugin({ props: { clipboardSerializer: clipboard } })];
  },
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

type Mark = NonNullable<JSONContent['marks']>[number];
const HELD = /(\d+)/g;

/**
 * A mention inside bold, italic, struck or link text is part of that run both ways: read, it takes the marks around it (the library marks only text); written, it stands in the run as text does (the library closes every mark before a node that is not text, which writes `**Ready **[@…]** now**`). It goes through the writer as a held place in a text node with its marks, a code mark aside (a mention is never code), and its form is put back after. On the editor's own Markdown manager; `applyMarkToContent` is private in @tiptap/markdown 3.35.0, the version pinned.
 */
export function mentionsInMarkedRuns(manager: MarkdownManager): void {
  const inner = manager as unknown as {
    applyMarkToContent(type: string, content: JSONContent[], attrs?: Mark['attrs']): JSONContent[];
  };
  const apply = inner.applyMarkToContent.bind(manager);
  inner.applyMarkToContent = (type, content, attrs) =>
    apply(type, content, attrs).map((node, at) =>
      content[at]?.type === 'mention'
        ? { ...node, marks: [...(node.marks ?? []), attrs ? { type, attrs } : { type }] }
        : node,
    );
  const serialize = manager.serialize.bind(manager);
  manager.serialize = (doc) => {
    const forms: string[] = [];
    const hold = (node: JSONContent): JSONContent => {
      if (node.type !== 'mention')
        return node.content ? { ...node, content: node.content.map(hold) } : node;
      const id = String(node.attrs?.['id'] ?? '');
      const at = forms.push(mentionForm(id, String(node.attrs?.['label'] ?? ''))) - 1;
      const marks = node.marks?.filter((mark) => mark.type !== 'code');
      return { type: 'text', text: `${at}`, ...(marks?.length ? { marks } : {}) };
    };
    const held = Array.isArray(doc) ? (doc as JSONContent[]).map(hold) : hold(doc);
    return (
      serialize(held as JSONContent)
        // A `!` right before a mention would make it an image.
        .replace(/(?<!\\)((?:\\\\)*)!(?=)/g, '$1\\!')
        .replace(HELD, (_held, at: string) => forms[Number(at)] ?? '')
    );
  };
}
