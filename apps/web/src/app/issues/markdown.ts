import { attachmentIdOf, attachmentPath, mentionAt } from '@wilco/contracts';
import { remoteImages } from '../session/remote-images';
import {
  Lexer,
  Marked,
  Renderer,
  type Token,
  type TokenizerAndRendererExtension,
  type TokensList,
} from 'marked';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

/** Web and mail addresses and ones without a scheme. `javascript:` is left to Angular's sanitizer, which refuses it and says so; it lets other schemes such as `data:` through, so those become text here. */
const LINK_ADDRESS = /^(?:https?:|mailto:|javascript:|[^&:/?#]*(?:[/?#]|$))/i;

/** What a task item's box is called: the sanitizer drops inputs, so the state is the name of a drawn box. */
const TASK_STATE = { done: $localize`Done`, open: $localize`Not done` };

/** Quotes and lists nested deeper than the first, emphasis and links deeper than the second, are shown as plain text. marked recurses once per level and runs out of stack somewhere between some 300 and 3,000 levels (fewer for emphasis), depending on how much stack the engine has left and how warm its code is: without a fixed limit the same description rendered on one visit and not on the next, and a spec of 3,000 nested quotes passed or failed by the load on the machine. Both limits at once render with a third of a default stack (measured with `node --stack-size=300`). */
const MOST_LEVELS = { block: 256, inline: 64 };

/** marked's lexer, counting how deep its block and its inline levels nest and giving up past `MOST_LEVELS`, before the stack would. */
class BoundedLexer<P, R> extends Lexer<P, R> {
  /** The document itself is level 0, and so is each paragraph's text. */
  private readonly depth = { block: -1, inline: -1 };

  override blockTokens(source: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[];
  override blockTokens(
    source: string,
    tokens?: TokensList,
    lastParagraphClipped?: boolean,
  ): TokensList;
  override blockTokens(source: string, tokens?: Token[], lastParagraphClipped?: boolean): Token[] {
    return this.deeper('block', () =>
      super.blockTokens(source, tokens as TokensList, lastParagraphClipped),
    );
  }

  override inlineTokens(source: string, tokens?: Token[]): Token[] {
    return this.deeper('inline', () => super.inlineTokens(source, tokens));
  }

  private deeper(kind: 'block' | 'inline', lex: () => Token[]): Token[] {
    if (++this.depth[kind] > MOST_LEVELS[kind]) throw new RangeError('Nested too deep');
    try {
      return lex();
    } finally {
      this.depth[kind]--;
    }
  }
}

/** Person ids to current names for the render under way (set by `renderMarkdown`, which is synchronous). */
let names: ReadonlyMap<string, string> = new Map();
/** The issue's live files for the render under way: a link to any other file draws nothing (attachments design). */
let files: ReadonlySet<string> = new Set();
/** The pictures' sizes where the server gave them: the `<img>` reserves its box before it loads. */
let sizes: ReadonlyMap<string, readonly [number, number]> = new Map();
/** Inside a link's words: a picture there is drawn as its words alone, never a link in a link. */
let inLink = false;
/** Text an outsider wrote (a customer's request or message): no other host's picture whatever the install allows, no mention chip, single line breaks kept as the portal keeps them. */
let outside = false;
const OPEN = (name: string) => $localize`Open ${name}:name:`;

/** A mention in the stored form (For you design, "Reading"), read before the link tokenizer with the matcher every side shares: drawn as text, "@" and the person's current name, or the stored label, quiet, when the id is not among `names` (a person who has left, been disabled, or no longer reads the project). Never a link; the id never reaches the page. */
export const mentionToken: TokenizerAndRendererExtension = {
  name: 'mention',
  level: 'inline',
  start: (src) => src.indexOf('[@'),
  tokenizer: (src) => {
    if (outside) return undefined;
    const found = mentionAt(src);
    return found ? { type: 'mention', ...found } : undefined;
  },
  renderer: (token) => {
    const name = names.get(String(token['id']));
    return name === undefined
      ? `<span class="wl-mention wl-mention-left">@${escapeHtml(String(token['label']))}</span>`
      : `<span class="wl-mention">@${escapeHtml(name)}</span>`;
  },
};

/**
 * GitHub flavour. Raw HTML in the source becomes text, an image shows only from an https address (anything else is its alt text), and a link sends no referrer (every link: `//host` and `/\host` are as external as `https:`). Angular's sanitizer cleans what is left, and drops inputs, ids and `disabled`, so what must reach the page uses only what it keeps (`class`, `role`, `aria-*`, `tabindex`): headings move two levels down under the card's own h2 (a `#` never makes a second h1 on the page), a task item's checkbox is a read-only box drawn on a span (the checkbox atom's look) named by its state, and a code block takes `tabindex="0"` so a keyboard can scroll it (wave C Task 8), as does the box a table scrolls in when it is wider than the card.
 */
const markdown = new Marked({
  gfm: true,
  extensions: [mentionToken],
  // `block` is false for `parseInline`, which lexes inline only: honoured, so a later inline use is not lexed as blocks without a word.
  hooks: {
    provideLexer: (block) => (source, options) => {
      const lexer = new BoundedLexer(options);
      return block === false ? lexer.inlineTokens(source) : lexer.lex(source);
    },
  },
  renderer: {
    html: ({ text }) => escapeHtml(text),
    heading({ tokens, depth }) {
      const level = Math.min(depth + 2, 6);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },
    listitem(item) {
      if (!item.task) return false;
      return `<li class="task${item.checked ? ' done' : ''}">${this.parser.parse(item.tokens)}</li>\n`;
    },
    checkbox: ({ checked }) =>
      `<span class="wl-checkbox wl-checkbox--disabled${checked ? ' wl-checkbox--checked' : ''}" role="img" aria-label="${escapeHtml(checked ? TASK_STATE.done : TASK_STATE.open)}"></span>`,
    code(token) {
      return Renderer.prototype.code.call(this, token).replace(/^<pre>/, '<pre tabindex="0">');
    },
    table(token) {
      return `<div class="table" tabindex="0">${Renderer.prototype.table.call(this, token)}</div>\n`;
    },
    image: ({ href, text }) => {
      // A file of the issue (by the raw address, never a resolved one): a picture that opens the viewer, only while the file is live; nothing otherwise.
      const file = attachmentIdOf(href);
      if (file) {
        const size = sizes.get(file);
        const box = size ? ` width="${size[0]}" height="${size[1]}"` : '';
        return files.has(file)
          ? `<img src="${attachmentPath(file)}"${box} alt="${escapeHtml(text)}" class="wl-file" role="button" tabindex="0" aria-label="${escapeHtml(OPEN(text))}">`
          : '';
      }
      if (!/^https:\/\//i.test(href)) return escapeHtml(text);
      if (remoteImages() && !outside) return false; // marked's own <img>
      // The CSP lets no other host's picture load (a reader's browser would tell the host who reads): a link to it.
      if (inLink) return escapeHtml(text);
      return `<a href="${escapeHtml(href)}" rel="noopener noreferrer">${escapeHtml(text || href)}</a>`;
    },
    link(token) {
      const file = attachmentIdOf(token.href);
      if (file && !files.has(file)) return '';
      if (!LINK_ADDRESS.test(token.href)) return this.parser.parseInline(token.tokens);
      inLink = true;
      try {
        return Renderer.prototype.link
          .call(this, token)
          .replace(/^<a href="[^"]*"/, '$& rel="noopener noreferrer"');
      } finally {
        inLink = false;
      }
    },
  },
});

/** Never throws, and never depends on how much stack is left: a description nested deeper than `MOST_LEVELS` is shown as plain text. `people` names the mentioned (id to current name); `live` holds the ids of the issue's files a text may draw; `pictures` their sizes, where known; `outsider` marks a customer's text (see `outside`). */
export function renderMarkdown(
  source: string,
  people: ReadonlyMap<string, string> = new Map(),
  live: ReadonlySet<string> = new Set(),
  pictures: ReadonlyMap<string, readonly [number, number]> = new Map(),
  outsider = false,
): string {
  names = people;
  files = live;
  sizes = pictures;
  outside = outsider;
  try {
    return markdown.parse(source, { async: false, breaks: outsider });
  } catch {
    return `<p>${escapeHtml(source)}</p>`;
  } finally {
    names = new Map();
    files = new Set();
    sizes = new Map();
    outside = false;
  }
}
