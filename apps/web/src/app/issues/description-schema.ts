import { Node, type AnyExtension, type JSONContent } from '@tiptap/core';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { StarterKit } from '@tiptap/starter-kit';
import { Marked, type marked } from 'marked';

/** Addresses a link may keep: web, mail and same-site (`/path`, `#id`, `./x`). Everything else (`javascript:`, `data:`, `vbscript:`, `file:`) is refused. */
export const SAFE_HREF = /^(?:https?:\/\/|mailto:|#|\/(?!\/)|\.{1,2}\/)/i;

/** The name a "Kept as Markdown" block shows and is read by. */
export const KEPT_AS_MARKDOWN = $localize`Kept as Markdown`;

/** Text such as "1. not a list" or "# not a heading" at the start of a paragraph line is written back escaped, or it would come back as a list or a heading: the serializer of @tiptap/markdown 3.35 does not do this. */
export const escapeBlockStarts = (markdown: string): string =>
  markdown.replace(
    /^( {0,3})(#{1,6}(?=\s|$)|>|[-+*](?=\s)|\d{1,9}(?=[.)]\s))/gm,
    (_match, space: string, mark: string) =>
      /^\d/.test(mark) ? `${space}${mark}\\` : `${space}\\${mark}`,
  );

/** A block the editor cannot write back as it came, kept as its Markdown source: shown as source, edited as text, saved verbatim. */
export const RawMarkdown = Node.create({
  name: 'rawMarkdown',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  isolating: true,
  parseHTML: () => [
    { tag: 'div[data-raw-markdown]', preserveWhitespace: 'full', contentElement: 'code' },
  ],
  renderHTML: () => [
    'div',
    {
      'data-raw-markdown': '',
      'data-label': KEPT_AS_MARKDOWN,
      class: 'wl-kept',
      role: 'group',
      'aria-label': KEPT_AS_MARKDOWN,
    },
    ['pre', { spellcheck: 'false' }, ['code', 0]],
  ],
  renderMarkdown: (node: JSONContent) =>
    (node.content ?? []).map((text) => text.text ?? '').join(''),
});

/** The paragraph of the starter kit, written back with its block starts escaped, and an empty one (Enter pressed twice) as nothing instead of the `&nbsp;` line 3.35 writes. */
const EscapingParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    if (!node.content?.length) return '';
    return escapeBlockStarts(this.parent?.(node, helpers, context) ?? '');
  },
});

declare module '@tiptap/core' {
  interface Storage {
    hardBreak: { style: { markdown: string } };
  }
}

/** A line break inside a paragraph, written the way the description writes it: two spaces or a backslash before the new line (`loadDescription` sets which through the editor's storage; the storage is copied per read, so it holds the one shared object). */
function authorsHardBreak() {
  const style = { markdown: '  \n' };
  return HardBreak.extend({
    addStorage: () => ({ style }),
    renderMarkdown: () => style.markdown,
  });
}

/** The editor's schema and its Markdown: what the description editor edits and what the save module and the corpus test parse and write with. `extra` adds the component's own keys and placeholder. */
export function descriptionExtensions(extra: AnyExtension[] = []): AnyExtension[] {
  return [
    StarterKit.configure({
      paragraph: false, // replaced above
      hardBreak: false, // replaced above
      underline: false, // Markdown has no underline: Ctrl+U would make `<u>` HTML
      trailingNode: false, // it adds an empty paragraph after a final code block or table, which would then be saved
      heading: { levels: [1, 2, 3, 4, 5, 6] }, // all six stay so an assistant's ###### survives; the toolbar offers two
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: 'https',
        isAllowedUri: (url) => SAFE_HREF.test(url),
        // Not a stop of its own: a link inside the text cannot take focus while it is edited.
        HTMLAttributes: { tabindex: '-1', rel: 'noopener noreferrer nofollow', target: null },
      },
    }),
    EscapingParagraph,
    authorsHardBreak(),
    TaskList,
    TaskItem.configure({
      nested: true,
      a11y: {
        checkboxLabel: (node, checked) =>
          checked
            ? $localize`Done: ${node.textContent}:task:`
            : $localize`Not done: ${node.textContent}:task:`,
      },
    }),
    TableKit.configure({ table: { resizable: false } }), // a resizable table writes inline styles the policy refuses
    Image.configure({ inline: true }),
    // Its own marked (the app's 18.2.1: pnpm-workspace.yaml overrides the extension's 17): the extension registers its tokenizers with `use()`, which on marked's shared instance would pile up with every editor made.
    Markdown.configure({
      indentation: { style: 'space', size: 2 },
      // Typed as the module's namespace; an instance has what the extension calls (`Lexer`, `defaults`, `use`, `setOptions`).
      marked: new Marked() as unknown as typeof marked,
    }),
    RawMarkdown,
    ...extra,
  ];
}
