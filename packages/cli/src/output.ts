// What reaches the terminal: every string from wilco is text people wrote (titles, comments, names, error messages), so nothing in it may drive the terminal, and no token is ever shown.
import { CliError, REFUSED, usage } from './errors.js';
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
    fields,
    styled,
    secrets,
  }: { json: boolean; fields?: string[]; styled: boolean; secrets: ReadonlySet<string> },
): string {
  const data = fields === undefined ? result.data : pick(result.data, fields);
  const text = asJson && data !== undefined ? json(data) : result.lines.join('\n');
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

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const valueAt = (record: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((at, key) => (isRecord(at) ? at[key] : undefined), record);

// --json=key,title: those fields of the answer, as gh keeps the fields of each item. The record is the answer itself when it has every field asked for, else the first list (by its rows) or record in it that has them all (`issues` of a list, `issue` of a view, `comments` of a view with --comments, which puts them first); a list stays a list. A field it does not have is a usage error that names those it has.
export function pick(data: unknown, fields: string[]): unknown {
  const tops = fields.map((field) => field.split('.')[0] ?? '');
  const top = tops[0] ?? '';
  const values = isRecord(data) ? Object.values(data) : [];
  const lists = values.filter(Array.isArray);
  const hasAll = (record: unknown) => isRecord(record) && tops.every((key) => key in record);
  const subject = [data, ...values].find((candidate) =>
    Array.isArray(candidate)
      ? candidate.length === 0
        ? lists.length === 1 && !values.some(isRecord)
        : hasAll(candidate[0])
      : hasAll(candidate),
  );
  // Where none has them all, the one with the first field says which is missing.
  const near =
    subject ??
    [data, ...values].find((candidate) =>
      isRecord(Array.isArray(candidate) ? candidate[0] : candidate)
        ? top in ((Array.isArray(candidate) ? candidate[0] : candidate) as Json)
        : false,
    );
  const sample = Array.isArray(near) ? near[0] : near;
  const missing = fields.find((field) => isRecord(sample) && valueAt(sample, field) === undefined);
  if (subject === undefined || missing !== undefined) {
    const shown = isRecord(sample)
      ? sample
      : [...values.filter(isRecord), lists[0]?.[0], data].find(isRecord);
    throw usage(
      `--json has no field ${missing ?? top} here. Its fields: ${Object.keys(shown ?? {}).join(', ')}.`,
    );
  }
  const keep = (record: unknown): Json => {
    const out: Json = {};
    for (const field of fields) {
      const path = field.split('.');
      let at = out;
      for (const key of path.slice(0, -1)) at = (at[key] ??= {}) as Json;
      at[path.at(-1) ?? field] = valueAt(record, field) ?? null;
    }
    return out;
  };
  return Array.isArray(subject) ? subject.map(keep) : keep(subject);
}
