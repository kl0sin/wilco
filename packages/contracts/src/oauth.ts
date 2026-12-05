import * as z from 'zod/mini';
import { createTokenSchema, tokenScopeSchema } from './tokens.js';

// MCP sign-in (OAuth) on /mcp/oauth (design 2026-12-03-wilco-mcp-oauth). The scopes are the token's access levels.
export const OAUTH_SCOPES = ['issues:read', 'issues:write'] as const;

// The hosts plain http is allowed on (clients allow OAuth over http on loopback only). `URL.hostname` keeps an IPv6 address's brackets.
export function isLoopbackHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

// A redirect a client may register (decision 4): at most 2000 characters, no fragment, no user info, no backslash (a browser reads it as a slash, so `https://evil.example\@a.example` goes to evil.example), and https, or http on a loopback host. Custom schemes are refused.
export function redirectUriAllowed(value: string): boolean {
  if (value.length > 2000 || value.includes('\\') || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (value.includes('#') || url.username !== '' || url.password !== '') return false;
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLoopbackHost(url.hostname));
}

// Dynamic client registration (RFC 7591). Unknown fields are ignored: clients send more than wilco reads.
export const registerClientSchema = z.object({
  redirect_uris: z
    .array(z.string().check(z.refine(redirectUriAllowed)))
    .check(z.minLength(1), z.maxLength(5)),
  client_name: z.optional(z.unknown()),
});
export type RegisterClient = z.infer<typeof registerClientSchema>;

// The authorization request's parameters as the client put them in the consent page's address; each is read and checked by the API (decision 5). Unknown ones are ignored.
const param = z.optional(z.string().check(z.maxLength(4000)));
export const authorizeParamsSchema = z.object({
  response_type: param,
  client_id: param,
  redirect_uri: param,
  code_challenge: param,
  code_challenge_method: param,
  state: param,
  scope: param,
  resource: param,
});
export type AuthorizeParams = z.infer<typeof authorizeParamsSchema>;

// What the consent page shows (decision 7): the client as it named itself (untrusted) and where it returns, and for a CIMD client the host its document came from and its whole client id; the access the request preselects; the client's earlier connection, which this one replaces (decision 8). Or an error: `redirect` set when the error goes back to the client, null for a link that is not valid.
export const authorizePreviewSchema = z.union([
  z.object({
    client: z.object({
      name: z.string(),
      redirectHost: z.string(),
      document: z.optional(z.object({ host: z.string(), url: z.string() })),
    }),
    access: tokenScopeSchema,
    earlier: z.nullable(z.object({ lastUsedAt: z.nullable(z.iso.datetime()) })),
  }),
  z.object({ error: z.string(), redirect: z.nullable(z.string()) }),
]);
export type AuthorizePreview = z.infer<typeof authorizePreviewSchema>;

// The person's answer: Deny, or Allow with the token form's fields.
export const authorizeDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ params: authorizeParamsSchema, decision: z.literal('deny') }),
  z.object({
    params: authorizeParamsSchema,
    decision: z.literal('allow'),
    token: createTokenSchema,
  }),
]);
export type AuthorizeDecision = z.infer<typeof authorizeDecisionSchema>;

// Where the page sends the browser next: the client's redirect with a code, or with an error.
export const authorizeAnswerSchema = z.object({ redirect: z.string() });
export type AuthorizeAnswer = z.infer<typeof authorizeAnswerSchema>;
