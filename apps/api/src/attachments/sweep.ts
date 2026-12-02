import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { type Kysely, sql } from 'kysely';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { removeAll, unlinkQuiet } from './storage.js';

/** How long a delete can be undone, and its bytes kept (design, "Delete, with Undo"). */
export const UNDO_MINUTES = 10;
const EVERY = 5 * 60_000;
const TMP_AGE = 60 * 60_000;

/** One pass (attachments design, "The sweep"): held files nobody's save took for a day are marked deleted (no event: they were never added); the bytes of files deleted more than the Undo time ago are claimed (`purged_at`) and removed; an upload's temporary file older than an hour is removed. Each step is one conditional update or an unlink that tolerates a file already gone, so several API processes may run it. Writes only `attachment`. */
export async function sweep(db: Kysely<DB>, dir: string, now = Date.now()): Promise<void> {
  await db
    .updateTable('attachment')
    .set({ deleted_at: sql`now()` })
    .where('held_until', '<', sql<Date>`now()`)
    .where('deleted_at', 'is', null)
    .execute();
  // ponytail: a crash between the claim and the unlink leaves those bytes behind; a disk check can collect them if it ever matters.
  const purged = await db
    .updateTable('attachment')
    .set({ purged_at: sql`now()` })
    .where('purged_at', 'is', null)
    .where('deleted_at', '<', sql<Date>`now() - make_interval(mins => ${UNDO_MINUTES})`)
    .returning('id')
    .execute();
  for (const { id } of purged) await removeAll(join(dir, id));
  for (const name of await readdir(dir)) {
    if (!name.startsWith('tmp-')) continue;
    const path = join(dir, name);
    const age = now - ((await stat(path).catch(() => undefined))?.mtimeMs ?? now);
    if (age > TMP_AGE) await unlinkQuiet(path);
  }
}

// There is no job runner: an interval in the API, run at start too, never keeping the process alive, stopped on shutdown.
@Injectable()
export class AttachmentSweep implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('AttachmentSweep');
  private timer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(KYSELY) private readonly db: Kysely<DB>,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  onApplicationBootstrap(): void {
    // The tests run a pass themselves, when they mean to: no timer races their database.
    if (this.config.nodeEnv === 'test') return;
    const run = () =>
      void sweep(this.db, this.config.attachments.dir).catch((error: unknown) =>
        this.logger.error(error instanceof Error ? (error.stack ?? error.message) : String(error)),
      );
    run();
    this.timer = setInterval(run, EVERY).unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }
}
