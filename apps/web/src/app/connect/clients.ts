import type { Token } from '@wilco/contracts';

/** The assistants the connect page has a step for (MCP connect, delivery A2). */
export type Client = 'claude' | 'codex' | 'desktop' | 'other';

export const CLIENTS: readonly { value: Client; label: string }[] = [
  { value: 'claude', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'desktop', label: 'Claude Desktop' },
  { value: 'other', label: $localize`Other` },
];

export const isClient = (value: unknown): value is Client =>
  CLIENTS.some((client) => client.value === value);

/** What a token is called when its name is left empty: "Claude Code on 3 Dec", "Assistant on 3 Dec" for Other. */
export function defaultTokenName(client: Client, day: string): string {
  const who =
    client === 'other'
      ? $localize`Assistant`
      : (CLIENTS.find((item) => item.value === client)?.label ?? '');
  return $localize`${who}:client: on ${day}:day:`;
}

// The names MCP clients give themselves (clientInfo.name), as people know them. Codex has sent both.
const KNOWN: Record<string, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  'codex-mcp-client': 'Codex',
};

/** The name a token's last client gave itself, as people know it; one wilco does not know is shown as sent. */
export const clientDisplayName = (sent: string): string =>
  Object.hasOwn(KNOWN, sent) ? (KNOWN[sent] ?? sent) : sent;

/** The name a connection goes by in "Your connections" and "Connected as …": a sign-in by the name its client registered under, without the " (wilco)" Claude Code adds to it; a token by its own name. */
export function connectionName(token: Pick<Token, 'kind' | 'clientName' | 'name'>): string {
  const registered =
    token.kind === 'sign-in' ? token.clientName?.replace(/\s*\(wilco\)$/i, '') : '';
  return registered || token.name;
}
