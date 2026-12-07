import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

// The API passes its pool size and statement timeout (settings); the migrate and import commands keep pg's defaults, so a long index build is never cut off.
export function createDb<T = unknown>(
  databaseUrl: string,
  options: { poolSize?: number; statementTimeoutMs?: number } = {},
): Kysely<T> {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 2000,
    max: options.poolSize,
    statement_timeout: options.statementTimeoutMs,
  });
  // When the server drops an idle connection the pool emits 'error'; without a listener that crashes the process. The pool discards the client itself and the next query opens a new one.
  pool.on('error', () => {});
  return new Kysely<T>({ dialect: new PostgresDialect({ pool }) });
}
