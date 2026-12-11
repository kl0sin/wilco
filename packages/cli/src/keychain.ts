// The system keychain for the token, as gh keeps it: macOS through /usr/bin/security, Linux through secret-tool (libsecret's Secret Service) when it is installed. No native module. Windows and any other system have none here, and the token stays in the 0600 file.
// The secret never goes into a child's arguments, where `ps` would show it: security reads its command line from stdin (`security -i`), secret-tool reads the secret from stdin.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export const SERVICE = 'wilco-cli';

export type Keychain = {
  name: string; // as a sentence says it: "the macOS keychain"
  get(account: string): Promise<string | null>;
  set(account: string, secret: string): Promise<void>;
  remove(account: string): Promise<void>;
};

// A command run without a shell, `input` on its stdin: its exit code, stdout and stderr. One that does not answer in `ms` (a keyring that waits on a D-Bus session nobody runs) is killed and fails.
function run(
  command: string,
  args: string[],
  input = '',
  ms = 15_000,
): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} did not answer`));
    }, ms);
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, out, err });
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

const firstLine = (text: string) => text.trim().split('\n')[0] ?? '';

// What a quoted word of `security -i`'s command line may hold: printable ASCII without the quote and the backslash, which its parser would read.
const QUOTABLE = /^[\x20-\x7e]+$/;
const quote = (word: string) => {
  if (!QUOTABLE.test(word) || /["\\]/.test(word))
    throw new Error('it holds a character the keychain cannot take');
  return `"${word}"`;
};

// macOS: a generic password, service "wilco-cli", account the address. security -i exits 0 even when its command failed, so what was written is read back.
export function macKeychain(bin = '/usr/bin/security'): Keychain {
  const keychain: Keychain = {
    name: 'the macOS keychain',
    async get(account) {
      const { code, out, err } = await run(bin, [
        'find-generic-password',
        '-a',
        account,
        '-s',
        SERVICE,
        '-w',
      ]);
      if (code === 44) return null; // errSecItemNotFound
      if (code !== 0) throw new Error(firstLine(err) || `security answered ${code}`);
      return out.replace(/\n$/, '');
    },
    async set(account, secret) {
      const line = `add-generic-password -U -a ${quote(account)} -s ${SERVICE} -l ${quote('wilco CLI')} -w ${quote(secret)}\n`;
      const { err } = await run(bin, ['-i'], line);
      if ((await keychain.get(account)) !== secret)
        throw new Error(firstLine(err) || 'the keychain did not keep it');
    },
    async remove(account) {
      const { code, err } = await run(bin, [
        'delete-generic-password',
        '-a',
        account,
        '-s',
        SERVICE,
      ]);
      if (code !== 0 && code !== 44) throw new Error(firstLine(err) || `security answered ${code}`);
    },
  };
  return keychain;
}

// Linux: libsecret's secret-tool, attributes service "wilco-cli" and account the address.
export function secretTool(bin = 'secret-tool'): Keychain {
  const attributes = (account: string) => ['service', SERVICE, 'account', account];
  const keychain: Keychain = {
    name: 'the system keyring',
    async get(account) {
      const { code, out, err } = await run(bin, ['lookup', ...attributes(account)]);
      if (code === 0) return out.replace(/\n$/, '');
      // Not found answers 1 with nothing said.
      if (code === 1 && err.trim() === '') return null;
      throw new Error(firstLine(err) || `secret-tool answered ${code}`);
    },
    async set(account, secret) {
      const { code, err } = await run(
        bin,
        ['store', '--label', `wilco CLI (${account})`, ...attributes(account)],
        secret,
      );
      if (code !== 0) throw new Error(firstLine(err) || `secret-tool answered ${code}`);
      if ((await keychain.get(account)) !== secret) throw new Error('the keyring did not keep it');
    },
    async remove(account) {
      const { code, err } = await run(bin, ['clear', ...attributes(account)]);
      if (code !== 0 && err.trim() !== '') throw new Error(firstLine(err));
    },
  };
  return keychain;
}

// The keychain of this system, or null where there is none: macOS always has security; Linux needs secret-tool on PATH.
export function systemKeychain(
  platform: NodeJS.Platform = process.platform,
  path = process.env['PATH'] ?? '',
): Keychain | null {
  if (platform === 'darwin') return existsSync('/usr/bin/security') ? macKeychain() : null;
  if (platform === 'linux') {
    const found = path
      .split(delimiter)
      .filter(Boolean)
      .map((dir) => join(dir, 'secret-tool'))
      .find((each) => existsSync(each));
    return found === undefined ? null : secretTool(found);
  }
  return null;
}
