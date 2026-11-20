import { TOKEN_PATTERN, bearerToken, hashToken, newTokenSecret } from './token-secret.js';

describe('token secrets', () => {
  it('makes a wilco_ secret of 64 hex characters, with its prefix and a 32-byte hash', () => {
    const { secret, prefix, hash } = newTokenSecret();
    expect(secret).toMatch(TOKEN_PATTERN);
    expect(secret).toHaveLength(70);
    expect(prefix).toBe(secret.slice(0, 14));
    expect(prefix).toMatch(/^wilco_[0-9a-f]{8}$/);
    expect(hash).toEqual(hashToken(secret));
    expect(hash).toHaveLength(32);
    expect(newTokenSecret().secret).not.toBe(secret);
  });
  const good = `wilco_${'0a'.repeat(32)}`;
  it.each([
    [`Bearer ${good}`, good],
    [`bearer ${good}`, good],
    [`BEARER ${good}`, good],
    [undefined, null],
    ['', null],
    [good, null],
    [`Basic ${good}`, null],
    [`Bearer  ${good}`, null],
    [`Bearer ${good} `, null],
    [`Bearer ${good}0`, null],
    [`Bearer ${good.slice(0, -1)}`, null],
    [`Bearer ${good.toUpperCase().replace('WILCO_', 'wilco_')}`, null],
    [`Bearer wlc_${'0a'.repeat(32)}`, null],
    [`Bearer x${good}`, null],
  ])('reads %j as %j', (header, expected) => {
    expect(bearerToken(header)).toBe(expected);
  });
});
