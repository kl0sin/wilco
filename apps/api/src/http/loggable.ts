import pg from 'pg';

// What a log may say of an error: its stack, but for a PostgreSQL error only its code, its constraint and its frames, since the server's message and detail can quote what was sent ('invalid input syntax for type uuid: "…"', 'Key (email)=(…)').
export function loggable(error: unknown): string {
  if (error instanceof pg.DatabaseError) {
    // The stack opens with the name and the message, which may span lines; only what follows them is kept.
    const head = `${error.name}: ${error.message}\n`;
    const frames = error.stack?.startsWith(head) ? error.stack.slice(head.length) : '';
    return [`DatabaseError ${error.code ?? ''} ${error.constraint ?? ''}`.trimEnd(), frames]
      .filter(Boolean)
      .join('\n');
  }
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
