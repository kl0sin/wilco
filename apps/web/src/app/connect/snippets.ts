// What the person pastes (plan decision 40; MCP connect, delivery A2). Without the secret (after the panel closed) the token is a placeholder.
export const TOKEN_PLACEHOLDER = '<your token>';

export function claudeCodeCommand(mcpUrl: string, secret: string | null): string {
  return `claude mcp add --transport http --scope user wilco ${mcpUrl} --header "Authorization: Bearer ${secret ?? TOKEN_PLACEHOLDER}"`;
}
export function tokenExport(secret: string | null): string {
  return `export WILCO_TOKEN="${secret ?? TOKEN_PLACEHOLDER}"`;
}
export function codexConfig(mcpUrl: string): string {
  return `[mcp_servers.wilco]\nurl = "${mcpUrl}"\nbearer_token_env_var = "WILCO_TOKEN"`;
}
// Claude Desktop starts local servers only, so wilco is reached through the mcp-remote bridge, which reads the token from its env (its own ${…} expansion) and sends it as a header. No argument holds a space: Claude Desktop on Windows splits one there, so "Bearer " lives in the env (mcp-remote's README). The bridge refuses plain http to a host other than localhost unless told to allow it.
export function claudeDesktopConfig(mcpUrl: string, secret: string | null): string {
  const { protocol, hostname } = new URL(mcpUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  const args = ['-y', 'mcp-remote', mcpUrl, '--header', 'Authorization:${WILCO_AUTH}'];
  if (protocol === 'http:' && !local) args.push('--allow-http');
  const env = { WILCO_AUTH: `Bearer ${secret ?? TOKEN_PLACEHOLDER}` };
  return JSON.stringify({ mcpServers: { wilco: { command: 'npx', args, env } } }, null, 2);
}
export function authorizationHeader(secret: string | null): string {
  return `Authorization: Bearer ${secret ?? TOKEN_PLACEHOLDER}`;
}

// MCP sign-in (design 2026-12-03-wilco-mcp-oauth, decision 14): one line, then the browser.
export function claudeCodeSignIn(oauthUrl: string): string {
  return `claude mcp add --transport http --scope user wilco ${oauthUrl}`;
}
export function codexSignIn(oauthUrl: string): string {
  return `codex mcp add wilco --url ${oauthUrl}`;
}
/** claude.ai's add-a-connector dialog, filled in. */
export function claudeAiConnectorLink(oauthUrl: string): string {
  return `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=wilco&connectorUrl=${encodeURIComponent(oauthUrl)}`;
}

/** The wilco CLI's npm package (CLI design, decision 12). The owner confirms this name before the package is published; until then `packages/cli` stays private and the line does not install yet. */
export const CLI_PACKAGE = '@wilco/cli';
export const cliInstall = `npm install -g ${CLI_PACKAGE}`;
export const cliFirst = 'wilco issues';
/** The CLI signs in through the browser, over the same consent screen as assistants, to this wilco's address. */
export function cliSignIn(base: string): string {
  return `wilco login --url ${base}`;
}
/** The token way for the CLI: the token on its standard input, as the other ready steps carry it inline. */
export function cliTokenSignIn(base: string, secret: string | null): string {
  return `echo "${secret ?? TOKEN_PLACEHOLDER}" | ${cliSignIn(base)} --with-token`;
}
