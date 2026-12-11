// Stages the CLI on npm for .github/workflows/cli-publish.yml, run in packages/cli: `npm stage publish`, and nothing else. A version that is staged already and waits for the owner's approval cannot be staged again (npm keeps one version index for staged and published versions, and an OIDC token cannot list the staged ones first), so a re-run of its tag ends green with a note instead of red. Any other failure keeps npm's output and exit code.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** npm's refusal of a second stage: the registry's answer to the stage request (npm 11.19.1 has no handling of its own for it; npm-registry-fetch names the error `E<status>` and prints `<status> <text> - POST <registry>/-/stage/package/<name>`). Only a 409 on that request, or the registry's own words that the version is staged already, count; anything else is a real failure. */
export function alreadyStaged(output) {
  if (!/\bPOST \S*\/-\/stage\/package\//.test(output)) return false;
  return /\bcode E409\b/.test(output) || /\balready\b[^\n]*\bstaged\b/i.test(output);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const run = spawnSync('npm', ['stage', 'publish'], { encoding: 'utf8' });
  if (run.error) console.error(run.error.message);
  process.stdout.write(run.stdout ?? '');
  process.stderr.write(run.stderr ?? '');
  const status = run.status ?? 1;
  if (status !== 0 && alreadyStaged(`${run.stdout}\n${run.stderr}`)) {
    const note = `${name} ${version} is already staged and waits for approval: npmjs.com → the package → Staged Packages → Approve (2FA).`;
    console.log(`::notice::${note}`);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${note}\n`);
    process.exit(0);
  }
  process.exit(status);
}
