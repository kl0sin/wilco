import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { macKeychain, secretTool, systemKeychain } from './keychain.js';

// A stand-in for security or secret-tool: keeps "account secret" lines in a store file and logs each call's arguments and stdin, so a test sees whether the secret ever was an argument. `refuse` makes it fail as a locked keychain does: security -i still exits 0.
function fake(kind: 'security' | 'secret-tool', refuse = false) {
  const dir = mkdtempSync(join(tmpdir(), 'wilco-keychain-'));
  const store = join(dir, 'store');
  const log = join(dir, 'log');
  writeFileSync(store, '');
  const bin = join(dir, kind);
  const keep = `grep -v "^$acct " "${store}" > "${store}.n"; echo "$acct $secret" >> "${store}.n"; mv "${store}.n" "${store}"`;
  const find = `hit=$(grep "^$acct " "${store}" | cut -d' ' -f2-)`;
  const script =
    kind === 'security'
      ? `#!/bin/bash
echo "ARGV $*" >> "${log}"
case "$1" in
  -i) line=$(cat); echo "STDIN $line" >> "${log}"
      acct=$(sed -E 's/.* -a "([^"]*)".*/\\1/' <<<"$line"); secret=$(sed -E 's/.* -w "([^"]*)".*/\\1/' <<<"$line")
      ${refuse ? 'echo "security: SecKeychainItemCreateFromContent: User interaction is not allowed." >&2; exit 0' : keep};;
  find-generic-password) acct=$3; ${find}; [ -z "$hit" ] && { echo "security: The specified item could not be found in the keychain." >&2; exit 44; }; echo "$hit";;
  delete-generic-password) acct=$3; ${find}; [ -z "$hit" ] && exit 44; grep -v "^$acct " "${store}" > "${store}.n"; mv "${store}.n" "${store}";;
esac
`
      : `#!/bin/bash
echo "ARGV $*" >> "${log}"
acct=\${@: -1}
case "$1" in
  store) secret=$(cat); echo "STDIN $secret" >> "${log}"; ${refuse ? 'echo "secret-tool: Cannot autolaunch D-Bus without X11 $DISPLAY" >&2; exit 1' : keep};;
  lookup) ${find}; [ -z "$hit" ] && exit 1; printf %s "$hit";;
  clear) grep -v "^$acct " "${store}" > "${store}.n"; mv "${store}.n" "${store}";;
esac
`;
  writeFileSync(bin, script);
  chmodSync(bin, 0o755);
  return {
    bin,
    dir,
    arguments: () =>
      readFileSync(log, 'utf8')
        .split('\n')
        .filter((l) => l.startsWith('ARGV')),
  };
}

const URL_A = 'https://wilco.example.com';
const SECRET = 'wilco_0123456789abcdef';

describe.each([
  ['macOS', 'security', macKeychain],
  ['Linux', 'secret-tool', secretTool],
] as const)('the %s keychain', (_, kind, make) => {
  it('keeps, reads, replaces and removes a token per address', async () => {
    const { bin } = fake(kind);
    const keychain = make(bin);
    expect(await keychain.get(URL_A)).toBeNull();
    await keychain.set(URL_A, SECRET);
    await keychain.set('http://localhost:3320', 'other');
    expect(await keychain.get(URL_A)).toBe(SECRET);
    await keychain.set(URL_A, `${SECRET}2`);
    expect(await keychain.get(URL_A)).toBe(`${SECRET}2`);
    await keychain.remove(URL_A);
    expect(await keychain.get(URL_A)).toBeNull();
    expect(await keychain.get('http://localhost:3320')).toBe('other');
    await keychain.remove(URL_A);
  });

  it('never passes the secret as an argument', async () => {
    const stand = fake(kind);
    await make(stand.bin).set(URL_A, SECRET);
    expect(stand.arguments().length).toBeGreaterThan(0);
    for (const line of stand.arguments()) expect(line).not.toContain(SECRET);
  });

  it('fails when the keychain did not keep it, so the file can be used instead', async () => {
    const { bin } = fake(kind, true);
    await expect(make(bin).set(URL_A, SECRET)).rejects.toThrow(
      kind === 'security' ? 'User interaction is not allowed.' : 'Cannot autolaunch D-Bus',
    );
  });
});

describe('the macOS keychain', () => {
  it('refuses a secret its command line cannot quote, before running anything', async () => {
    const stand = fake('security');
    await expect(macKeychain(stand.bin).set(URL_A, 'a"b')).rejects.toThrow(
      'it holds a character the keychain cannot take',
    );
    await expect(macKeychain(stand.bin).set(URL_A, 'a\\b')).rejects.toThrow();
  });
});

describe('systemKeychain', () => {
  it('is security on macOS, secret-tool on Linux when installed, and none on Windows', () => {
    expect(systemKeychain('darwin')?.name).toBe('the macOS keychain');
    expect(systemKeychain('linux', '/nowhere')).toBeNull();
    expect(systemKeychain('linux', fake('secret-tool').dir)?.name).toBe('the system keyring');
    expect(systemKeychain('win32')).toBeNull();
  });
});
