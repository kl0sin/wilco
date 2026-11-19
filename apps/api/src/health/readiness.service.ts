import { Inject, Injectable } from '@nestjs/common';
import type { Readiness } from '@wilco/contracts';
import { sql, type Kysely } from 'kysely';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { migrationNames } from '../db/migrate.js';

const TIMEOUT_MS = 2000;

const down: Readiness = { status: 'not_ready', database: 'down', migrations: 'unknown' };

@Injectable()
export class ReadinessService {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  async check(): Promise<Readiness> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('readiness check timed out')), TIMEOUT_MS);
    });
    try {
      return await Promise.race([this.probe(), timeout]);
    } catch {
      return down;
    } finally {
      clearTimeout(timer);
    }
  }

  private async probe(): Promise<Readiness> {
    await sql`select 1`.execute(this.db);
    const migrations = await this.migrations();
    return { status: migrations === 'current' ? 'ready' : 'not_ready', database: 'up', migrations };
  }

  private async migrations(): Promise<'current' | 'pending'> {
    try {
      const { rows } = await sql<{
        name: string | null;
      }>`select max(name) as name from kysely_migration`.execute(this.db);
      return rows[0]?.name === migrationNames().at(-1) ? 'current' : 'pending';
    } catch (error) {
      // undefined_table: the migrate command has never run.
      if (error instanceof Error && 'code' in error && error.code === '42P01') return 'pending';
      throw error;
    }
  }
}
