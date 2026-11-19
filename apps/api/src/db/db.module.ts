import { Inject, Module, type OnModuleDestroy } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { CONFIG, type Config } from '../config/config.js';
import { createDb } from './create-db.js';
import type { DB } from './db.types.js';

export const KYSELY: unique symbol = Symbol('KYSELY');

@Module({
  providers: [
    {
      provide: KYSELY,
      inject: [CONFIG],
      useFactory: (config: Config): Kysely<DB> => createDb<DB>(config.databaseUrl),
    },
  ],
  exports: [KYSELY],
})
export class DbModule implements OnModuleDestroy {
  constructor(@Inject(KYSELY) private readonly db: Kysely<DB>) {}

  onModuleDestroy(): Promise<void> {
    return this.db.destroy();
  }
}
