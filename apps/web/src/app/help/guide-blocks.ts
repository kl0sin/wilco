import { Marked, type Token, type Tokens } from 'marked';

/** A block of a guide page as the article draws it: a heading with its GitHub id, a picture alone in its paragraph (a figure that opens larger), a code block (the app's code block with Copy), or anything else as HTML for `[innerHTML]` (Angular's sanitizer has the last word on it). */
export type GuideBlock =
  | { kind: 'heading'; depth: 2 | 3; id: string; text: string }
  | { kind: 'figure'; src: string; alt: string; size: readonly [number, number] | null }
  | { kind: 'code'; code: string; shell: boolean }
  | { kind: 'html'; html: string }
  /** A list whose steps hold a code block: drawn item by item, so each code block is the app's with Copy. */
  | { kind: 'list'; ordered: boolean; start: number; items: GuideBlock[][] };

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);

/** GitHub's heading ids, so `#write-the-release-notes` lands on the same heading here and on the git host. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/** A picture's address in the API: the guide's `../images/<name>` (or `images/<name>`). */
const imageName = (href: string) =>
  /(?:^|\/)images\/([a-z0-9-]+\.(?:png|jpe?g|webp))$/.exec(href)?.[1];
export const imageUrl = (name: string) => `/api/v1/help/images/${name}`;

/**
 * Where a link of the page at `from` (`plan/plan-and-ship-a-release`) goes: `/help/<path>` for another page of the guide, its `#heading` kept; null for a page the app does not show. External and same-page links stay as written.
 */
export function guideHref(href: string, from: string): string | null {
  if (/^(https?:|mailto:|#)/i.test(href)) return href;
  const [target = '', hash] = href.split('#');
  const here = from.split('/')[0] ?? '';
  const parts = target.replace(/\.md$/, '').split('/');
  const path =
    parts[0] === '..' && parts.length === 3
      ? `${parts[1]}/${parts[2]}`
      : parts.length === 1
        ? `${here}/${parts[0]}`
        : null;
  if (!path || !/^[a-z]+\/[a-z0-9-]+$/.test(path) || path.startsWith('self-host/')) return null;
  return `/help/${path}${hash ? `#${hash}` : ''}`;
}

/** A page's Markdown as blocks. Raw HTML in the source stays text; a link to a self-host page keeps its words and says where it lives; a link to a page not in the guide yet keeps its words. */
export function guideBlocks(
  markdown: string,
  from: string,
  sizes: Readonly<Record<string, readonly [number, number]>>,
  known: (path: string) => boolean,
): GuideBlock[] {
  const marked = new Marked({
    gfm: true,
    renderer: {
      html: ({ text }) => escapeHtml(text),
      link({ href, tokens }) {
        const words = this.parser.parseInline(tokens);
        if (/\.\.\/self-host\//.test(href))
          return `${words} <span class="out">${escapeHtml($localize`(in the self-host guide, outside the app)`)}</span>`;
        const to = guideHref(href, from);
        if (to === null) return words;
        if (to.startsWith('/help/') && !known(to.slice(6).split('#')[0] ?? '')) return words;
        const external = /^(https?:|mailto:)/i.test(to);
        return `<a href="${escapeHtml(to)}"${external ? ' rel="noreferrer"' : ''}>${words}</a>`;
      },
      image({ href, text }) {
        const name = imageName(href);
        return name ? `<img src="${imageUrl(name)}" alt="${escapeHtml(text)}">` : escapeHtml(text);
      },
    },
  });
  const codeOf = (token: Tokens.Code): GuideBlock => ({
    kind: 'code',
    code: token.text,
    shell: token.lang === 'sh' || token.lang === 'bash',
  });
  const holdsCode = (token: Token): boolean =>
    token.type === 'list' &&
    (token as Tokens.List).items.some((item) => item.tokens.some((each) => each.type === 'code'));
  const blocks: GuideBlock[] = [];
  for (const token of marked.lexer(markdown) as Token[]) {
    if (holdsCode(token)) {
      const list = token as Tokens.List;
      blocks.push({
        kind: 'list',
        ordered: list.ordered,
        start: typeof list.start === 'number' ? list.start : 1,
        items: list.items.map((item) =>
          item.tokens
            .filter((each) => each.type !== 'space')
            .map((each) =>
              each.type === 'code'
                ? codeOf(each as Tokens.Code)
                : { kind: 'html' as const, html: marked.parser([each]) },
            ),
        ),
      });
      continue;
    }
    if (token.type === 'space') continue;
    if (token.type === 'heading') {
      const { depth, text } = token as Tokens.Heading;
      if (depth === 1) continue;
      const plain = text.replace(/[*_`]/g, '');
      blocks.push({ kind: 'heading', depth: depth === 2 ? 2 : 3, id: slug(plain), text: plain });
      continue;
    }
    if (token.type === 'paragraph') {
      const inline = (token as Tokens.Paragraph).tokens.filter(
        (each) => !(each.type === 'text' && !each.raw.trim()),
      );
      const only = inline.length === 1 ? inline[0] : undefined;
      const name = only?.type === 'image' ? imageName((only as Tokens.Image).href) : undefined;
      if (only && name) {
        blocks.push({
          kind: 'figure',
          src: imageUrl(name),
          alt: (only as Tokens.Image).text,
          size: sizes[name] ?? null,
        });
        continue;
      }
    }
    if (token.type === 'code') {
      blocks.push(codeOf(token as Tokens.Code));
      continue;
    }
    const html = marked.parser([token]);
    blocks.push({
      kind: 'html',
      html: token.type === 'table' ? `<div class="table" tabindex="0">${html}</div>` : html,
    });
  }
  return blocks;
}
