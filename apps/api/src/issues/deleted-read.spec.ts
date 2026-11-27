import {
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
  type QueryResult,
} from 'kysely';
import { type CallerBinding, defineAbilityFor } from '../access/ability.js';
import type { Access } from '../access/access.js';
import type { AuditLogService } from '../audit/audit-log.service.js';
import type { DB } from '../db/db.types.js';
import { IssueService } from './issue.service.js';

const ORG = '019aa0c0-0000-7000-8000-0000000000a0';
const PROJECT = {
  id: '019aa0c0-0000-7000-8000-0000000000d1',
  key: 'DSP',
  name: 'Dispatch',
  visibility: 'organisation',
};
const caller = {
  userId: '019aa0c0-0000-7000-8000-000000000001',
  credential: { kind: 'session' as const, id: '019aa0c0-0000-7000-8000-0000000000b0' },
  via: 'web' as const,
  ip: null,
  userAgent: null,
  requestId: '019aa0c0-0000-7000-8000-0000000000c0',
  clientName: null,
};
const as = (role: 'Owner' | 'Member'): Access => {
  const bindings: CallerBinding[] = [{ scopeType: 'organisation', scopeId: ORG, role }];
  return { caller, bindings, ability: defineAbilityFor(caller, bindings) };
};

// A database that answers the project's read with Dispatch and throws on any query that reads `issue` (not `issue_type`): reaching it at all is the failure.
const TOUCHES_ISSUE = /\bissue\b/;
const queries: string[] = [];
const connection: DatabaseConnection = {
  executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
    queries.push(query.sql);
    if (TOUCHES_ISSUE.test(query.sql)) throw new Error(`An issue was read: ${query.sql}`);
    return Promise.resolve({ rows: /from "project"/.test(query.sql) ? [PROJECT as R] : [] });
  },
  // oxlint-disable-next-line require-yield
  async *streamQuery() {
    throw new Error('Not streamed here.');
  },
};
const driver: Driver = {
  init: () => Promise.resolve(),
  acquireConnection: () => Promise.resolve(connection),
  beginTransaction: () => Promise.resolve(),
  commitTransaction: () => Promise.resolve(),
  rollbackTransaction: () => Promise.resolve(),
  releaseConnection: () => Promise.resolve(),
  destroy: () => Promise.resolve(),
};
const db = new Kysely<DB>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => driver,
    createIntrospector: (kysely) => new PostgresIntrospector(kysely),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});
const service = new IssueService(db, {} as AuditLogService);

// Deleted issues design, "Why a non-Admin cannot tell a deleted issue from a missing one": the `administer` check runs on the caller's ability before the service touches `issue`, so a deleted key, a live key and a key never used run the same code.
describe('the reads of deleted issues, for a caller who does not administer the project', () => {
  beforeEach(() => {
    queries.length = 0;
  });

  it('answers the one read as a missing issue without reading `issue`', async () => {
    await expect(service.getDeleted(as('Member'), 'DSP-221')).rejects.toMatchObject({
      status: 404,
      response: { code: 'issue_not_found' },
    });
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatch(/from "project"/);
  });

  it('answers the list as a missing project without reading `issue`', async () => {
    await expect(service.deletedList(as('Member'), 'DSP', undefined, 50)).rejects.toMatchObject({
      status: 404,
      response: { code: 'project_not_found' },
    });
    expect(queries).toHaveLength(1);
  });

  it('reaches `issue` for an Owner, so the stub does catch a read', async () => {
    await expect(service.getDeleted(as('Owner'), 'DSP-221')).rejects.toThrow(/An issue was read/);
    await expect(service.deletedList(as('Owner'), 'DSP', undefined, 50)).rejects.toThrow(
      /An issue was read/,
    );
  });

  it('refuses a malformed key and a cursor that is not its own before any query', async () => {
    await expect(service.getDeleted(as('Owner'), 'dsp-01')).rejects.toMatchObject({ status: 404 });
    await expect(service.deletedList(as('Member'), 'DSP', 'nope', 50)).rejects.toMatchObject({
      status: 400,
      response: { code: 'invalid_cursor' },
    });
    expect(queries).toEqual([]);
  });
});
