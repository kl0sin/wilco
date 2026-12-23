// A bare @Name in text from the terminal, as a mention wilco stores: `[@Tom R.](mention:user/<id>)` (For you design, "Mentions"; the label is the name with `\`, `[` and `]` escaped). It becomes one when the words after the @ start with the whole name, or are the email address, of exactly one person the finder knows (the people who can read the project). Code, an email address or a link that holds an @, a lone @ and a mention already written are left as they are.

import type { Context } from './command.js';
import { CliError, usage } from './errors.js';
import type { Wilco } from './wilco.js';

export type Person = { id: string; name: string };
// What the words after an @ could not be matched to: no one (people empty) or several people of the same name.
export type Unresolved = { said: string; people: Person[] };

const MENTION = /\[@(?:[^\\[\]\n]|\\[\\[\]])+\]\(mention:user\/[0-9a-fA-F-]{36}\)/g;
const SPAN = /(`+)[\s\S]*?\1/g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const AT = /(?<=^|[\s(*_"“‘'])@(?=[\p{L}\p{N}])/gu;
const EMAIL = /^[^\s@()<>[\]]+@[^\s@()<>[\]]+\.[A-Za-z]{2,}/;
const WORD = /^[\p{L}\p{N}][\p{L}\p{N}'’-]*/u;
const LETTER = /[\p{L}\p{N}]/u;

// Where the text is code or already a mention: fenced and indented code, code spans, mentions.
function skipped(text: string): [number, number][] {
  const ranges: [number, number][] = [];
  let at = 0;
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    const opens = FENCE.exec(line)?.[1];
    const code = fence !== null || opens !== undefined || /^( {4}|\t)/.test(line);
    if (code) ranges.push([at, at + line.length]);
    if (fence !== null && opens?.startsWith(fence)) fence = null;
    else if (fence === null && opens !== undefined) fence = opens;
    at += line.length + 1;
  }
  for (const pattern of [SPAN, MENTION])
    for (const match of text.matchAll(pattern))
      ranges.push([match.index, match.index + match[0].length]);
  return ranges;
}

const form = (person: Person) =>
  `[@${person.name.replace(/[\\[\]]/g, (char) => `\\${char}`)}](mention:user/${person.id})`;

/** The text with each bare @Name that names one person as a mention, and what could not be matched. `find` answers the people a first word of a name (or an email address) could be, as find_users does, once per query. */
export async function resolveMentions(
  text: string,
  find: (query: string) => Promise<Person[]>,
): Promise<{ body: string; unresolved: Unresolved[] }> {
  const ranges = skipped(text);
  const asked = new Map<string, Promise<Person[]>>();
  const lookup = (query: string) => {
    const key = query.toLowerCase();
    if (!asked.has(key)) asked.set(key, find(key));
    return asked.get(key)!;
  };
  const edits: { from: number; to: number; with: string }[] = [];
  const unresolved: Unresolved[] = [];
  for (const { index } of text.matchAll(AT)) {
    if (ranges.some(([from, to]) => index >= from && index < to)) continue;
    const rest = text.slice(index + 1);
    const email = EMAIL.exec(rest)?.[0];
    const word = email ?? WORD.exec(rest)![0];
    // An email answers its person; a name, every name the words start with, then the longest.
    const fitting = async (query: string) =>
      email
        ? lookup(query)
        : (await lookup(query)).filter(
            ({ name }) =>
              rest.slice(0, name.length).toLowerCase() === name.toLowerCase() &&
              !LETTER.test(rest.charAt(name.length)),
          );
    let fits = await fitting(word);
    // "@Piotr’s": the name before the apostrophe, when the whole word is no one's (O'Brien is asked whole first). Never before a hyphen: "@tom-r", a GitHub login, is not a person named Tom.
    const before = word.split(/['’]/)[0]!;
    if (!email && fits.length === 0 && before !== word) fits = await fitting(before);
    const longest = Math.max(0, ...fits.map(({ name }) => name.length));
    const people = fits.filter(({ name }) => name.length === longest);
    const [one] = people;
    if (one && people.length === 1)
      edits.push({
        from: index,
        to: index + 1 + (email ? email.length : longest),
        with: form(one),
      });
    else unresolved.push({ said: `@${word}`, people });
  }
  let body = text;
  for (const edit of edits.reverse())
    body = body.slice(0, edit.from) + edit.with + body.slice(edit.to);
  return { body, unresolved };
}

const SEND_ANYWAY = 'Nothing was sent. Add --as-text to send the @ as plain text.';
// How the MCP SDK refuses arguments a tool does not take: "Input validation error: Invalid arguments for tool find_users: Invalid input".
const TOO_OLD = /^Input validation error\b/;

/** The text to send: each bare @Name as a mention of the one person who can read `project` it names. An @ that names no one, or several people, stops the command with a usage error that says so when a person is at the terminal (both ends a terminal), unless --as-text; anywhere else (a pipe, a file, a script's argument) it goes as plain text with a line on stderr for each, so a commit message with `@types/node` or `@here` never stops a script. */
export async function withMentions(
  ctx: Context,
  wilco: Wilco,
  project: string,
  text: string,
): Promise<string> {
  // ponytail: 20 people per first word of a name, find_users' most; a larger team with many alike names gets "no one" for a name past them.
  const { body, unresolved } = await resolveMentions(text, async (query) => {
    const args = { query, limit: 20 };
    // An older wilco takes no project: it refuses the argument as the SDK refuses any (no wilco error code), and is asked again without it, looking among everyone the token may read. Any other failure is said as it is.
    const found = await wilco.call('find_users', { ...args, project }).catch((error: unknown) => {
      if (error instanceof CliError && error.code === undefined && TOO_OLD.test(error.message))
        return wilco.call('find_users', args);
      throw error;
    });
    return found.structured['users'] as Person[];
  });
  if (unresolved.length === 0 || ctx.values['as-text'] === true) return body;
  const or = new Intl.ListFormat('en', { type: 'disjunction' });
  const could = (people: Person[]) => or.format(people.map(({ id, name }) => `${name} (${id})`));
  if (!ctx.interactive) {
    for (const { said, people } of unresolved)
      ctx.say(
        people.length === 0
          ? `${said} names no one who can read ${project}: sent as plain text.`
          : `${said} could be ${could(people)}: sent as plain text.`,
      );
    return body;
  }
  throw usage(
    [
      ...unresolved.map(({ said, people }) =>
        people.length === 0
          ? `No one who can read ${project} is named ${said}: write their whole name or email after @.`
          : `${said} could be ${could(people)}: write [@${people[0]!.name}](mention:user/ID) with the one you mean.`,
      ),
      SEND_ANYWAY,
    ].join('\n'),
  );
}

// --as-text, on the commands that send a comment.
export const AS_TEXT = {
  type: 'boolean' as const,
  help: 'At a terminal, send an @ that names no one, or several people, as plain text',
};
