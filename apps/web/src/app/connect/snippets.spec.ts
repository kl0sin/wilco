import {
  authorizationHeader,
  claudeAiConnectorLink,
  claudeCodeCommand,
  claudeCodeSignIn,
  codexSignIn,
  claudeDesktopConfig,
  CLI_PACKAGE,
  cliInstall,
  cliSignIn,
  cliTokenSignIn,
  codexConfig,
  tokenExport,
} from './snippets';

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
  it('keeps the token out of the Codex config', () => {
    expect(codexConfig(URL_)).toBe(
      '[mcp_servers.wilco]\nurl = "https://wilco.example.com/mcp"\nbearer_token_env_var = "WILCO_TOKEN"',
    );
    expect(tokenExport(SECRET)).toBe(`export WILCO_TOKEN="${SECRET}"`);
    expect(tokenExport(null)).toBe('export WILCO_TOKEN="<your token>"');
  });
  it('bridges Claude Desktop through mcp-remote, the token in its env and named in the header', () => {
    expect(JSON.parse(claudeDesktopConfig(URL_, SECRET))).toEqual({
      mcpServers: {
        wilco: {
          command: 'npx',
          args: ['-y', 'mcp-remote', URL_, '--header', 'Authorization:${WILCO_AUTH}'],
          env: { WILCO_AUTH: `Bearer ${SECRET}` },
        },
      },
    });
  });
  it('keeps every bridge argument free of spaces, which Claude Desktop on Windows splits', () => {
    const { args } = (
      JSON.parse(claudeDesktopConfig('http://wilco.lan/mcp', null)) as {
        mcpServers: { wilco: { args: string[] } };
      }
    ).mcpServers.wilco;
    expect(args.filter((arg) => /\s/.test(arg))).toEqual([]);
  });
  it('allows plain http in the bridge only for a host other than localhost', () => {
    const args = (url: string) =>
      (
        JSON.parse(claudeDesktopConfig(url, SECRET)) as {
          mcpServers: { wilco: { args: string[] } };
        }
      ).mcpServers.wilco.args;
    expect(args('http://localhost:3000/mcp')).not.toContain('--allow-http');
    expect(args('http://wilco.lan/mcp')).toContain('--allow-http');
  });
  it('gives the header for any other client', () => {
    expect(authorizationHeader(SECRET)).toBe(`Authorization: Bearer ${SECRET}`);
  });

  it('builds the sign-in lines and the claude.ai link with the address percent-encoded', () => {
    const oauth = 'https://wilco.example.com/mcp/oauth';
    expect(claudeCodeSignIn(oauth)).toBe(
      'claude mcp add --transport http --scope user wilco https://wilco.example.com/mcp/oauth',
    );
    expect(codexSignIn(oauth)).toBe(
      'codex mcp add wilco --url https://wilco.example.com/mcp/oauth',
    );
    expect(claudeAiConnectorLink(oauth)).toBe(
      'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=wilco&connectorUrl=https%3A%2F%2Fwilco.example.com%2Fmcp%2Foauth',
    );
  });

  it('installs the wilco CLI from its package and signs it in to this wilco by its address', () => {
    expect(cliInstall).toBe(`npm install -g ${CLI_PACKAGE}`);
    expect(cliSignIn('https://wilco.example.com')).toBe(
      'wilco login --url https://wilco.example.com',
    );
    expect(cliTokenSignIn('https://wilco.example.com', SECRET)).toBe(
      `echo "${SECRET}" | wilco login --url https://wilco.example.com --with-token`,
    );
    expect(cliTokenSignIn('https://wilco.example.com', null)).toBe(
      'echo "<your token>" | wilco login --url https://wilco.example.com --with-token',
    );
  });
});
