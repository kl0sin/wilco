import { Marked, Renderer } from 'marked';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

/** A file of the request, as the portal API writes its address into a team reply. */
const PORTAL_FILE = /^\/api\/v1\/portal\/files\/([0-9a-f-]{36})$/i;
/** Web and mail addresses; anything else is its words alone. */
const LINK_ADDRESS = /^(?:https?:|mailto:)/i;

/** The address a picture of the request loads from: `PortalClient.fileUrl`, which adds the preview in a preview. */
let fileUrl: (id: string) => string = (id) => `/api/v1/portal/files/${id}`;

/** The portal's Markdown (Customer Service web plan, Tasks 3 and 4): a product's information and a team member's reply. GitHub flavour with line breaks kept; raw HTML becomes text; a heading is strong text (the page has its own); a link only to a web or mail address, sending no referrer; a picture only of the request's own files, any other picture its words. Angular's sanitizer cleans what is left. */
const markdown = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    heading({ tokens }) {
      return `<p><strong>${this.parser.parseInline(tokens)}</strong></p>\n`;
    },
    image: ({ href, text }) => {
      const file = PORTAL_FILE.exec(href)?.[1];
      return file
        ? `<img src="${escapeHtml(fileUrl(file))}" alt="${escapeHtml(text)}" loading="lazy">`
        : escapeHtml(text);
    },
    link(token) {
      if (PORTAL_FILE.test(token.href)) {
        const file = PORTAL_FILE.exec(token.href)![1]!;
        return `<a href="${escapeHtml(fileUrl(file))}">${this.parser.parseInline(token.tokens)}</a>`;
      }
      if (!LINK_ADDRESS.test(token.href)) return this.parser.parseInline(token.tokens);
      return Renderer.prototype.link
        .call(this, token)
        .replace(/^<a href="[^"]*"/, '$& rel="noopener noreferrer"');
    },
  },
});

/** Never throws: a text marked cannot read (nested past the stack) is shown as plain text. `files` gives a request file's address, with the preview in a preview. */
export function portalMarkdown(source: string, files?: (id: string) => string): string {
  if (files) fileUrl = files;
  try {
    return markdown.parse(source, { async: false });
  } catch {
    return `<p>${escapeHtml(source)}</p>`;
  } finally {
    fileUrl = (id) => `/api/v1/portal/files/${id}`;
  }
}
