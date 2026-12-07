import * as z from 'zod/mini';

// Help in the app (help prototype, notes.md "How the app gets the pages"): the guide in docs/guide ships in the image, the API reads it at start into this index, and one scorer ranks it for the help home, the command menu and the MCP tool search_help, so a person and an assistant get the same top pages for the same words.

export { HELP_CATEGORIES, searchHelp, type HelpHit } from './help-search.js';
import { HELP_CATEGORIES } from './help-search.js';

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
