// What reaches the terminal: every string from wilco is text people wrote (titles, comments, names, error messages), so nothing in it may drive the terminal, and no token is ever shown.
import { CliError, REFUSED } from './errors.js';
import type { Result } from './commands.js';

// The CLI's own bold, dim and their end (format.ts ANSI), or one control character: C0 but line break and tab, DEL, C1.
const SHOWN = /\u001b\[(?:1|2|22)m|[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

// The text with every control character removed: escape sequences lose their ESC (or C1 introducer) and BEL, so what is left prints as plain characters. With `styled`, the CLI's own bold and dim stay; a server string that holds the same sequences only makes words bold.
export function clean(text: string, styled: boolean): string {
  return text.replace(SHOWN, (found) => (styled && found.length > 1 ? found : ''));
}

// Every token the run has seen replaced by [token]: as sent, without any control character (as a terminal would show it) and as JSON writes it.
function scrub(text: string, secrets: ReadonlySet<string>): string {
  let said = text;
  for (const secret of secrets)
    for (const form of new Set([
      secret,
      secret.replace(/[\u0000-\u001f\u007f-\u009f]/g, ''),
      JSON.stringify(secret).slice(1, -1),
    ]))
      if (form !== '') said = said.replaceAll(form, '[token]');
  return said;
}

// JSON with every control character escaped: JSON.stringify leaves DEL and C1 (and the two separators JavaScript reads as line ends) raw.
function json(data: unknown): string {
  return JSON.stringify(data, null, 2).replace(
    /[\u007f-\u009f\u2028\u2029]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

// What a command prints on stdout: its structured answer for --json when it has one, else its lines; cleaned, without a token.
export function render(
  result: Result,
  {
    json: asJson,
    styled,
    secrets,
  }: { json: boolean; styled: boolean; secrets: ReadonlySet<string> },
): string {
  const text = asJson && result.data !== undefined ? json(result.data) : result.lines.join('\n');
  return `${scrub(clean(scrub(text, secrets), styled), secrets)}\n`;
}

// What a failed run prints on stderr, and its exit code: a CliError's own, 1 for anything else.
export function failure(
  error: unknown,
  secrets: ReadonlySet<string>,
): { text: string; code: number } {
  const message = error instanceof Error ? error.message : String(error);
  return {
    text: `${scrub(clean(scrub(message, secrets), false), secrets)}\n`,
    code: error instanceof CliError ? error.exitCode : REFUSED,
  };
}
