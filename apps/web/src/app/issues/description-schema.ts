import { Extension, InputRule, Node, type AnyExtension, type JSONContent } from '@tiptap/core';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Image } from '@tiptap/extension-image';
import { CodeBlock } from '@tiptap/extension-code-block';
import { BulletList, OrderedList, TaskItem, TaskList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import { StarterKit } from '@tiptap/starter-kit';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { Marked, type marked } from 'marked';
import { attachmentIdOf, attachmentPath, escapeLabel } from '@wilco/contracts';
import { remoteImages } from '../session/remote-images';
import { Mention, mentionsInMarkedRuns } from './mention-node';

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

/** A paragraph's text without the spaces Markdown would read as more than the editor shows: at its start (they would move a list item's content and drop what is nested under it, or make code of the line), and at the end of a line (two before a soft break would make it a line break). */
function withoutEdgeSpaces(node: JSONContent): JSONContent {
  const content = (node.content ?? []).map((child) => ({ ...child }));
  const first = content[0];
  if (first?.type === 'text') first.text = (first.text ?? '').replace(/^[ \t]+/, '');
  content.forEach((child, i) => {
    const next = content[i + 1];
    if (child.type === 'text' && (!next || next.type === 'softBreak'))
      child.text = (child.text ?? '').replace(/[ \t]+$/, '');
  });
  return { ...node, content: content.filter((child) => child.type !== 'text' || child.text) };
}

/** The paragraph of the starter kit, written back with its block starts escaped and its edge spaces left out, and an empty one (Enter pressed twice) as nothing instead of the `&nbsp;` line 3.35 writes. */
const EscapingParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    if (!node.content?.length) return '';
    return escapeBlockStarts(this.parent?.(withoutEdgeSpaces(node), helpers, context) ?? '');
  },
});

/** A code block whose fence is longer than any run of backticks in it, so a line of backticks inside does not close it. */
const FencedCodeBlock = CodeBlock.extend({
  renderMarkdown(node) {
    const text = (node.content ?? []).map((child) => child.text ?? '').join('');
    const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(Math.max(3, longest + 1));
    return `${fence}${String(node.attrs?.['language'] ?? '')}\n${text}\n${fence}`;
  },
});

/** The marker a list was written with in the source (`-`, `*`, `+`, or an ordered list's `.` or `)`), kept on the node, never drawn: two lists an edit puts side by side are one list to Markdown only when they share it. Null for a list made in the editor. */
const sourceMarker = {
  marker: { default: null, rendered: false, keepOnSplit: true },
};
const markerOf = (raw: unknown) =>
  /^\s*(?:\d{1,9}([.)])|([-*+]))/
    .exec(String(raw ?? ''))
    ?.slice(1)
    .find(Boolean) ?? null;
function withMarker(node: JSONContent | JSONContent[], raw: unknown): JSONContent | JSONContent[] {
  return Array.isArray(node) ? node : { ...node, attrs: { ...node.attrs, marker: markerOf(raw) } };
}

/** A bullet list or a task list right after the other kind takes another bullet for its own items (marked reads two neighbouring lists of one bullet as one list): a task list `*`, a bullet list `+`, so a run of them alternating never shares one. */
const rebullet = (rendered: string, bullet: string) => rendered.replace(/^- /gm, `${bullet} `);
const SeparateBulletList = BulletList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...sourceMarker };
  },
  parseMarkdown(token, helpers) {
    return withMarker(this.parent?.(token, helpers) ?? [], token.raw);
  },
  renderMarkdown(node, helpers, context) {
    const out = this.parent?.(node, helpers, context) ?? '';
    return context?.previousNode?.type === 'taskList' ? rebullet(out, '+') : out;
  },
});
const SeparateTaskList = TaskList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...sourceMarker };
  },
  parseMarkdown(token, helpers) {
    return withMarker(this.parent?.(token, helpers) ?? [], token.raw);
  },
  renderMarkdown(node, helpers, context) {
    const out = this.parent?.(node, helpers, context) ?? '';
    return context?.previousNode?.type === 'bulletList' ? rebullet(out, '*') : out;
  },
});

const MarkedOrderedList = OrderedList.extend({
  addAttributes() {
    return { ...this.parent?.(), ...sourceMarker };
  },
  parseMarkdown(token, helpers) {
    return withMarker(this.parent?.(token, helpers) ?? [], token.raw);
  },
});

/** The meta of a transaction that loads a description: what it opens is left as the source has it. */
export const LOADING = 'descriptionLoad';

const SAME_KIND = ['bulletList', 'orderedList', 'taskList'];

/** Two lists of one kind side by side, which an edit made (Backspace joining an item into the one above, a list typed after another): joined, because Markdown reads them as one list, so the editor shows what will be stored. Lists that came side by side from the source are left as they are. */
const JoinLists = Extension.create({
  name: 'joinLists',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('joinLists'),
        appendTransaction: (transactions, before, state) => {
          if (
            !transactions.some((tr) => tr.docChanged) ||
            transactions.some((tr) => tr.getMeta(LOADING))
          )
            return null;
          const back = new Mapping(transactions.flatMap((tr) => tr.mapping.maps)).invert();
          const joins: number[] = [];
          const markers = new Map<number, unknown>();
          const pairs = (node: ProseNode, from: number) => {
            let at = from;
            for (let i = 0; i < node.childCount - 1; i++) {
              const one = node.child(i);
              const two = node.child(i + 1);
              at += one.nodeSize;
              if (one.type !== two.type || !SAME_KIND.includes(one.type.name)) continue;
              // Written with other markers in the source, they stay two lists to Markdown: left apart.
              const [x, y] = [one.attrs['marker'], two.attrs['marker']];
              if (x && y && x !== y) continue;
              // Side by side already before the edit (two lists of other bullets in the source): left as they are.
              const was = before.doc.resolve(back.map(at));
              if (was.nodeBefore?.type === one.type && was.nodeAfter?.type === two.type) continue;
              joins.push(at);
              markers.set(at, x ?? y ?? null);
            }
          };
          pairs(state.doc, 0);
          state.doc.descendants((node, pos) => {
            if (node.isTextblock) return false;
            pairs(node, pos + 1);
            return true;
          });
          joins.sort((x, y) => x - y);
          if (!joins.length) return null;
          const tr = state.tr;
          // The joined list keeps the marker either had in the source.
          for (const at of joins.reverse()) {
            const list = tr.doc.resolve(at).nodeBefore;
            tr.join(at);
            if (list) tr.setNodeAttribute(at - list.nodeSize, 'marker', markers.get(at));
          }
          return tr;
        },
      }),
    ];
  },
});

/** In a table cell or a list item `---` (or `***`, `___`) typed stays text: a rule cannot be in a cell (ProseMirror would split the table around it), and one at an item's start is not what Markdown reads back. Ahead of the input rules. */
const NoRuleInCell = Extension.create({
  name: 'noRuleInCell',
  priority: 1000,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleTextInput: (view, from, to, text) => {
            const $from = view.state.doc.resolve(from);
            const around = $from.node(-1)?.type.name ?? '';
            if (!['tableCell', 'tableHeader', 'listItem', 'taskItem'].includes(around))
              return false;
            const before = $from.parent.textBetween(0, $from.parentOffset);
            if (!/^(?:---|—-|___\s|\*\*\*\s)$/.test(before + text)) return false;
            view.dispatch(view.state.tr.insertText(text, from, to));
            return true;
          },
        },
      }),
    ];
  },
});

/** A table cell holds one line of Markdown: text, marks, links and line breaks, never a list, a heading, a quote, a code block or a rule. */
const InlineTableCell = TableCell.extend({ content: 'paragraph' });
const InlineTableHeader = TableHeader.extend({ content: 'paragraph' });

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

/** How the editor draws a file of the issue in its text (attachments design, "The link in stored text"): `upload` while it is on its way (its local preview and how far it got; `kept` while it waits unsent for its issue to be created, drawn at full strength without a bar), `live` once stored, `none` when the file is not in the issue's list (deleted, another issue's, never there), which draws nothing. Only drawing asks this: parsing and writing never do, so the Markdown keeps every link. `watch` calls back whenever an answer may have changed. */
export interface FileDrawing {
  state(
    id: string,
  ): { upload: { preview: string | null; progress: number; kept?: boolean } } | 'live' | 'none';
  watch(redraw: () => void): () => void;
}

/** The image as written back: its alt through the contracts' `escapeLabel`, so a name like `bay]7.jpg` saves the same bytes however it got into the text (Tiptap's own writes it raw). */
const imageMarkdown = (node: JSONContent): string => {
  const src = String(node.attrs?.['src'] ?? '');
  const alt = escapeLabel(String(node.attrs?.['alt'] ?? ''));
  const title = node.attrs?.['title'];
  return title ? `![${alt}](${src} "${String(title)}")` : `![${alt}](${src})`;
};

/** Draws an image of the editor's text: a file of the issue by its state (its local preview at 55 % with the bar at its foot while it uploads; nothing when it is not live; live where there are no `files`), any other image as itself, or as a link to it (`data-image` tells the oracle it stands for the picture) when the install keeps other hosts' pictures out. The `src` attribute is only ever the stored address; a `blob:` lives in this view alone. */
function fileImageView(files?: FileDrawing) {
  return ({ node }: { node: ProseNode }) => {
    let current = node;
    const dom = document.createElement('span');
    dom.className = 'wl-file-image';
    const img = document.createElement('img');
    const bar = document.createElement('span');
    bar.className = 'wl-file-bar';
    dom.append(img);
    const draw = () => {
      const src = String(current.attrs['src'] ?? '');
      const id = attachmentIdOf(src);
      if (!id && !remoteImages()) {
        // A picture in a link never gets here: that line opens as kept Markdown.
        const link = document.createElement('a');
        link.href = src;
        link.rel = 'noopener noreferrer nofollow';
        link.tabIndex = -1;
        link.dataset['image'] = src;
        // Not followed from inside the text being written.
        link.addEventListener('click', (event) => event.preventDefault());
        link.textContent = String(current.attrs['alt'] ?? '') || src;
        dom.hidden = false;
        dom.replaceChildren(link);
        return;
      }
      if (img.parentNode !== dom) dom.replaceChildren(img);
      const state = id && files ? files.state(id) : 'live';
      img.alt = String(current.attrs['alt'] ?? '');
      if (current.attrs['title']) img.title = String(current.attrs['title']);
      dom.hidden = state === 'none';
      if (state === 'none') {
        img.removeAttribute('src');
        return;
      }
      if (state === 'live') {
        img.setAttribute('src', id ? attachmentPath(id) : src);
        dom.classList.remove('up');
        bar.remove();
        return;
      }
      if (state.upload.preview && img.getAttribute('src') !== state.upload.preview)
        img.setAttribute('src', state.upload.preview);
      if (state.upload.kept) {
        dom.classList.remove('up');
        bar.remove();
        return;
      }
      dom.classList.add('up');
      bar.style.setProperty('--p', String(state.upload.progress));
      if (bar.parentNode !== dom) dom.append(bar);
    };
    const stop = files?.watch(draw);
    draw();
    return {
      dom,
      update: (next: ProseNode) => {
        if (next.type !== current.type) return false;
        current = next;
        draw();
        return true;
      },
      destroy: () => stop?.(),
      ignoreMutation: () => true,
    };
  };
}

/** Tiptap's image, inline, written back with its alt escaped; with `files`, a file of the issue is drawn by its state. */
const fileImage = (files?: FileDrawing) =>
  Image.extend({
    renderMarkdown: imageMarkdown,
    addNodeView: () => fileImageView(files),
  }).configure({ inline: true });

/** The editor's schema and its Markdown: what the description editor edits and what the save module and the corpus test parse and write with. `extra` adds the component's own keys and placeholder; `files` draws the issue's files (the issue page's editors; none in the New issue dialog and the corpus test). */
export function descriptionExtensions(
  extra: AnyExtension[] = [],
  files?: FileDrawing,
): AnyExtension[] {
  return [
    StarterKit.configure({
      paragraph: false, // replaced above
      hardBreak: false, // replaced above
      underline: false, // Markdown has no underline: Ctrl+U would make `<u>` HTML
      trailingNode: false, // it adds an empty paragraph after a final code block or table, which would then be saved
      codeBlock: false, // replaced above: its fence is as long as it needs to be
      bulletList: false, // replaced above
      orderedList: false, // replaced above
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
    FencedCodeBlock,
    SeparateBulletList,
    MarkedOrderedList,
    authorsHardBreak(),
    SeparateTaskList,
    OwnBoxTaskItem.configure({
      nested: true,
      a11y: {
        checkboxLabel: (node, checked) =>
          checked
            ? $localize`Done: ${node.textContent}:task:`
            : $localize`Not done: ${node.textContent}:task:`,
      },
    }),
    TableKit.configure({ table: { resizable: false }, tableCell: false, tableHeader: false }), // a resizable table writes inline styles the policy refuses
    InlineTableCell,
    InlineTableHeader,
    NoRuleInCell,
    fileImage(files),
    Mention,
    // Its own marked (the app's 18.2.1: pnpm-workspace.yaml overrides the extension's 17): the extension registers its tokenizers with `use()`, which on marked's shared instance would pile up with every editor made.
    Markdown.extend({
      onBeforeCreate(event) {
        this.parent?.(event);
        if (this.editor.markdown) mentionsInMarkedRuns(this.editor.markdown);
      },
    }).configure({
      indentation: { style: 'space', size: 2 },
      // Typed as the module's namespace; an instance has what the extension calls (`Lexer`, `defaults`, `use`, `setOptions`).
      marked: new Marked() as unknown as typeof marked,
    }),
    RawMarkdown,
    SoftBreak,
    JoinLists,
    TaskFromBullet,
    ...extra,
  ];
}
