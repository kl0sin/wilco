// What the person pastes (plan decision 40). Without the secret (after the panel closed) the token is a placeholder.
export const TOKEN_PLACEHOLDER = '<your token>';

export function claudeCodeCommand(mcpUrl: string, secret: string | null): string {
  return `claude mcp add --transport http --scope user wilco ${mcpUrl} --header "Authorization: Bearer ${secret ?? TOKEN_PLACEHOLDER}"`;
}
// The form for a project's shared .mcp.json: the token stays in the environment, never in the file.
export function claudeCodeProjectFile(mcpUrl: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        wilco: { type: 'http', url: mcpUrl, headers: { Authorization: 'Bearer ${WILCO_TOKEN}' } },
      },
    },
    null,
    2,
  );
}
export function tokenExport(secret: string | null): string {
  return `export WILCO_TOKEN="${secret ?? TOKEN_PLACEHOLDER}"`;
}
export function codexConfig(mcpUrl: string): string {
  return `[mcp_servers.wilco]\nurl = "${mcpUrl}"\nbearer_token_env_var = "WILCO_TOKEN"`;
}
