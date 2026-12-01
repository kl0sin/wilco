import { signatureOf, signedByGitHub } from './signature.js';

// GitHub's documented example ("Validating webhook deliveries"), checked once with openssl.
const SECRET = "It's a Secret to Everybody";
const BODY = Buffer.from('Hello, World!');
const EXPECTED = 'sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17';

describe('the webhook signature', () => {
  it("signs GitHub's documented example as GitHub does", () => {
    expect(signatureOf(SECRET, BODY)).toBe(EXPECTED);
    expect(signedByGitHub(SECRET, BODY, EXPECTED)).toBe(true);
  });

  it('refuses a missing, empty, short, other-algorithm or changed signature', () => {
    for (const header of [
      undefined,
      '',
      'sha256=',
      EXPECTED.slice(0, -1),
      `${EXPECTED}0`,
      EXPECTED.replace('sha256=', 'sha1='),
      EXPECTED.replace(/.$/, '0'),
      EXPECTED.toUpperCase(),
      [EXPECTED, EXPECTED],
    ])
      expect(signedByGitHub(SECRET, BODY, header), String(header)).toBe(false);
  });

  it('refuses the right signature of another body or under another secret', () => {
    expect(signedByGitHub(SECRET, Buffer.from('Hello, World?'), EXPECTED)).toBe(false);
    expect(signedByGitHub(`${SECRET}.`, BODY, EXPECTED)).toBe(false);
  });
});
