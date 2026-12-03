import { clientDisplayName } from './clients';

describe('clientDisplayName', () => {
  it('names the clients it knows and shows any other name as sent, also one an object has', () => {
    expect(clientDisplayName('claude-code')).toBe('Claude Code');
    expect(clientDisplayName('constructor')).toBe('constructor');
    expect(clientDisplayName('__proto__')).toBe('__proto__');
  });
});
