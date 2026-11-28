import { describe, expect, it } from 'vitest';
import {
  COMMENT_MAX,
  activityItemSchema,
  activityQuery,
  addCommentInput,
  commentBodySchema,
  createCommentSchema,
  getCommentInput,
  listCommentsOutput,
  updateCommentSchema,
  editCommentSchema,
} from './index.js';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const COMMENT_ID = '019aa0c0-0000-7000-8000-0000000000c1';

const comment = {
  id: COMMENT_ID,
  issueKey: 'DSP-14',
  author: ANNA,
  occurredAt: '2026-11-24T10:12:00.000000Z',
  via: 'mcp',
  clientName: 'Shift helper',
  body: 'The depot floor scanner drops every *third* read.',
  version: 2,
  editedAt: '2026-11-24T10:20:00.000000Z',
  deleted: null,
  health: null,
} as const;
const change = {
  requestId: '019aa0c0-0000-7000-8000-0000000000e1',
  occurredAt: '2026-11-24T09:00:00.000000Z',
  actor: PIOTR,
  via: 'web',
  clientName: null,
  changes: [
    {
      kind: 'field_changed',
      field: 'priority',
      oldId: 'medium',
      newId: 'high',
      oldDisplay: 'Medium',
      newDisplay: 'High',
    },
  ],
} as const;

describe('commentBodySchema', () => {
  const codes = (body: string) => {
    const result = commentBodySchema.safeParse(body);
    return result.success ? [] : result.error.issues.map((issue) => issue.code);
  };

  it('refuses an empty and a blank body', () => {
    expect(codes('')).toEqual(['custom']);
    expect(codes('  \n\t')).toEqual(['custom']);
  });

  it('refuses a NUL and a lone surrogate', () => {
    expect(codes('a\u0000b')).toEqual(['invalid_format']);
    expect(codes('a\uD800')).toEqual(['invalid_format']);
  });

  it('keeps exactly 50,000 characters and refuses 50,001', () => {
    expect(COMMENT_MAX).toBe(50_000);
    expect(codes('x'.repeat(50_000))).toEqual([]);
    expect(codes('x'.repeat(50_001))).toEqual(['too_big']);
  });

  it('keeps the body as sent, blank lines and line endings included', () => {
    const body = '\n\n  Seen on DPF.\r\n\r\n';
    expect(commentBodySchema.parse(body)).toBe(body);
  });
});

describe('createCommentSchema and updateCommentSchema', () => {
  it('lowers an upper-case id', () => {
    expect(createCommentSchema.parse({ id: COMMENT_ID.toUpperCase(), body: 'x' })).toEqual({
      id: COMMENT_ID,
      body: 'x',
    });
  });

  it('refuses a UUIDv4 id and an unknown key', () => {
    expect(
      createCommentSchema.safeParse({ id: '6f1c2b1e-9c1a-4d3e-8f00-1b2c3d4e5f60', body: 'x' })
        .success,
    ).toBe(false);
    expect(createCommentSchema.safeParse({ body: 'x', author: ANNA.id }).success).toBe(false);
  });

  it('takes no id at all', () => {
    expect(createCommentSchema.parse({ body: 'x' })).toEqual({ body: 'x' });
  });

  it('needs a positive version on an edit', () => {
    expect(updateCommentSchema.safeParse({ body: 'x', version: 1 }).success).toBe(true);
    expect(updateCommentSchema.safeParse({ body: 'x', version: 0 }).success).toBe(false);
    expect(updateCommentSchema.safeParse({ body: 'x' }).success).toBe(false);
  });
});

// What PATCH /comments/:id and edit_comment take before the comment is read: the rule both bodies share; the comment's own rule (a comment's or an update's) is the service's, after the read (Ideas design, "The body").
describe('editCommentSchema', () => {
  it("takes '' and blank text, which only an update's rule allows, and 50,000 characters, as sent", () => {
    for (const body of ['', '   ', ' Tunnel test passed. ', 'x'.repeat(50_000)])
      expect(editCommentSchema.parse({ body, version: 2 })).toEqual({ body, version: 2 });
  });

  it('refuses 50,001 characters, text no row can store, a missing version and an unknown key', () => {
    for (const edit of [
      { body: 'x'.repeat(50_001), version: 2 },
      { body: 'nul \u0000 inside', version: 2 },
      { body: 'x' },
      { body: 'x', version: 2, health: 'at_risk' },
    ])
      expect(editCommentSchema.safeParse(edit).success).toBe(false);
  });
});

describe('activityItemSchema', () => {
  it('round-trips a change and a comment', () => {
    const items = [
      { type: 'change', ...change },
      { type: 'comment', ...comment },
      {
        type: 'comment',
        ...comment,
        body: '',
        deleted: { at: '2026-11-24T11:02:00.000000Z', by: PIOTR, via: 'web', clientName: null },
      },
    ];
    for (const item of items) expect(activityItemSchema.parse(item)).toEqual(item);
  });

  it('round-trips a status update as a comment item with its health, deleted ones keeping theirs', () => {
    const update = { type: 'comment', ...comment, body: '', health: 'at_risk' };
    expect(activityItemSchema.parse(update)).toEqual(update);
    const gone = {
      ...update,
      deleted: { at: '2026-11-24T11:02:00.000000Z', by: PIOTR, via: 'web', clientName: null },
    };
    expect(activityItemSchema.parse(gone)).toEqual(gone);
    expect(activityItemSchema.safeParse({ ...update, health: 'green' }).success).toBe(false);
  });

  it('refuses a comment without its type', () => {
    expect(activityItemSchema.safeParse(comment).success).toBe(false);
  });
});

describe('activityQuery', () => {
  it('takes a show, a cursor or a through', () => {
    expect(activityQuery.parse({ show: 'comments', cursor: 'abc' })).toEqual({
      show: 'comments',
      cursor: 'abc',
    });
    expect(activityQuery.parse({ through: COMMENT_ID })).toEqual({ through: COMMENT_ID });
    expect(activityQuery.parse({})).toEqual({});
  });

  it('refuses a cursor with a through', () => {
    const result = activityQuery.safeParse({ cursor: 'abc', through: COMMENT_ID });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['through']);
  });

  it('refuses an unknown show', () => {
    expect(activityQuery.safeParse({ show: 'everything' }).success).toBe(true);
    expect(activityQuery.safeParse({ show: 'notes' }).success).toBe(false);
  });
});

describe('the comment tools', () => {
  it('take a comment id as any short string, so a malformed one is not a validation error', () => {
    expect(getCommentInput.safeParse({ id: 'not-a-comment' }).success).toBe(true);
    expect(getCommentInput.safeParse({ id: 'x'.repeat(101) }).success).toBe(false);
  });
  it('lower an upper-case id, refuse a UUIDv4, and apply the body rules', () => {
    expect(
      addCommentInput.parse({ key: 'dsp-14', body: 'Seen.', id: COMMENT_ID.toUpperCase() }),
    ).toEqual({ key: 'DSP-14', body: 'Seen.', id: COMMENT_ID });
    expect(
      addCommentInput.safeParse({
        key: 'DSP-14',
        body: 'Seen.',
        id: '019aa0c0-0000-4000-8000-0000000000c1',
      }).success,
    ).toBe(false);
    expect(addCommentInput.safeParse({ key: 'DSP-14', body: ' \n' }).success).toBe(false);
  });
  it('answer a listed comment with bodyCut and drop keys the contract does not name', () => {
    expect(
      listCommentsOutput.parse({
        comments: [{ ...comment, type: 'comment', bodyCut: false }],
        nextCursor: null,
      }),
    ).toEqual({ comments: [{ ...comment, bodyCut: false }], nextCursor: null });
  });
});
