import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

export function createDb<T = unknown>(databaseUrl: string): Kysely<T> {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2000 });
  // When the server drops an idle connection the pool emits 'error'; without a listener that crashes the process. The pool discards the client itself and the next query opens a new one.
  pool.on('error', () => {});
  return new Kysely<T>({ dialect: new PostgresDialect({ pool }) });
}
