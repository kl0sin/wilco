#!/usr/bin/env node
// wilco from the terminal: a thin client of wilco's MCP server at /mcp, signed in with a personal token (docs/superpowers/specs/2026-12-10-wilco-cli-design.md).
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { type Context, helpText, parse } from './commands.js';
import { type Login, readLogin } from './config.js';
import { CliError, USAGE } from './errors.js';
import { ANSI, PLAIN, colours } from './format.js';
import { systemKeychain } from './keychain.js';
import { failure, render } from './output.js';
import { type Wilco, connect } from './wilco.js';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

// Every token this run has seen, so no message ever prints one.
const secrets = new Set<string>();
// The folder of what was typed in the editor, until the command that sends it has succeeded.
let draft: string | undefined;

async function readStdin(): Promise<string> {
  let text = '';
  for await (const chunk of process.stdin) text += String(chunk);
  return text;
}

// A question on stderr, so stdout stays the answer. A hidden one (the token) echoes nothing.
async function ask(question: string, hidden = false): Promise<string> {
  if (!hidden) {
    const lines = createInterface({ input: process.stdin, output: process.stderr });
    try {
      return await lines.question(question);
    } finally {
      lines.close();
    }
  }
  process.stderr.write(question);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  return new Promise((resolve, reject) => {
    let typed = '';
    const done = (value: string | null) => {
      stdin.off('data', take);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write('\n');
      if (value === null) reject(new CliError('Stopped: nothing was saved.', USAGE));
      else resolve(value);
    };
    const take = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return done(typed);
        if (char === '\u0003' || char === '\u0004') return done(null);
        if (char === '\u007f' || char === '\b') typed = typed.slice(0, -1);
        else if (char >= ' ') typed += char;
      }
    };
    stdin.on('data', take);
  });
}

// $VISUAL or $EDITOR (vi without either) on an empty file; what it holds when the editor closes. The command is the shell's to read (it may carry flags, "code --wait"), the file is passed as an argument, never inside it. Ctrl-C belongs to the editor while it runs. The file stays until the command has sent it (`draft`).
async function editor(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'wilco-'));
  const file = join(dir, 'text.md');
  const command = process.env['VISUAL'] || process.env['EDITOR'] || 'vi';
  const ignore = () => undefined;
  process.on('SIGINT', ignore);
  try {
    await writeFile(file, '');
    const code = await new Promise<number | null>((resolve, reject) =>
      spawn('/bin/sh', ['-c', `${command} "$1"`, 'sh', file], { stdio: 'inherit' })
        .on('exit', resolve)
        .on('error', reject),
    );
    if (code !== 0) throw new CliError(`${command} ended with an error: nothing was sent.`);
    const text = (await readFile(file, 'utf8')).trim();
    if (text !== '') draft = file;
    return text;
  } finally {
    process.off('SIGINT', ignore);
    if (draft !== file) await rm(dir, { recursive: true, force: true });
  }
}

// The platform's opener, without a shell: cmd's start would cut an address at its first &.
function openBrowser(url: string): void {
  const [command, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true })
    .on('error', () => undefined)
    .unref();
}

async function main(argv: string[]): Promise<void> {
  const parsed = parse(argv);
  if (parsed.help) {
    process.stdout.write(`${helpText(parsed.command)}\n`);
    return;
  }
  if (parsed.version) {
    process.stdout.write(`wilco ${version}\n`);
    return;
  }
  const env = process.env;
  if (env['WILCO_TOKEN']) secrets.add(env['WILCO_TOKEN']);
  const keychain = systemKeychain();
  let saved: Login | undefined;
  let connection: Wilco | undefined;
  const login = async () => {
    saved ??= await readLogin(
      env,
      typeof parsed.values['url'] === 'string' ? parsed.values['url'] : undefined,
      new Date(),
      keychain,
    );
    secrets.add(saved.token);
    return saved;
  };
  const ctx: Context = {
    values: parsed.values,
    args: parsed.args,
    width: process.stdout.isTTY ? process.stdout.columns : Number.POSITIVE_INFINITY,
    style: colours(process.stdout, env) ? ANSI : PLAIN,
    env,
    now: new Date(),
    version,
    interactive: process.stdin.isTTY === true && process.stdout.isTTY === true,
    stdinIsTTY: process.stdin.isTTY === true,
    login,
    async wilco(given) {
      if (given) secrets.add(given.token);
      connection ??= await connect(given ?? (await login()), version);
      return connection;
    },
    readStdin,
    ask,
    editor,
    openBrowser,
    keychain,
    say: (text) =>
      process.stderr.write(`${render({ lines: [text] }, { json: false, styled: false, secrets })}`),
  };
  try {
    const result = await parsed.command.run(ctx);
    if (draft !== undefined) await rm(dirname(draft), { recursive: true, force: true });
    draft = undefined;
    process.stdout.write(
      render(result, {
        json: parsed.values['json'] === true,
        ...(parsed.fields ? { fields: parsed.fields } : {}),
        styled: ctx.style === ANSI,
        secrets,
      }),
    );
  } finally {
    await connection?.close();
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const { text, code } = failure(error, secrets);
  process.stderr.write(text);
  if (draft !== undefined) process.stderr.write(`What you wrote is kept in ${draft}.\n`);
  process.exitCode = code;
});
