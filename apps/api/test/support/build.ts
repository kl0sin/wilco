import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = fileURLToPath(new URL('../..', import.meta.url));
const SRC = join(API, 'src');

// A test that runs a built file needs `pnpm build` to have run after the last change under src.
export function assertBuildIsCurrent(path: string): void {
  const name = relative(API, path);
  const built = statSync(path, { throwIfNoEntry: false });
  if (!built) throw new Error(`${name} is missing: run \`pnpm --filter @wilco/api build\` first.`);
  const newest = Math.max(
    ...readdirSync(SRC, { recursive: true, encoding: 'utf8' }).map(
      (file) => statSync(join(SRC, file)).mtimeMs,
    ),
  );
  if (built.mtimeMs < newest)
    throw new Error(`${name} is older than src: run \`pnpm --filter @wilco/api build\` first.`);
}
