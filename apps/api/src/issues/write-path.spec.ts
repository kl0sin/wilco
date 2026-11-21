import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');
// A Kysely write call on either table (aliases, `sql.table`, quotes and schema included), or SQL that writes it. `issue_type` and reads do not match.
const WRITES =
  /(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"`](?:public\.)?"?(?:issue|issue_event)"?(?:\s+as\s+\w+)?['"`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?(?:issue|issue_event)"?(?![\w.])/i;
// Comments are prose, not code: they are removed before matching.
const withoutComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const writesIssues = (text: string) => WRITES.test(withoutComments(text));
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter(
  (file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'),
);
const writing = (file: string) => writesIssues(readFileSync(join(SRC, file), 'utf8'));

describe('the one write path', () => {
  it('recognises a write to the issue tables in Kysely and in SQL, and nothing else', () => {
    const writes = [
      "db.insertInto('issue')",
      'trx.updateTable("issue_event")',
      "deleteFrom('issue')",
      "trx.updateTable('issue as i')",
      "db.insertInto(sql.table('issue'))",
      'insertInto(`issue`)',
      "db.replaceInto('issue')",
      'sql`update issue set title = 1`',
      'update issue as i set title = 1',
      'insert into issue_event (kind)',
      'insert into public.issue (id)',
      'delete from "issue"',
      'truncate issue_event',
      'truncate table issue_event',
    ];
    const others = [
      "insertInto('issue_type')",
      'update issue_type set',
      "selectFrom('issue')",
      "selectFrom('issue as i')",
      'revoke delete on project, issue, issue_type',
      'for no key update of issue',
      '// we update issue rows here',
      '/* delete from issue */',
    ];
    expect([
      writes.filter((text) => !writesIssues(text)),
      others.filter((text) => writesIssues(text)),
    ]).toEqual([[], []]);
  });
  it('finds such writes only under src/issues', () => {
    // Migrations create the tables, and the generated types name them: neither writes a row.
    const outside = files.filter(
      (file) =>
        !file.startsWith('issues/') &&
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts',
    );
    expect(outside.filter(writing)).toEqual([]);
    expect(files.filter((file) => file.startsWith('issues/')).some(writing)).toBe(true); // the scan sees the real writes
  });
});

// The shape of WRITES above, for api_token.
const TOKEN_WRITES =
  /(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"`](?:public\.)?"?api_token"?(?:\s+as\s+\w+)?['"`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?api_token"?(?![\w.])/i;

describe('the token write path', () => {
  it('recognises a write to api_token in Kysely and in SQL, and nothing else', () => {
    const writes = [
      "db.updateTable('api_token')",
      "trx.insertInto('api_token as t')",
      "db.insertInto(sql.table('api_token'))",
      'sql`update api_token set revoked_at = now()`',
      'update "api_token" set',
      'delete from api_token',
      'truncate table api_token',
    ];
    const others = [
      "selectFrom('api_token')",
      'select 1 from api_token for share',
      'update api_tokens set',
      "updateTable('api_token_audit')",
    ];
    expect([
      writes.filter((text) => !TOKEN_WRITES.test(text)),
      others.filter((text) => TOKEN_WRITES.test(text)),
    ]).toEqual([[], []]);
  });
  it('finds writes to api_token only in the token service and on disable', () => {
    const writing = files.filter(
      (file) =>
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts' &&
        TOKEN_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing.sort()).toEqual(['people/membership.service.ts', 'tokens/token.service.ts']);
  });
});

// The shape of WRITES above, for sprint (Global Constraints: only the planning service and the settle write sprints).
const SPRINT_WRITES =
  /(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"`](?:public\.)?"?sprint"?(?:\s+as\s+\w+)?['"`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?sprint"?(?![\w.])/i;

describe('the sprint write path', () => {
  it('recognises a write to sprint and not to sprint_id or a read', () => {
    expect(
      [
        'db.updateTable("sprint")',
        "trx.insertInto('sprint')",
        'update sprint set ended_at = now()',
      ].filter((t) => !SPRINT_WRITES.test(t)),
    ).toEqual([]);
    expect(
      ['update issue set sprint_id = null', "selectFrom('sprint')", 'update sprints set'].filter(
        (t) => SPRINT_WRITES.test(t),
      ),
    ).toEqual([]);
  });
  it('finds writes to sprint only in the planning service and the settle', () => {
    const writing = files.filter(
      (file) =>
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts' &&
        SPRINT_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing.sort()).toEqual(['issues/planning.service.ts', 'issues/sprint-settle.ts']);
  });
});
