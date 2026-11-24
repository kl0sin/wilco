import { Extension, InputRule, Node, type AnyExtension, type JSONContent } from '@tiptap/core';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { StarterKit } from '@tiptap/starter-kit';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Marked, type marked } from 'marked';

/** Addresses a link may keep: web, mail and same-site (`/path`, `#id`, `./x`). Everything else (`javascript:`, `data:`, `vbscript:`, `file:`) is refused. */
export const SAFE_HREF = /^(?:https?:\/\/|mailto:|#|\/(?![/\\])|\.{1,2}\/)/i;

/** The name a "Kept as Markdown" block shows and is read by. */
export const KEPT_AS_MARKDOWN = $localize`Kept as Markdown`;

/** Text such as "1. not a list" or "# not a heading" at the start of a paragraph line is written back escaped, or it would come back as a list or a heading; so is a line of only dashes or equals signs (it would make the line above a heading, or cut a list), a rule of stars or underscores, and a code fence: the serializer of @tiptap/markdown 3.35 does not do this. */
export const escapeBlockStarts = (markdown: string): string =>
  markdown.replace(
    /^( {0,3})(#{1,6}(?=\s|$)|>|[-+*](?=\s|$)|\d{1,9}(?=[.)](?:\s|$))|[-=]+(?=[ \t]*$)|(?:[*_][ \t]*){3,}$|`{3,}(?=[^`]*$)|~{3,})/gm,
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

/** A soft line break of the source (a new line inside a paragraph that draws as a space): its own node, so the browser's editing never turns it into a hard break (`<br>`), and written back as the new line it was. Drawn as a space in a span the parse rule reads back as itself. */
export const SoftBreak = Node.create({
  name: 'softBreak',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  // ProseMirror turns this node into a new line when its paragraph becomes a code block, and a new line back into it when the code block becomes a paragraph again (the hard break is not: a code block's lines are soft).
  linebreakReplacement: true,
  parseHTML: () => [{ tag: 'span[data-soft-break]', priority: 60 }],
  renderHTML: () => ['span', { 'data-soft-break': '', class: 'wl-soft-break' }, ' '],
  renderText: () => '\n',
  renderMarkdown: () => '\n',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('softBreaks'),
        // One place for a block-type change (with `linebreakReplacement` above): a new line left in the text of a paragraph becomes a soft break; in a heading, which is one line in Markdown, a soft break, a line break or a new line becomes a space.
        appendTransaction: (transactions, _before, state) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const fixes: { from: number; to: number; heading: boolean; text?: string }[] = [];
          state.doc.descendants((node, pos, parent) => {
            if (!parent || !parent.isTextblock || parent.type.spec.code) return true;
            const heading = parent.type.name === 'heading';
            if ((node.type.name === 'softBreak' || node.type.name === 'hardBreak') && heading)
              fixes.push({ from: pos, to: pos + 1, heading });
            if (node.isText && node.text?.includes('\n'))
              fixes.push({ from: pos, to: pos + node.nodeSize, heading, text: node.text });
            return false;
          });
          if (!fixes.length) return null;
          const tr = state.tr;
          for (const fix of fixes.reverse()) {
            const marks = state.doc.resolve(fix.from + 1).marks();
            if (fix.text === undefined) {
              tr.replaceWith(fix.from, fix.to, state.schema.text(' ', marks));
              continue;
            }
            const parts: ProseNode[] = [];
            fix.text.split('\n').forEach((part, i) => {
              if (i > 0)
                parts.push(
                  fix.heading
                    ? state.schema.text(' ', marks)
                    : state.schema.nodes['softBreak']!.create(null, null, marks),
                );
              if (part) parts.push(state.schema.text(part, marks));
            });
            tr.replaceWith(fix.from, fix.to, parts);
          }
          return tr;
        },
      }),
    ];
  },
});

/** The soft breaks of parsed Markdown: a text holding a new line becomes text, soft break, text (with its marks), outside code. */
export function withSoftBreaks(nodes: JSONContent[]): JSONContent[] {
  return nodes.map((node) => {
    if (!node.content || node.type === 'codeBlock' || node.type === 'rawMarkdown') return node;
    const content: JSONContent[] = [];
    for (const child of withSoftBreaks(node.content)) {
      if (child.type !== 'text' || !child.text?.includes('\n')) {
        content.push(child);
        continue;
      }
      child.text.split('\n').forEach((part, i) => {
        const marks = child.marks ? { marks: child.marks } : {};
        if (i > 0) content.push({ type: 'softBreak', ...marks });
        if (part) content.push({ ...child, text: part });
      });
    }
    return { ...node, content };
  });
}

/** The editor-wide keys, which a task box hands on to the editor. */
const OWN_KEYS = (event: KeyboardEvent) =>
  event.key === 'Escape' ||
  (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) ||
  (event.key === 'F10' && event.altKey);

/** The task item with its checkbox to itself: a key pressed on the box (Tab, Shift+Tab, Space) is the browser's, never the editor's list keys (which would lift the task out of its list), and a tick changes the task without taking focus back to the text. */
const OwnBoxTaskItem = TaskItem.extend({
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const item = document.createElement('li');
      const label = document.createElement('label');
      const box = document.createElement('input');
      const content = document.createElement('div');
      const name = (current: typeof node) => {
        const label = this.options.a11y?.checkboxLabel?.(current, !!current.attrs['checked']);
        if (label) box.setAttribute('aria-label', label);
      };
      label.contentEditable = 'false';
      box.type = 'checkbox';
      // A click keeps the caret where it was; a key press on the box keeps focus on it.
      box.addEventListener('mousedown', (event) => event.preventDefault());
      box.addEventListener('change', () => {
        const at = typeof getPos === 'function' ? getPos() : undefined;
        const current = typeof at === 'number' ? editor.state.doc.nodeAt(at) : null;
        if (typeof at === 'number')
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(at, undefined, {
              ...current?.attrs,
              checked: box.checked,
            }),
          );
        // The box shows what the text holds: a tick the read-only guard refused goes back.
        const now = typeof at === 'number' ? editor.state.doc.nodeAt(at) : null;
        box.checked = !!now?.attrs['checked'];
      });
      item.dataset['type'] = this.name;
      item.dataset['checked'] = String(!!node.attrs['checked']);
      box.checked = !!node.attrs['checked'];
      name(node);
      label.append(box);
      item.append(label, content);
      return {
        dom: item,
        contentDOM: content,
        // The editor's own keys (Ctrl/⌘+Enter, Escape, Alt+F10) work on the box as in the text; every other event on it is the browser's.
        stopEvent: (event: Event) =>
          label.contains(event.target as globalThis.Node) &&
          !(event instanceof KeyboardEvent && OWN_KEYS(event)),
        ignoreMutation: (mutation: { target: globalThis.Node }) => label.contains(mutation.target),
        update: (updated) => {
          if (updated.type !== node.type) return false;
          item.dataset['checked'] = String(!!updated.attrs['checked']);
          box.checked = !!updated.attrs['checked'];
          name(updated);
          return true;
        },
      };
    };
  },
});

/** Typing `[ ] ` or `[x] ` at the start of the only item of a bullet list (the Markdown habit `- [ ] `) makes it a task. */
const TaskFromBullet = Extension.create({
  name: 'taskFromBullet',
  addInputRules() {
    return [
      new InputRule({
        find: /^\[([ xX])\]\s$/,
        handler: ({ state, range, match, chain }) => {
          const { $from } = state.selection;
          const item = $from.node(-1);
          const list = $from.node(-2);
          if (
            item?.type.name !== 'listItem' ||
            list?.type.name !== 'bulletList' ||
            list.childCount !== 1
          )
            return null;
          chain()
            .deleteRange(range)
            .toggleTaskList()
            .updateAttributes('taskItem', { checked: match[1] !== ' ' })
            .run();
          return undefined;
        },
      }),
    ];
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
    linebreakReplacement: false,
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
    OwnBoxTaskItem.configure({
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
    SoftBreak,
    TaskFromBullet,
    ...extra,
  ];
}
