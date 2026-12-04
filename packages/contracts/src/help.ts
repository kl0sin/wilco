import * as z from 'zod/mini';

// Help in the app (help prototype, notes.md "How the app gets the pages"): the guide in docs/guide ships in the image, the API reads it at start into this index, and one scorer ranks it for the help home, the command menu and the MCP tool search_help, so a person and an assistant get the same top pages for the same words.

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
export const helpCategorySchema = z.enum(HELP_CATEGORIES);
export type HelpCategory = z.infer<typeof helpCategorySchema>;

/** A page's address in the guide and in the app (`/help/<path>`): its folder and its file name without `.md`. */
export const HELP_PATH = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const helpPathSchema = z.string().check(z.regex(HELP_PATH));

/** One page of the index: its front matter, its category and its h2s. No text of its own: ranking reads these fields only, everywhere. */
export const helpPageSchema = z.object({
  path: z.string(),
  category: helpCategorySchema,
  title: z.string(),
  summary: z.string(),
  for: z.string(),
  also: z.array(z.string()),
  headings: z.array(z.string()),
});
export type HelpPage = z.infer<typeof helpPageSchema>;

/** `GET /api/v1/help`: every page, and each picture's size in CSS pixels (the shots are 2x, drawn at half), so a page reserves their boxes before they load. */
export const helpIndexSchema = z.object({
  pages: z.array(helpPageSchema),
  images: z.record(z.string(), z.tuple([z.number(), z.number()])),
});
export type HelpIndex = z.infer<typeof helpIndexSchema>;

/** `GET /api/v1/help/<path>`: the page's entry and its Markdown, front matter left out. */
export const helpDocSchema = z.object({ page: helpPageSchema, markdown: z.string() });
export type HelpDoc = z.infer<typeof helpDocSchema>;

export const searchHelpInput = z.strictObject({
  query: z.string().check(z.trim(), z.minLength(1), z.maxLength(200)),
  category: z.optional(helpCategorySchema),
});
export const searchHelpOutput = z.object({
  pages: z.array(
    z.object({
      path: z.string(),
      category: helpCategorySchema,
      title: z.string(),
      summary: z.string(),
      for: z.string(),
      matched: z.nullable(z.string()),
    }),
  ),
});
export const getHelpPageInput = z.strictObject({ path: helpPathSchema });
export const getHelpPageOutput = z.object({
  path: z.string(),
  category: helpCategorySchema,
  title: z.string(),
  summary: z.string(),
  for: z.string(),
  markdown: z.string(),
});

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
