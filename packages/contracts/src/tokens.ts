import * as z from 'zod/mini';
import { projectKeySchema, storable } from './projects.js';

export const tokenScopeSchema = z.enum(['issues:read', 'issues:write']);
export type TokenScope = z.infer<typeof tokenScopeSchema>;
// The screen's choices, in days; the API takes any whole number from 1 to 366.
export const TOKEN_EXPIRY_DAYS = [7, 30, 90, 365] as const;
export const MAX_ACTIVE_TOKENS = 20;

export const createTokenSchema = z.strictObject({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(100), storable()),
  scope: tokenScopeSchema,
  // Null or left out: every project the owner can see, now and later.
  projectIds: z.optional(
    z.nullable(z.array(z.uuid().check(z.toLowerCase())).check(z.minLength(1), z.maxLength(50))),
  ),
  expiresInDays: z.int().check(z.minimum(1), z.maximum(366)),
});
export type CreateToken = z.infer<typeof createTokenSchema>;

export const tokenSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  prefix: z.string(),
  scope: tokenScopeSchema,
  // The limit as the owner can see it now; null for no limit.
  projects: z.nullable(
    z.array(z.object({ id: z.uuid(), key: projectKeySchema, name: z.string() })),
  ),
  // Projects of the limit the owner can no longer see: counted, never named.
  hiddenProjects: z.int().check(z.minimum(0), z.maximum(50)),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  lastUsedAt: z.nullable(z.iso.datetime()),
  // The name the last MCP client on the token called itself, as it sent it (clientInfo: "claude-code", "codex", …), cleaned of control characters, at most 100 code points; null until a client names itself. Untrusted: the web shows it as text and maps the names it knows to their display names.
  lastClient: z.nullable(z.string().check(z.maxLength(200))),
  revokedAt: z.nullable(z.iso.datetime()),
  // How it was made: `sign-in` by an assistant signing in through the browser (MCP sign-in), `token` on the connect page.
  kind: z.enum(['sign-in', 'token']),
  // The name the sign-in client registered under ("Claude Code (wilco)", "Claude Desktop"), cleaned as registration cleans it; null for a token made on the page. Untrusted, like `lastClient`.
  clientName: z.nullable(z.string().check(z.maxLength(200))),
});
export type Token = z.infer<typeof tokenSchema>;
// `oauthUrl`: the address that signs in through the browser (/mcp/oauth), null where OAuth is off (a plain-http base that is not loopback). `public`: the install is on the internet over https (WILCO_PUBLIC), so Claude's servers reach it. `mcpbUrl`: Claude Desktop's add-on for this install, null where OAuth is off.
export const tokenListSchema = z.object({
  mcpUrl: z.url(),
  oauthUrl: z.nullable(z.url()),
  public: z.boolean(),
  mcpbUrl: z.nullable(z.url()),
  items: z.array(tokenSchema),
});
export type TokenList = z.infer<typeof tokenListSchema>;
// The only answer that ever carries the secret.
export const createdTokenSchema = z.object({ token: tokenSchema, secret: z.string() });
export type CreatedToken = z.infer<typeof createdTokenSchema>;
