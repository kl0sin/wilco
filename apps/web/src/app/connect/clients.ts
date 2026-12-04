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

/** The name a token's last client gave itself, as people know it; one wilco does not know is shown as sent. Claude Desktop's add-on passes its sessions through mcp-remote, which adds " (via mcp-remote 0.16.7)": Desktop's chat calls itself "claude-ai" there, and its agent "local-agent-mode-<server>" with or without it. */
export function clientDisplayName(sent: string): string {
  const bridged = /^(.+) \(via mcp-remote [^)]*\)$/.exec(sent)?.[1];
  const name = bridged ?? sent;
  if (name.startsWith('local-agent-mode-') || bridged === 'claude-ai') return 'Claude Desktop';
  return Object.hasOwn(KNOWN, name) ? (KNOWN[name] ?? sent) : sent;
}

/** The name a connection goes by in "Your connections" and "Connected as …": a sign-in by the name its client registered under, without the " (wilco)" Claude Code adds to it; a token by its own name. */
export function connectionName(token: Pick<Token, 'kind' | 'clientName' | 'name'>): string {
  const registered =
    token.kind === 'sign-in' ? token.clientName?.replace(/\s*\(wilco\)$/i, '') : '';
  return registered || token.name;
}

// The assistants the Connected page names, each with whom the person goes back to (connect-done prototype): a registered name is chosen by whoever registered, so any other is "Your assistant".
const ARRIVALS: Record<string, string> = {
  'Claude Desktop': 'Claude',
  'Claude Code': 'Claude',
  Claude: 'Claude',
  Codex: 'Codex',
};

/** A sign-in's assistant when it is one wilco knows: its name and whom to go back to ("Claude"); else null. */
export function knownAssistant(
  token: Pick<Token, 'kind' | 'clientName' | 'name'>,
): { name: string; back: string } | null {
  const name = connectionName(token);
  const back = Object.hasOwn(ARRIVALS, name) ? ARRIVALS[name] : undefined;
  return back ? { name, back } : null;
}

/** How long after its sign-in a connection still counts as the one that just arrived. */
export const FRESH_MS = 10 * 60_000;

/** How far ahead of the browser's clock a sign-in may be made and still count: a little drift, not a clock far behind. */
const AHEAD_MS = 2 * 60_000;

/** The connection the Connected page speaks of: the person's newest live sign-in made in the last ten minutes, or null (the page opened by hand later). A clock a little behind the server's counts a just-made one as fresh too. */
export function freshConnection(tokens: readonly Token[], now: number): Token | null {
  let newest: Token | null = null;
  for (const token of tokens) {
    const age = now - Date.parse(token.createdAt);
    const live = token.revokedAt === null && Date.parse(token.expiresAt) > now;
    // ponytail: the window is on the browser's clock; one far off the server's shifts it. Compare with the server's time if that ever matters.
    if (token.kind !== 'sign-in' || !live || age > FRESH_MS || age < -AHEAD_MS) continue;
    if (!newest || Date.parse(token.createdAt) > Date.parse(newest.createdAt)) newest = token;
  }
  return newest;
}
