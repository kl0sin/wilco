import type { ProjectListItem, Token } from '@wilco/contracts';

/** For the connect specs: invented data only. Tokens in fixtures are never shaped like a real one beyond the `wilco_` prefix. */
export const NOW_ISO = '2026-11-20T14:35:00.000Z';
export const MCP_URL = 'https://wilco.example.com/mcp';
export const SECRET = `wilco_${'0'.repeat(64)}`;

export const FLT: ProjectListItem = {
  id: '019aa0c0-0000-7000-8000-000000000100',
  key: 'FLT',
  name: 'Fleet',
  description: null,
  visibility: 'organisation',
  kind: 'delivery',
  archivedAt: null,
  sprints: true,
  role: 'Admin',
  assignedToMe: 0,
  activity: Array<number>(14).fill(0),
  lastChangeAt: null,
  recentActors: [],
  customerService: false,
};
export const OPS: ProjectListItem = {
  ...FLT,
  id: '019aa0c0-0000-7000-8000-000000000101',
  key: 'OPS',
  name: 'Operations',
};

/** A token whose id ends in `id` (two hex characters). */
export const token = (id: string, fields: Partial<Token> = {}): Token => ({
  id: `019aa0c0-0000-7000-8000-0000000000${id}`,
  name: 'Claude Code on laptop',
  prefix: 'wilco_3f9a1c2e',
  scope: 'issues:read',
  projects: null,
  hiddenProjects: 0,
  createdAt: '2026-11-19T10:00:00.000Z',
  expiresAt: '2027-02-17T10:00:00.000Z',
  lastUsedAt: null,
  lastClient: null,
  revokedAt: null,
  kind: 'token',
  clientName: null,
  ...fields,
});

/** The answer of GET /tokens. */
export const list = (...items: Token[]) => ({
  status: 200,
  body: { mcpUrl: MCP_URL, oauthUrl: null, public: false, mcpbUrl: null, items },
});
export const OAUTH_URL = 'https://wilco.example.com/mcp/oauth';
export const MCPB_URL = 'https://wilco.example.com/connect/wilco.mcpb';
/** The answer of GET /tokens where sign-in is on: `local` on http://localhost, `vpn` on https not on the internet, `public` with WILCO_PUBLIC. */
export const signInList = (install: 'local' | 'vpn' | 'public', ...items: Token[]) => {
  const base = install === 'local' ? 'http://localhost:3230' : 'https://wilco.example.com';
  return {
    status: 200,
    body: {
      mcpUrl: `${base}/mcp`,
      oauthUrl: `${base}/mcp/oauth`,
      public: install === 'public',
      mcpbUrl: `${base}/connect/wilco.mcpb`,
      items,
    },
  };
};
