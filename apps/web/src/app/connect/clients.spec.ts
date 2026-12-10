import { clientDisplayName, connectionName, freshConnection, knownAssistant } from './clients';
import { assistantIcon } from './connect-tiles';
import { NOW_ISO, token } from './testing';

describe('clientDisplayName', () => {
  it('names the clients it knows and shows any other name as sent, also one an object has', () => {
    expect(clientDisplayName('claude-code')).toBe('Claude Code');
    expect(clientDisplayName('wilco-cli')).toBe('wilco CLI');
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
    expect(at('sign-in', 'wilco CLI')).toBe('wilco CLI');
    expect(at('sign-in', null)).toBe('Codex on 28 Nov');
    expect(at('token', null)).toBe('Codex on 28 Nov');
  });
});

describe('assistantIcon', () => {
  it('draws each assistant wilco knows by its kind, the wilco CLI by its prompt, any other as a plug', () => {
    expect(
      ['Claude Desktop', 'Claude', 'Claude Code', 'Codex', 'wilco CLI', 'Zed'].map(assistantIcon),
    ).toEqual(['desktop', 'desktop', 'terminal', 'code', 'prompt', 'plug']);
  });
});

describe('knownAssistant', () => {
  it('names only the assistants wilco knows, with whom to go back to', () => {
    const named = (clientName: string | null, kind: 'sign-in' | 'token' = 'sign-in') =>
      knownAssistant({ kind, clientName, name: 'Codex on 28 Nov' });
    expect(named('Claude Desktop')).toEqual({ name: 'Claude Desktop', back: 'Claude' });
    expect(named('Claude Code (wilco)')).toEqual({ name: 'Claude Code', back: 'Claude' });
    expect(named('Codex')).toEqual({ name: 'Codex', back: 'Codex' });
    // Self-chosen names: a look-alike, an object's own key, nothing at all.
    expect([named('Claude Desktop 2'), named('constructor'), named(null)]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe('freshConnection', () => {
  const now = Date.parse(NOW_ISO);
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const signIn = (id: string, minutes: number, fields = {}) =>
    token(id, {
      kind: 'sign-in',
      clientName: 'Claude Desktop',
      createdAt: ago(minutes),
      ...fields,
    });

  it('takes the newest live sign-in of the last ten minutes, whatever the order', () => {
    const older = signIn('01', 6);
    const newer = signIn('02', 1);
    expect(freshConnection([older, newer], now)?.id).toBe(newer.id);
    expect(freshConnection([newer, older], now)?.id).toBe(newer.id);
  });

  it('passes over tokens made on the page, revoked or expired ones and older ones', () => {
    expect(
      freshConnection(
        [
          token('01', { createdAt: ago(1) }),
          signIn('02', 1, { revokedAt: ago(0) }),
          signIn('03', 1, { expiresAt: ago(0) }),
          signIn('04', 11),
        ],
        now,
      ),
    ).toBeNull();
    // A revoked newest one leaves the one before it.
    expect(
      freshConnection([signIn('05', 0, { revokedAt: ago(0) }), signIn('06', 3)], now)?.id,
    ).toBe(token('06').id);
  });

  it('counts one made a moment ahead of a clock behind the server', () => {
    expect(freshConnection([signIn('01', -1)], now)?.id).toBe(token('01').id);
    // Further ahead than a little drift is not the one that just arrived.
    expect(freshConnection([signIn('02', -3)], now)).toBeNull();
  });
});
