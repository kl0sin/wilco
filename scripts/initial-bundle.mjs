// Keeps the contracts' MCP schemas out of the initial bundle (docs/design/design-system.md 12, C1-I3).
// Eager code imports @wilco/contracts/access and /health, not the package's index: esbuild puts every module the index re-exports into the chunk that reaches it, so one eager import of the index adds mcp.js, issues.js, projects.js and tokens.js to main (+4.75 kB).
// The marker is searchIssuesInput's year-0000 pattern in mcp.ts. It must be in some chunk and main must exist, or the check proves nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MARKER = '(?!0000)';

/** Returns null when the build is fine, otherwise the reason it is not. */
export function checkInitialBundle(dir) {
  let names;
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.js'));
  } catch {
    names = [];
  }
  const main = names.filter((name) => /^main-.*\.js$/.test(name));
  if (main.length === 0) return `no main-*.js in ${dir}: update this check`;
  const has = (name) => readFileSync(join(dir, name), 'utf8').includes(MARKER);
  if (!names.some(has)) return `the marker ${MARKER} is in no chunk: update this check`;
  if (main.some(has))
    return 'the contracts index is in the initial bundle: eager code imports @wilco/contracts/access or /health, or add a subpath export for the module it needs';
  return null;
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const problem = checkInitialBundle(process.argv[2] ?? 'apps/web/dist/web/browser');
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  console.log('the MCP schemas are not in main');
}
