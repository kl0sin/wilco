// The one scorer of the guide (help.ts), apart from the schemas so it imports nothing at run time: the public site (scripts/site.mjs) ships this file to the browser with its types stripped, so the site's search ranks the pages as the app's help, ⌘K and the MCP tool search_help do.
import type { HelpCategory, HelpPage } from './help.js';

/** The guide's categories, in its order: a page's category is its top folder. Admin shows as a segment only to people who administer something; its pages are found by search for everyone. */
export const HELP_CATEGORIES = [
  'start',
  'issues',
  'views',
  'plan',
  'ideas',
  'assistants',
  'admin',
] as const;

const norm = (text: string) =>
  text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '');
/** Short endings stripped, so "releases", "shipping" and "planned" find "release", "ship" and "plan" (a word matches where it starts a word, so a short stem is enough). */
const stem = (word: string) => {
  const cut =
    word.length > 5 && word.endsWith('ing')
      ? word.slice(0, -3)
      : word.length > 4 && word.endsWith('ed')
        ? word.slice(0, -2)
        : word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
          ? word.slice(0, -1)
          : word;
  return cut !== word && /([b-df-hj-np-tv-z])\1$/.test(cut) ? cut.slice(0, -1) : cut;
};
const STOP = new Set(
  'a an the to do i how in of my is can what where and or on for with it'.split(' '),
);
/** `word` starts a word of `text`. */
const hits = (text: string, word: string) =>
  new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text);

export type HelpHit = { page: HelpPage; score: number; matched: string | null };

/** The one scorer: every word must be found somewhere, and each scores by the best place it is found (title 6, an `also` entry 5, a heading 3, the summary 2); the whole phrase inside the title or an `also` entry adds 8. Best first, ties in the guide's category order. `matched`: the `also` entry that matched when the title does not hold every word (often Jira's word, "fix version"). */
export function searchHelp(
  pages: readonly HelpPage[],
  query: string,
  category?: HelpCategory,
): HelpHit[] {
  const words = [
    ...new Set(
      norm(query)
        .split(/[^a-z0-9⌘]+/)
        .map(stem)
        .filter((word) => word.length >= 2 && !STOP.has(word)),
    ),
  ];
  if (words.length === 0) return [];
  const phrase = norm(query).trim();
  const found: HelpHit[] = [];
  for (const page of pages) {
    if (category && page.category !== category) continue;
    const title = norm(page.title);
    const places: [string, number][] = [
      [title, 6],
      [norm(page.also.join(', ')), 5],
      [norm(page.headings.join(' · ')), 3],
      [norm(page.summary), 2],
    ];
    let score = 0;
    for (const word of words) {
      const best = Math.max(0, ...places.filter(([text]) => hits(text, word)).map(([, s]) => s));
      if (!best) {
        score = 0;
        break;
      }
      score += best;
    }
    if (!score) continue;
    if (title.includes(phrase) || page.also.some((entry) => norm(entry).includes(phrase)))
      score += 8;
    const count = (entry: string) => words.filter((word) => hits(norm(entry), word)).length;
    const why = words.every((word) => hits(title, word))
      ? undefined
      : [...page.also].sort((a, b) => count(b) - count(a))[0];
    found.push({ page, score, matched: why && count(why) ? why : null });
  }
  const order = (page: HelpPage) => HELP_CATEGORIES.indexOf(page.category);
  return found.sort((a, b) => b.score - a.score || order(a.page) - order(b.page));
}
