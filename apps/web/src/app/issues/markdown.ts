import { Marked, Renderer } from 'marked';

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

/**
 * GitHub flavour. Raw HTML in the source becomes text, a task item keeps its state as text (the sanitizer drops checkboxes), an image shows only from an https address (anything else is its alt text), and a link sends no referrer (every link: `//host` and `/\host` are as external as `https:`). Angular's sanitizer cleans what is left.
 */
const markdown = new Marked({
  gfm: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    checkbox: ({ checked }) => (checked ? '[x] ' : '[ ] '),
    image: ({ href, text }) => (/^https:\/\//i.test(href) ? false : escapeHtml(text)), // false: marked's own <img>
    link(token) {
      if (!LINK_ADDRESS.test(token.href)) return this.parser.parseInline(token.tokens);
      return Renderer.prototype.link
        .call(this, token)
        .replace(/^<a href="[^"]*"/, '$& rel="noopener noreferrer"');
    },
  },
});

/** Never throws: marked runs out of stack on deep nesting (some 2,000 `>`), and then the description is shown as plain text. */
export function renderMarkdown(source: string): string {
  try {
    return markdown.parse(source, { async: false });
  } catch {
    return `<p>${escapeHtml(source)}</p>`;
  }
}
