import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseArgs } from 'node:util';
import { PROJECT_KEY } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import pg from 'pg';
import { AuditLogService } from '../audit/audit-log.service.js';
import { createDb } from '../db/create-db.js';
import type { DB } from '../db/db.types.js';
import { assertApplicationRole, RoleGuardError } from '../db/role-guard.js';
import { type ImportRun, IssueImport } from '../issues/issue-import.js';
import { matchPeople } from '../people/placeholder-users.js';
import { type Finding, renderReport, unmappedCount } from './findings.js';
import { accountsOfRun, mapIssue } from './jira-mapper.js';
import {
  credentialsFrom,
  fetchProject,
  ImportRefused,
  readRun,
  SIZE_FIELD,
  siteOf,
} from './jira-site.js';

export type ImportIo = { out: (text: string) => void; err: (text: string) => void };

const OPTIONS = {
  site: { type: 'string' },
  project: { type: 'string' },
  as: { type: 'string' },
  'size-field': { type: 'string' },
  out: { type: 'string' },
  replay: { type: 'string' },
} as const;

// `20261121T181600Z`: sorts by time, and fits a file name.
const stamp = () =>
  new Date()
    .toISOString()
    .replace(/\.\d{3}/, '')
    .replace(/[-:]/g, '');

// Decision 23: parseArgs' own messages are never passed on, because the one for a positional argument quotes it, and it may be the token.
function parse(argv: readonly string[]) {
  try {
    return parseArgs({ args: [...argv], options: OPTIONS, strict: true, allowPositionals: false })
      .values;
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION') {
      const name = /^Unknown option '([^']*)'/.exec((error as Error).message)?.[1] ?? '';
      throw new ImportRefused(
        /^--?[a-z][a-z-]{0,30}$/.test(name)
          ? `Unknown option '${name}'.`
          : 'An unknown option was given.',
      );
    }
    if (code === 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL')
      throw new ImportRefused(
        'This command takes no positional arguments; give every value with its option.',
      );
    if (code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE')
      throw new ImportRefused('An option is missing its value.');
    throw new ImportRefused('The options could not be read.');
  }
}

// Decision 26: the database refused this issue's data (a data exception or a constraint), which no other issue shares.
const refusedData = (error: unknown): error is pg.DatabaseError =>
  error instanceof pg.DatabaseError && /^2[23]/.test(error.code ?? '');

// A relative or empty path would resolve in apps/api, inside the checkout, where git and the Docker build context see it.
function absolute(flag: string, path: string | undefined): string | undefined {
  if (path !== undefined && !isAbsolute(path))
    throw new ImportRefused(`${flag} must be an absolute path.`);
  return path;
}

// Never a message of an error from outside: it may quote a connection string or Jira's text.
const described = (error: unknown) => {
  const name = error instanceof Error ? error.name : typeof error;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? `${name}, ${code}` : name;
};

// The whole command: 0 when the import finished, 1 for a refusal or a stop, with one line on `err` saying why. Never throws.
export async function runImport(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  io: ImportIo,
): Promise<number> {
  let db: Kysely<DB> | undefined;
  try {
    return await importWith(argv, env, io, (url) => (db = createDb<DB>(url)));
  } catch (error) {
    io.err(
      error instanceof ImportRefused || error instanceof RoleGuardError
        ? `${error.message}\n`
        : `The import could not start (${described(error)}). Nothing was written to wilco.\n`,
    );
    return 1;
  } finally {
    await db?.destroy().catch(() => undefined);
  }
}

async function importWith(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
  io: ImportIo,
  connect: (url: string) => Kysely<DB>,
): Promise<number> {
  // pnpm may pass the `--` of `pnpm … import:jira -- <flags>` on (decision 1).
  const args = parse(argv[0] === '--' ? argv.slice(1) : argv);
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test')
    throw new ImportRefused(
      'The trial import runs on a development instance only (NODE_ENV must be development or test).',
    );
  if (env.MIGRATION_DATABASE_URL !== undefined)
    throw new ImportRefused(
      'MIGRATION_DATABASE_URL must not be set: the import connects as the application role.',
    );
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new ImportRefused('DATABASE_URL is required in the environment.');
  const projectKey = args.project ?? '';
  if (!PROJECT_KEY.test(projectKey))
    throw new ImportRefused('--project must be a project key such as FLT.');
  const asEmail = args.as;
  if (!asEmail) throw new ImportRefused('--as is required: the email of a project Admin in wilco.');
  const sizeField = args['size-field'] ?? null;
  if (sizeField !== null && !SIZE_FIELD.test(sizeField))
    throw new ImportRefused('--size-field must be a field id such as customfield_10016.');
  if (args.site !== undefined && args.replay !== undefined)
    throw new ImportRefused('Give either --site or --replay, not both.');
  const out = absolute('--out', args.out);
  const replay = absolute('--replay', args.replay);
  // A replay maps what was fetched, with the size field it was fetched with, and reports into its own folder.
  if (replay !== undefined && sizeField !== null)
    throw new ImportRefused(
      '--size-field is given when fetching; a replay uses the one its run folder was fetched with.',
    );
  if (replay !== undefined && out !== undefined)
    throw new ImportRefused(
      '--out is given when fetching; a replay writes its report into the run folder.',
    );
  const fetching =
    replay === undefined
      ? { site: siteOf(args.site), credentials: credentialsFrom(env) }
      : undefined;

  // The role is checked before Jira is asked anything.
  const db = connect(databaseUrl);
  await assertApplicationRole(db);

  let dir: string;
  let runId: string;
  if (fetching) {
    runId = randomUUID();
    dir = join(
      out ?? join(homedir(), '.wilco-import'),
      `${projectKey}-${stamp()}-${runId.slice(0, 8)}`,
    );
    io.out(`Fetching ${projectKey} into ${dir}\n`);
    await fetchProject({ ...fetching, projectKey, sizeField, dir, runId });
  } else dir = replay ?? '';
  const stored = await readRun(dir);
  if (stored.projectKey !== projectKey)
    throw new ImportRefused(`The run folder holds ${stored.projectKey}, not ${projectKey}.`);
  runId = stored.runId;

  const source = `jira:${new URL(stored.site).hostname}`;
  const writer = new IssueImport(db, new AuditLogService(db));
  const run = await writer.begin({
    projectKey,
    asEmail,
    runId,
    source,
    replay: fetching === undefined,
  });
  return await importRun({ writer, run, stored, dir, db, io });
}

// After `begin`: the project is locked until `finish('success')`. Answers the exit code; every failure is answered here.
async function importRun(input: {
  writer: IssueImport;
  run: ImportRun;
  stored: Awaited<ReturnType<typeof readRun>>;
  dir: string;
  db: Kysely<DB>;
  io: ImportIo;
}): Promise<number> {
  const { writer, run, stored, dir, db, io } = input;
  const findings: Finding[] = [];
  const totals = { issues: 0, events: 0, placeholders: 0, unmapped: 0 };
  const skip = (value: string) => findings.push({ kind: 'skipped_issue', value });
  try {
    // Every account of the run, named and matched once (decision 16).
    const accounts = accountsOfRun(
      stored.issues.map((issue) => ({
        issue,
        histories: stored.changelogs.get(issue.id) ?? [],
      })),
    );
    const match = await matchPeople(db, run.source, accounts);
    findings.push(...match.findings);
    totals.placeholders = match.created;
    const project = await writer.shape(run);

    // In key order, so ranks follow the keys (decision 8).
    const numberOf = (key: string) => Number(key.slice(key.lastIndexOf('-') + 1));
    const issues = [...stored.issues].sort(
      (a, b) => numberOf(a.key) - numberOf(b.key) || (a.key < b.key ? -1 : 1),
    );
    for (const issue of issues) {
      let mapped: ReturnType<typeof mapIssue>;
      try {
        mapped = mapIssue(issue, stored.changelogs.get(issue.id) ?? [], {
          source: run.source,
          project,
          people: match.people,
          sizeField: stored.sizeField,
        });
      } catch (error) {
        // A mapper bug on one issue must not lock the project for good: the issue is skipped and named.
        skip(`${issue.key} (could not be mapped: ${described(error)})`);
        continue;
      }
      if ('skipped' in mapped) {
        findings.push(...mapped.skipped);
        continue;
      }
      findings.push(...mapped.findings);
      try {
        const written = await writer.write(run, mapped.issue, mapped.events);
        if ('elsewhere' in written) {
          skip(`${issue.key} (imported into another project)`);
          continue;
        }
        if (written.issue) totals.issues++;
        totals.events += written.events;
        if (written.existed && written.events > 0)
          findings.push({ kind: 'issue_changed_since_first_import' });
      } catch (error) {
        if (!refusedData(error)) throw error;
        skip(`${issue.key} (database refused: ${error.code})`);
      }
    }
    totals.unmapped = unmappedCount(findings);
    // Inside the try: the entry and the unlock are one transaction, so when it fails the project is still locked and a `failed` entry is the truth.
    await writer.finish(run, 'success', totals);
  } catch (error) {
    totals.unmapped = unmappedCount(findings);
    try {
      await writer.finish(run, 'failed', totals);
    } catch {
      // The stop below is what the operator needs; the entry could not be written either.
    }
    io.err(
      error instanceof ImportRefused
        ? `${error.message}\n`
        : `The import stopped: ${described(error)}. The project stays locked; run again with --replay ${dir} to finish.\n`,
    );
    return 1;
  }

  // The import is done and recorded: a failure from here on is said as such, never as a run that did not start.
  try {
    const report = renderReport({
      runId: run.runId,
      projectKey: run.project.key,
      replay: run.replay,
      counts: {
        ...totals,
        skipped: findings.filter((finding) => finding.kind === 'skipped_issue').length,
      },
      findings,
    });
    io.out(report);
    await writeFile(join(dir, `report-${stamp()}-${randomUUID().slice(0, 8)}.md`), report, {
      mode: 0o600,
      flag: 'wx',
    });
  } catch (error) {
    io.err(
      `The import finished and is recorded, but its report could not be printed or saved (${described(error)}).\n`,
    );
  }
  return 0;
}
