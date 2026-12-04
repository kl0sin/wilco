import type { McpServer, ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import {
  getHelpPageInput,
  getHelpPageOutput,
  searchHelp,
  searchHelpInput,
  searchHelpOutput,
} from '@wilco/contracts';
import * as z from 'zod/mini';
import type { Access } from '../access/access.js';
import type { Guide } from '../help/guide.js';
import { apiError } from '../http/api-error.js';
import { withJsonSchema } from './json-schema.js';
import type { runTool } from './tool-result.js';

// The guide's tools (help prototype, notes.md "What the MCP tools share with it"): for every token, read-only. They read the index the web reads and rank with the same scorer, so an assistant finds the pages a person would; Admin pages are answered to everyone, as the web finds them by search. Page paths are those of `/help/<path>`, so an answer can link the page.

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;
const MOST = 8;

/** The Markdown an assistant reads: each picture as its alt text, since it cannot open the app's pictures. */
export function withoutPictures(markdown: string): string {
  return markdown.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) => `(Picture: ${alt})`);
}

export function registerHelpTools(
  server: McpServer,
  guide: Guide,
  callAccess: (ctx: ServerContext) => Access,
  run: typeof runTool,
  logger: Logger,
): void {
  server.registerTool(
    'search_help',
    {
      title: 'Search wilco’s help',
      description:
        'Pages of wilco’s own guide that answer how to do something in wilco (ship a release, connect an assistant, add a custom field), best first, at most eight: each with its path, title, summary and who it is for. Jira’s words work too ("fix version", "story points"). category narrows to one of start, issues, views, plan, ideas, assistants, admin. Read a page with get_help_page.',
      inputSchema: withJsonSchema(searchHelpInput),
      outputSchema: withJsonSchema(searchHelpOutput),
      annotations: READ,
    },
    ({ query, category }, ctx) =>
      run(async () => {
        callAccess(ctx);
        const pages = searchHelp(guide.index.pages, query, category)
          .slice(0, MOST)
          .map(({ page, matched }) => ({
            path: page.path,
            category: page.category,
            title: page.title,
            summary: page.summary,
            for: page.for,
            matched,
          }));
        const output = z.parse(searchHelpOutput, { pages });
        const text =
          pages.length === 0
            ? `Nothing in wilco’s help matches ${JSON.stringify(query)}. Try other words.`
            : pages
                .map(
                  (page) =>
                    `${page.path}: ${page.title}. ${page.summary} For: ${page.for}${page.matched ? ` Matches “${page.matched}”.` : ''}`,
                )
                .join('\n');
        return { text, structured: output };
      }, logger),
  );

  server.registerTool(
    'get_help_page',
    {
      title: 'Read a page of wilco’s help',
      description:
        'One page of wilco’s guide by its path from search_help (such as plan/plan-and-ship-a-release): its title, who it is for and its Markdown, each picture as its description. The page in the app is /help/<path>.',
      inputSchema: withJsonSchema(getHelpPageInput),
      outputSchema: withJsonSchema(getHelpPageOutput),
      annotations: READ,
    },
    ({ path }, ctx) =>
      run(async () => {
        callAccess(ctx);
        const doc = guide.doc(path);
        if (!doc)
          throw apiError(
            404,
            'help_not_found',
            'There is no such help page. Call search_help for the paths.',
          );
        const { page } = doc;
        const output = z.parse(getHelpPageOutput, {
          path: page.path,
          category: page.category,
          title: page.title,
          summary: page.summary,
          for: page.for,
          markdown: withoutPictures(doc.markdown),
        });
        return {
          text: `# ${page.title}\n\nFor: ${page.for}\n\n${output.markdown}`,
          structured: output,
        };
      }, logger),
  );
}
