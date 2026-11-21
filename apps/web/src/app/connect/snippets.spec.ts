import { claudeCodeCommand, claudeCodeProjectFile, codexConfig, tokenExport } from './snippets';

const URL_ = 'https://wilco.example.com/mcp';
const SECRET = `wilco_${'3f'.repeat(32)}`;

describe('snippets', () => {
  it('builds the Claude Code command with the secret, and with a placeholder without it', () => {
    expect(claudeCodeCommand(URL_, SECRET)).toBe(
      `claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp --header "Authorization: Bearer ${SECRET}"`,
    );
    expect(claudeCodeCommand(URL_, null)).toBe(
      'claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp --header "Authorization: Bearer <your token>"',
    );
  });
  it('keeps the token out of the project file and the Codex config', () => {
    expect(JSON.parse(claudeCodeProjectFile(URL_))).toEqual({
      mcpServers: {
        wilco: { type: 'http', url: URL_, headers: { Authorization: 'Bearer ${WILCO_TOKEN}' } },
      },
    });
    expect(codexConfig(URL_)).toBe(
      '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"\nbearer_token_env_var = "WILCO_TOKEN"',
    );
    expect(tokenExport(SECRET)).toBe(`export WILCO_TOKEN="${SECRET}"`);
    expect(tokenExport(null)).toBe('export WILCO_TOKEN="<your token>"');
  });
});
