import type { Migration } from 'kysely/migration';
import { baseline } from './0001_baseline.js';

// A new migration is a new file plus one line here. Names sort in the order they run.
export function migrations(appRole: string): Record<string, Migration> {
  return {
    '0001_baseline': baseline(appRole),
  };
}
