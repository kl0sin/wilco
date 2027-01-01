import { addressKey, admit, hostedDomainAllowed, isOwnerEmail, untagged } from './domain-rule.js';

describe('hostedDomainAllowed', () => {
  it.each([
    [{ hd: 'example.com', email: 'jan@example.com' }, true],
    [{ hd: 'EXAMPLE.ORG' }, true],
    [{ hd: 'example.net', email: 'jan@example.com' }, false],
    [{ email: 'jan@example.com' }, false], // an address that ends with the domain is not enough
    [{ hd: 'example.com.example.net' }, false],
    [{ hd: 'team.example.com' }, false],
    [{ hd: 'notexample.com' }, false],
    [{ hd: ['example.com'] }, false],
    [{ hd: '' }, false],
    [undefined, false],
    [{ hd: 'Example.COM' }, true],
    [{ hd: 'example.com.' }, false], // a trailing dot names the same zone, but it is not the claim Google sends
    [{ hd: 'ex\u0430mple.com' }, false], // a Cyrillic a (U+0430)
    [{ hd: 'example.com\u0000' }, false],
  ])('%j → %s', (profile, expected) => {
    expect(hostedDomainAllowed(profile, ['example.com', 'example.org'])).toBe(expected);
  });
  it('refuses a character that only lower-cases to an allowed one', () => {
    expect('\u212A'.toLowerCase()).toBe('k'); // the Kelvin sign
    expect(hostedDomainAllowed({ hd: 'fleet\u212A.example.com' }, ['fleetk.example.com'])).toBe(
      false,
    );
    expect(hostedDomainAllowed({ hd: 'FLEETK.example.com' }, ['fleetk.example.com'])).toBe(true);
  });
});

describe('isOwnerEmail', () => {
  it.each([
    ['anna@example.com', 'anna@example.com', true],
    ['Anna@Example.COM', 'anna@example.com', true],
    ['anna@example.org', 'anna@example.com', false],
    ['anna@example.com ', 'anna@example.com', true], // trimmed, as an invitation's address
    ['Anna.K@gmail.com', 'annak@googlemail.com', true],
    ['ann\u0430@example.com', 'anna@example.com', false], // a Cyrillic a (U+0430)
    ['\u212Aim@example.com', 'kim@example.com', false], // the Kelvin sign lower-cases to k
    ['', 'anna@example.com', false],
  ])('%j as %j → %s', (email, owner, expected) => {
    expect(isOwnerEmail(email, owner)).toBe(expected);
  });
});

describe('addressKey', () => {
  it.each([
    [' Anna@Example.COM ', 'anna@example.com'],
    ['Jan.Kowalski@GMail.com', 'jankowalski@gmail.com'],
    ['j.k@googlemail.com', 'jk@gmail.com'],
    ['jan+x@gmail.com', 'jan+x@gmail.com'], // no +tag rule
    ['a.b@example.com', 'a.b@example.com'], // dots kept outside Gmail
    ['anna@exampl\u212A.com', null], // the Kelvin sign lower-cases to k
    ['ann\u0430@example.com', null], // a Cyrillic a (U+0430)
    ['anna', null],
    ['', null],
  ])('%j → %j', (email, expected) => {
    expect(addressKey(email)).toBe(expected);
  });
});

describe('untagged', () => {
  it.each([
    ['tom+1@example.com', 'tom@example.com'],
    ['tom+a+b@example.com', 'tom@example.com'],
    ['tom@example.com', 'tom@example.com'],
    ['+tom@example.com', '+tom@example.com'], // nothing before the tag: the whole name
    ['tom-1@example.com', 'tom-1@example.com'],
  ])('%j → %j', (key, expected) => {
    expect(untagged(key)).toBe(expected);
  });
});

describe('admit', () => {
  const config = { allowedEmailDomains: ['example.com'], ownerEmail: 'anna@example.com' };
  const noDomains = { allowedEmailDomains: [], ownerEmail: 'anna.k@gmail.com' };
  const nobody = {
    hd: undefined,
    emailVerified: true,
    email: 'maja@gmail.com',
    bound: false,
    disabled: false,
    openInvitation: false,
    acceptedInvitation: false,
  };
  it.each([
    [
      'a domain person',
      { ...nobody, hd: 'example.com', email: 'jan@example.com' },
      config,
      'domain',
    ],
    ['a new person with no domain or invitation', nobody, config, 'not_invited'],
    ['a new invited person', { ...nobody, openInvitation: true }, config, 'invited'],
    [
      'an invited person Google has not verified',
      { ...nobody, openInvitation: true, emailVerified: false },
      config,
      'not_invited',
    ],
    [
      'a bound person with an open invitation only',
      { ...nobody, bound: true, openInvitation: true },
      config,
      'not_invited',
    ],
    [
      'a person who joined by invitation',
      { ...nobody, bound: true, acceptedInvitation: true },
      noDomains,
      'joined',
    ],
    [
      'a disabled person who joined by invitation',
      { ...nobody, bound: true, acceptedInvitation: true, disabled: true },
      noDomains,
      'user_disabled',
    ],
    [
      'a disabled domain person',
      { ...nobody, hd: 'example.com', disabled: true },
      config,
      'user_disabled',
    ],
    [
      'the named owner on Gmail with no domains',
      { ...nobody, email: 'AnnaK@gmail.com' },
      noDomains,
      'owner',
    ],
    [
      'the named owner unverified',
      { ...nobody, email: 'annak@gmail.com', emailVerified: false },
      noDomains,
      'not_invited',
    ],
    [
      'the named owner with domains set and no hd',
      { ...nobody, email: 'anna.k@gmail.com' },
      { ...noDomains, allowedEmailDomains: ['example.com'] },
      'not_invited',
    ],
    ['a domain removed', { ...nobody, hd: 'example.org', bound: true }, config, 'not_invited'],
  ] as const)('%s', (_name, input, rules, expected) => {
    expect(admit(input, rules)).toBe(expected);
  });
});
