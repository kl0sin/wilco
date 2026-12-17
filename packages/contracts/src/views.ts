import * as z from 'zod/mini';
import { personRefSchema } from './access.js';
import { versionSchema } from './issues.js';
import { FILTER_VALUE, FILTER_VALUES_CAP } from './mcp.js';
import { storable } from './projects.js';
import { eachOnce, SPRINT_NUMBER } from './sprints.js';

// Saved views (design 2026-11-30-wilco-views): a page's filters, and on the board its scope, saved under a name for everyone who reads the project.
export const VIEW_PAGES = ['issues', 'backlog', 'board', 'ideas'] as const;
export const viewPageSchema = z.enum(VIEW_PAGES);
export type ViewPage = z.infer<typeof viewPageSchema>;

// The address keys each page saves, in the page's own order. Never `text`, `peek`, `changed`, `tab` or `view`. Ideas also saves `f-<field id>`, after these.
export const VIEW_KEYS = {
  issues: ['status', 'type', 'assignee', 'priority', 'label', 'epic', 'sprint', 'customer'],
  backlog: ['type', 'assignee', 'priority', 'label', 'epic', 'customer'],
  board: ['type', 'assignee', 'priority', 'label', 'epic', 'scope', 'customer'],
  ideas: ['health', 'owner', 'stage'],
} as const satisfies Record<ViewPage, readonly string[]>;

const FIELD_KEY = /^f-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idOrNone = z.union([z.uuid(), z.literal('none')]);
const one = (pattern: RegExp) => z.string().check(z.regex(pattern));
// One value per key. A key held once at most: the sprint and the scope.
const VALUE: Record<string, z.core.$ZodType> = {
  ...FILTER_VALUE,
  sprint: one(new RegExp(`^(backlog|${SPRINT_NUMBER.source.slice(1, -1)})$`)),
  scope: z.enum(['sprint', 'open']),
  health: z.enum(['on_track', 'at_risk', 'off_track', 'none']),
  owner: idOrNone,
  stage: FILTER_VALUE.status,
};
const SINGLE = new Set(['sprint', 'scope', 'customer']);

/** The one rule of what a view may save, for the API and the web: every key the page's, every value well-formed, no key over the cap, at least one value. A value that names nothing is kept; nothing is ever dropped, so a view never widens. Gives the query in its canonical form: the page's key order, values as given, as URLSearchParams writes it. */
export const viewQuerySchema = (page: ViewPage) =>
  z.pipe(
    z.string().check(z.maxLength(4000)),
    z.transform((raw: string, ctx) => {
      const refuse = (message: string) => {
        ctx.issues.push({ code: 'custom', message, input: raw });
        return z.NEVER;
      };
      const sent = new URLSearchParams(raw);
      const keys: readonly string[] = VIEW_KEYS[page];
      const order = (key: string) => (keys.includes(key) ? keys.indexOf(key) : keys.length);
      const held = new Map<string, string[]>();
      for (const [key, value] of sent) {
        const schema = page === 'ideas' && FIELD_KEY.test(key) ? idOrNone : VALUE[key];
        if (!schema || (!keys.includes(key) && !(page === 'ideas' && FIELD_KEY.test(key))))
          return refuse(`A ${page} view does not keep ${key}.`);
        const parsed = z.safeParse(schema, value);
        if (!parsed.success) return refuse(`A value of ${key} is malformed.`);
        const values = held.get(key) ?? [];
        values.push(String(parsed.data));
        if (values.length > (SINGLE.has(key) ? 1 : FILTER_VALUES_CAP))
          return refuse(`${key} holds too many values.`);
        held.set(key, values);
      }
      if (held.size === 0) return refuse('A view keeps at least one value.');
      const out = new URLSearchParams();
      for (const key of [...held.keys()].sort((a, b) => order(a) - order(b)))
        for (const value of held.get(key) ?? []) out.append(key, value);
      return out.toString();
    }),
  );

// Runs of white space (a no-break space too) are one space, so two names never look alike in the sidebar.
export const viewNameSchema = z.string().check(
  z.overwrite((name) => name.replace(/\s+/g, ' ')),
  z.trim(),
  z.minLength(1),
  z.maxLength(60),
  storable(),
);

export const projectViewSchema = z.object({
  id: z.uuid(),
  page: viewPageSchema,
  name: z.string(),
  query: z.string(),
  position: z.int(),
  version: versionSchema,
  createdBy: personRefSchema,
  updatedBy: personRefSchema,
  updatedAt: z.iso.datetime(),
});
export type ProjectView = z.infer<typeof projectViewSchema>;
export const projectViewListSchema = z.array(projectViewSchema);

// `POST /projects/:key/views`. The query is checked against its page by viewQuerySchema in the service (422 `view_query`).
export const createViewSchema = z.strictObject({
  page: viewPageSchema,
  name: viewNameSchema,
  query: z.string().check(z.maxLength(4000)),
});
export type CreateView = z.infer<typeof createViewSchema>;

// `PATCH /projects/:key/views/:id`: a name, a query or both, at the version read.
export const changeViewSchema = z
  .strictObject({
    version: versionSchema,
    name: z.optional(viewNameSchema),
    query: z.optional(z.string().check(z.maxLength(4000))),
  })
  .check(
    z.refine((body) => body.name !== undefined || body.query !== undefined, {
      message: 'A change names a name or a query.',
    }),
  );
export type ChangeView = z.infer<typeof changeViewSchema>;

// `PUT /projects/:key/views/order`: every view of the project, once.
export const reorderViewsSchema = z.strictObject({
  ids: z.array(z.uuid()).check(z.minLength(1), z.maxLength(50), z.refine(eachOnce)),
});
export type ReorderViews = z.infer<typeof reorderViewsSchema>;

// `POST /projects/:key/views/:id/restore`.
export const restoreViewSchema = z.strictObject({ version: versionSchema });
export type RestoreView = z.infer<typeof restoreViewSchema>;
