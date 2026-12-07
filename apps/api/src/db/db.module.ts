import { Inject, Module, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { CONFIG, type Config } from '../config/config.js';
import { createDb } from './create-db.js';
import type { DB } from './db.types.js';
import { assertApplicationRole } from './role-guard.js';

export const KYSELY: unique symbol = Symbol('KYSELY');

@Module({
  providers: [
    {
      provide: KYSELY,
      inject: [CONFIG],
      useFactory: (config: Config): Kysely<DB> => createDb<DB>(config.databaseUrl, config.database),
    },
  ],
  exports: [KYSELY],
})
export class DbModule implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  // Runs in app.init(), so every entry point built on createApp refuses a role that can change the schema.
  async onModuleInit(): Promise<void> {
    try {
      await assertApplicationRole(this.db);
    } catch (error) {
      // The caller gets no application to close, so the pool is closed here.
      await this.db.destroy();
      throw error;
    }
  }

  onModuleDestroy(): Promise<void> {
    return this.db.destroy();
  }
}
