import type { Migration } from 'kysely/migration';
import { baseline } from './0001_baseline.js';
import { auth } from './0002_auth.js';

// A new migration is a new file plus one entry here. Names sort in the order they run.
const factories: Record<string, (appRole: string) => Migration> = {
  '0001_baseline': baseline,
  '0002_auth': auth,
};

export const MIGRATION_NAMES: readonly string[] = Object.keys(factories).sort();

export function migrations(appRole: string): Record<string, Migration> {
  return Object.fromEntries(
    Object.entries(factories).map(([name, factory]) => [name, factory(appRole)]),
  );
}
