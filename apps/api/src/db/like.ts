// A pattern for `ilike` that finds `text` anywhere, with `\`, `%` and `_` taken literally (PostgreSQL's default escape is `\`).
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
