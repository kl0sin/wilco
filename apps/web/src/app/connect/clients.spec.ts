import { clientDisplayName, connectionName } from './clients';

describe('clientDisplayName', () => {
  it('names the clients it knows and shows any other name as sent, also one an object has', () => {
    expect(clientDisplayName('claude-code')).toBe('Claude Code');
    expect(clientDisplayName('constructor')).toBe('constructor');
    expect(clientDisplayName('__proto__')).toBe('__proto__');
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
