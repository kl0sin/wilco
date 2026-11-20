// `\`, `%` and `_` taken literally in a `like` pattern (PostgreSQL's default escape is `\`).
const literal = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

// A pattern for `ilike` that finds `text` anywhere.
export function containsPattern(text: string): string {
  return `%${literal(text)}%`;
}

// A pattern for `like` that finds what starts with `text`.
export function prefixPattern(text: string): string {
  return `${literal(text)}%`;
}
