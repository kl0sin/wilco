import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIASES, COMMANDS, DEFAULTS, GLOBAL } from './commands.js';
import { completion } from './completion.js';

const table = {
  commands: COMMANDS,
  aliases: ALIASES,
  global: Object.keys(GLOBAL),
  defaults: DEFAULTS,
};
const script = (shell: string) => completion(shell, table) ?? '';

// What bash completes for a command line, the word under the cursor last, through the script itself.
function complete(line: string[]): string[] {
  const file = join(mkdtempSync(join(tmpdir(), 'wilco-completion-')), 'wilco.bash');
  writeFileSync(file, script('bash'));
  const words = ['wilco', ...line].map((word) => `'${word}'`).join(' ');
  const out = execFileSync('bash', [
    '-c',
    `source '${file}'; COMP_WORDS=(${words}); COMP_CWORD=${line.length}; _wilco; printf '%s\\n' "\${COMPREPLY[@]}"`,
  ]).toString();
  return out.split('\n').filter(Boolean);
}

describe('completion', () => {
  it('completes the commands, their second words and their options in bash', () => {
    expect(complete(['is'])).toEqual(['issue', 'issues']);
    expect(complete(['issue', 'li'])).toEqual(['link', 'list']);
    expect(complete(['release', ''])).toEqual(
      expect.arrayContaining(['list', 'view', 'ship', 'suggestions', 'answer']),
    );
    expect(complete(['issue', 'list', '--as'])).toEqual(['--assignee']);
    expect(complete(['issues', '--pro'])).toEqual(['--project']);
    expect(complete(['login', '--with'])).toEqual(['--with-token']);
    expect(complete(['board', '--j'])).toEqual(['--json']);
    expect(complete(['completion', 'f'])).toEqual(['fish']);
    // The short forms after a key, and --help everywhere.
    expect(complete(['issue', 'DSP-7', '--c'])).toEqual(['--comments']);
    expect(complete(['comment', 'DSP-7', '--b'])).toEqual(['--body-file']);
    expect(complete(['issue', 'list', '--he'])).toEqual(['--help']);
  });

  it('prints scripts each shell reads without an error', () => {
    execFileSync('bash', ['-n'], { input: script('bash') });
    expect(script('zsh')).toMatch(/^#compdef wilco\n/);
    // GitHub's Linux runner, where the release workflow runs these, has no zsh.
    if (existsSync('/bin/zsh')) {
      execFileSync('/bin/zsh', ['-n'], { input: script('zsh') });
      // Loaded for real, in a zsh that has not run compinit itself.
      expect(
        execFileSync('/bin/zsh', ['-fc', 'eval "$(cat)"; print -r -- "${_comps[wilco]}"'], {
          input: script('zsh'),
          env: { PATH: process.env['PATH'], HOME: mkdtempSync(join(tmpdir(), 'wilco-zsh-')) },
          stdio: ['pipe', 'pipe', 'pipe'],
        }).toString(),
      ).toBe('_bash_complete -F _wilco\n');
    }
    if (existsSync('/opt/homebrew/bin/fish'))
      execFileSync('/opt/homebrew/bin/fish', ['--no-execute'], { input: script('fish') });
    // Real shells, and zsh runs compinit in an empty home: under 1 s on a quiet machine, 4 to 9 s beside a browser run (measured 2026-12-12), so the default 5 s is too tight.
  }, 30_000);

  it('gives fish every command, each with what it does, and the options of each', () => {
    const fish = script('fish');
    expect(fish).toContain(
      "complete -c wilco -n '__fish_use_subcommand' -a 'issue' -d 'issue commands'",
    );
    expect(fish).toMatch(/-a 'ship' -d 'Ship a release: /);
    expect(fish).toContain(
      "complete -c wilco -n '__fish_seen_subcommand_from issue; and __fish_seen_subcommand_from list' -l assignee",
    );
    expect(fish).toContain(
      "complete -c wilco -n '__fish_seen_subcommand_from login' -l with-token",
    );
    expect(fish).toMatch(
      /complete -c wilco -n '__fish_seen_subcommand_from issue; and not __fish_seen_subcommand_from [a-z ]+' -l comments/,
    );
  });

  it('knows no other shell', () => {
    expect(completion('powershell', table)).toBeNull();
  });
});
