import { clientDisplayName, connectionName } from './clients';

describe('clientDisplayName', () => {
  it('names the clients it knows and shows any other name as sent, also one an object has', () => {
    expect(clientDisplayName('claude-code')).toBe('Claude Code');
    expect(clientDisplayName('constructor')).toBe('constructor');
    expect(clientDisplayName('__proto__')).toBe('__proto__');
  });

  it("names Claude Desktop's sessions through its add-on, and leaves claude.ai's own name", () => {
    expect(clientDisplayName('local-agent-mode-wilco')).toBe('Claude Desktop');
    expect(clientDisplayName('local-agent-mode-wilco (via mcp-remote 0.16.7)')).toBe(
      'Claude Desktop',
    );
    expect(clientDisplayName('claude-ai (via mcp-remote 0.16.7)')).toBe('Claude Desktop');
    expect(clientDisplayName('claude-code (via mcp-remote 0.17.4)')).toBe('Claude Code');
    expect(clientDisplayName('claude-ai')).toBe('claude-ai');
    expect(clientDisplayName('zed (via mcp-remote 0.16.7)')).toBe('zed (via mcp-remote 0.16.7)');
  });
});

describe('connectionName', () => {
  it('names a sign-in by its client without "(wilco)", and a token by its own name', () => {
    const at = (kind: 'sign-in' | 'token', clientName: string | null) =>
      connectionName({ kind, clientName, name: 'Codex on 28 Nov' });
    expect(at('sign-in', 'Claude Code (wilco)')).toBe('Claude Code');
    expect(at('sign-in', 'Claude Desktop')).toBe('Claude Desktop');
    expect(at('sign-in', null)).toBe('Codex on 28 Nov');
    expect(at('token', null)).toBe('Codex on 28 Nov');
  });
});
