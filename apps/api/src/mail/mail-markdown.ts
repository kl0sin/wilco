import { Marked, type Token, type Tokens } from 'marked';

// A team reply's Markdown in a mail (Customer Service design, "Email": plain text with a light HTML version; role scan 2026-12-20), read as the portal reads it (apps/web portal-markdown.ts): GitHub flavour, line breaks kept, raw HTML as text, a heading as strong text, a link only to a web or mail address. Nothing cleans the HTML after it, so it is closed by itself: every value escaped, no picture (its words: the portal's files need a sign-in, and a mail loads nothing remote), no relative link (its words).

export const escape = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const WEB = /^(?:https?:|mailto:)/i;

// The editor writes & < > outside code as entities (tiptap's encodeHtmlEntities): in plain words each is its character.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const words = (text: string): string =>
  text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-z]+));/g,
    (entity, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED[name] ?? entity;
      const code = dec ? Number(dec) : parseInt(hex!, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    },
  );

const markdown = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: ({ text }) => escape(text),
    heading({ tokens }) {
      return `<p><strong>${this.parser.parseInline(tokens)}</strong></p>\n`;
    },
    // marked keeps an image's words raw, entities and all (a link's words come decoded): read them as words, then escape once.
    image: ({ text }) => escape(words(text)),
    // A task's box as words: a mail draws no form control.
    checkbox: ({ checked }) => (checked ? '[x] ' : '[ ] '),
    link({ href, tokens }) {
      const words = this.parser.parseInline(tokens);
      return WEB.test(href) ? `<a href="${escape(href)}">${words}</a>` : words;
    },
  },
});

/** The reply as HTML for the mail's quote. Never throws: a text marked cannot read is its escaped words. */
export function markdownHtml(source: string): string {
  try {
    return markdown.parse(source, { async: false });
  } catch {
    return `<p>${escape(source)}</p>`;
  }
}

function inline(tokens: readonly Token[] = []): string {
  return tokens
    .map((token): string => {
      switch (token.type) {
        case 'escape':
        case 'codespan':
        case 'html':
          return token.text;
        case 'br':
          return '\n';
        case 'image':
          return words(token.text);
        case 'link': {
          // A link keeps its address after its words, unless its words are the address, with or without its scheme (a bare www. or mail address); a link without words is its address.
          const shown = inline(token.tokens);
          const address = token.href.replace(/^mailto:/i, '');
          if (!WEB.test(token.href)) return shown;
          if (shown === token.href || shown === token.href.replace(/^(?:https?:\/\/|mailto:)/i, ''))
            return shown;
          return shown ? `${shown} (${address})` : address;
        }
        default:
          return 'tokens' in token && token.tokens
            ? inline(token.tokens)
            : 'text' in token
              ? words(token.text)
              : '';
      }
    })
    .join('');
}

function blocks(tokens: readonly Token[], gap = '\n\n'): string {
  return tokens
    .flatMap((token): string[] => {
      switch (token.type) {
        case 'space':
        case 'checkbox':
          return [];
        case 'hr':
          return ['---'];
        case 'code':
          return [token.text];
        case 'html':
          return [token.text.trim()];
        case 'blockquote':
          return [blocks(token.tokens ?? []).replace(/^/gm, '> ')];
        case 'list':
          return [
            token.items
              .map((item: Tokens.ListItem, at: number) => {
                const mark = token.ordered ? `${Number(token.start || 1) + at}. ` : '- ';
                const box = item.task ? (item.checked ? '[x] ' : '[ ] ') : '';
                const text = blocks(item.tokens, item.loose ? '\n\n' : '\n');
                return mark + box + text.replace(/\n/g, `\n${' '.repeat(mark.length)}`);
              })
              .join(token.loose ? '\n\n' : '\n'),
          ];
        case 'table':
          return [
            [token.header, ...token.rows]
              .map((row: Tokens.TableCell[]) => row.map((cell) => inline(cell.tokens)).join(' | '))
              .join('\n'),
          ];
        default:
          return [inline([token])];
      }
    })
    .join(gap);
}

/** The reply as plain words for the mail's text: no marks, no escapes, no entities; a list keeps its numbers or dashes, a link its address. Never throws. */
export function markdownText(source: string): string {
  try {
    return blocks(markdown.lexer(source));
  } catch {
    return source;
  }
}
