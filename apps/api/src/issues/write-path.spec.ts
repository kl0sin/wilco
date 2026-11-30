import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dirname, '..');
// A Kysely write call on one of `tables` (aliases, `sql.table`, quotes and schema included), or SQL that writes it. A longer name (`issue_type`) and reads do not match. One shape for every guarded table, so the four checks stay in step.
const writesTo = (tables: string) =>
  new RegExp(
    String.raw`(?:insertInto|updateTable|deleteFrom|mergeInto|replaceInto)\(\s*(?:sql\.table\(\s*)?['"\`](?:public\.)?"?(?:${tables})"?(?:\s+as\s+\w+)?['"\`]|\b(?:insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into)\s+(?:only\s+)?(?:public\.)?"?(?:${tables})"?(?![\w.])`,
    'i',
  );
const WRITES = writesTo('issue|issue_event|issue_comment|issue_link');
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
      "trx.insertInto('issue_comment')",
      'trx.updateTable("issue_comment")',
      'update issue_comment set body = 1',
      'delete from issue_comment',
      "trx.insertInto('issue_link')",
      'update issue_link set removed_at = now()',
    ];
    const others = [
      "insertInto('issue_type')",
      'update issue_type set',
      "selectFrom('issue')",
      "selectFrom('issue as i')",
      "selectFrom('issue_comment')",
      'insert into issue_comments (id)',
      "selectFrom('issue_link as l')",
      'insert into issue_links (id)',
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
const TOKEN_WRITES = writesTo('api_token');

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
const SPRINT_WRITES = writesTo('sprint');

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

// The shape of WRITES above, for board_visit (Global Constraints of part B: only the board service stamps visits).
const VISIT_WRITES = writesTo('board_visit');

describe('the visit write path', () => {
  it('recognises a write to board_visit and not a read', () => {
    expect(
      [
        "trx.insertInto('board_visit')",
        'db.updateTable("board_visit")',
        'insert into board_visit (user_id) values',
        'update board_visit set seen_at = now()',
        'delete from board_visit',
      ].filter((t) => !VISIT_WRITES.test(t)),
    ).toEqual([]);
    expect(
      [
        "selectFrom('board_visit')",
        'select seen_at from board_visit',
        'update board_visits set',
      ].filter((t) => VISIT_WRITES.test(t)),
    ).toEqual([]);
  });
  it('writes board_visit only from board.service.ts', () => {
    const writing = files.filter(
      (file) =>
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts' &&
        VISIT_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing.sort()).toEqual(['issues/board.service.ts']);
  });
});

// The shape of WRITES above, for board_view (Ideas design, "Data"): a person's view of a board and the board's default are written by src/ideas alone, the template's default included (`writeBoardDefault`, which ProjectService.create calls).
const VIEW_WRITES = writesTo('board_view');

describe('the board view write path', () => {
  it('recognises a write to board_view and not a read', () => {
    expect(
      [
        "trx.insertInto('board_view')",
        'db.updateTable("board_view")',
        "deleteFrom('board_view')",
        'insert into board_view (project_id) values',
        'delete from board_view where user_id = 1',
      ].filter((t) => !VIEW_WRITES.test(t)),
    ).toEqual([]);
    expect(
      [
        "selectFrom('board_view')",
        'select columns from board_view',
        'update board_views set',
      ].filter((t) => VIEW_WRITES.test(t)),
    ).toEqual([]);
  });
  it('writes board_view only under src/ideas', () => {
    const writing = files.filter(
      (file) =>
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts' &&
        VIEW_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing.length).toBeGreaterThan(0); // the scan sees the real write
    expect(writing.filter((file) => !file.startsWith('ideas/'))).toEqual([]);
  });
});

// The same for project_view (views design): every write of a saved view, the renames' rewrite included, is in src/views/views.service.ts.
const SAVED_VIEW_WRITES = writesTo('project_view');

describe('the saved view write path', () => {
  it('writes project_view only in the views service', () => {
    const writing = files.filter(
      (file) =>
        !file.startsWith('db/migrations/') &&
        file !== 'db/db.types.ts' &&
        SAVED_VIEW_WRITES.test(withoutComments(readFileSync(join(SRC, file), 'utf8'))),
    );
    expect(writing).toEqual(['views/views.service.ts']);
  });
});
