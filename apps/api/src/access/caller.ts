import type { TokenScope } from '@wilco/contracts';

// The channel a request came through. `api` joins when tokens reach /api/v1 (decision 17 of milestone 5 keeps them on /mcp only). Only the trial import's audit entry uses `import` (milestone 4, decision 6). `portal`: a customer person through the support portal (Customer Service design).
export type Via = 'web' | 'mcp' | 'import' | 'portal';
export type { TokenScope } from '@wilco/contracts';
export type RequestOrigin = {
  via: Via;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
  // What an MCP client calls itself: untrusted, a detail in history, never used for a decision.
  clientName: string | null;
};
export type TokenCredential = {
  kind: 'token';
  id: string;
  scope: TokenScope;
  projectIds: readonly string[] | null;
};
export type Caller = RequestOrigin & {
  userId: string;
  credential: { kind: 'session'; id: string } | TokenCredential;
};
