import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  changeSprintSchema,
  createSprintSchema,
  placeIssuesSchema,
  placedIssuesSchema,
  sprintListSchema,
} from './sprints.js';
import { issueListQuery, moveIssuesToSprintInput, searchIssuesInput } from './mcp.js';
import { issueSchema } from './issues.js';

const keys = (n: number) => Array.from({ length: n }, (_, i) => `FLT-${i + 1}`);

describe('placeIssuesSchema', () => {
  it('takes keys with one place, and a list end with its list', () => {
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], after: 'FLT-2' }).success).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: 15, at: 'top' }).success).toBe(
      true,
    );
    expect(
      z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: null, at: 'bottom' }).success,
    ).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['FLT-1'], sprint: 15 }).success).toBe(true);
  });
  it.each([
    ['no key', { keys: [] }],
    ['51 keys', { keys: keys(51) }],
    ['a key twice', { keys: ['FLT-1', 'FLT-1'] }],
    ['a malformed key', { keys: ['flt-1'] }],
    ['two places at once', { keys: ['FLT-1'], before: 'FLT-2', after: 'FLT-3' }],
    ['a list end without its list', { keys: ['FLT-1'], at: 'top' }],
    ['sprint 0', { keys: ['FLT-1'], sprint: 0 }],
    ['a sprint past nine digits', { keys: ['FLT-1'], sprint: 3_000_000_000 }],
    ['an unknown key', { keys: ['FLT-1'], position: 'top' }],
  ])('refuses %s', (_name, body) => {
    expect(z.safeParse(placeIssuesSchema, body).success).toBe(false);
  });
  it('names the field of a second place, so the 422 says where', () => {
    const result = z.safeParse(placeIssuesSchema, {
      keys: ['FLT-1'],
      before: 'FLT-2',
      at: 'top',
      sprint: 1,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['before']);
  });
});

describe('a parent in the order', () => {
  it('takes an epic, none, or leaves the parent alone', () => {
    expect(z.parse(placeIssuesSchema, { keys: ['DSP-273'], parent: 'DSP-193' })).toEqual({
      keys: ['DSP-273'],
      parent: 'DSP-193',
    });
    expect(z.parse(placeIssuesSchema, { keys: ['DSP-273'], parent: null })).toEqual({
      keys: ['DSP-273'],
      parent: null,
    });
    expect(z.parse(placeIssuesSchema, { keys: ['DSP-273'] })).toEqual({ keys: ['DSP-273'] });
    expect(
      z.safeParse(placeIssuesSchema, { keys: ['DSP-273'], parent: 'DSP-193', before: 'DSP-256' })
        .success,
    ).toBe(true);
    expect(z.safeParse(placeIssuesSchema, { keys: ['DSP-273'], parent: 'dsp-193' }).success).toBe(
      false,
    );
  });
  it('answers where each issue is now, its epic included', () => {
    const epic = { key: 'DSP-193', title: 'Billing export', color: 'plum' };
    const placed = { issues: [{ key: 'DSP-273', sprint: null, parent: epic }] };
    expect(z.parse(placedIssuesSchema, placed)).toEqual(placed);
    expect(
      z.safeParse(placedIssuesSchema, { issues: [{ key: 'DSP-273', sprint: null }] }).success,
    ).toBe(false);
  });
});

describe('sprint bodies', () => {
  it('takes a first sprint, a chained one and a change', () => {
    expect(
      z.safeParse(createSprintSchema, {
        startDate: '2026-11-30',
        weeks: 2,
        goal: 'Desk replies by email',
      }).success,
    ).toBe(true);
    expect(z.safeParse(createSprintSchema, {}).success).toBe(true);
    expect(z.safeParse(changeSprintSchema, { version: 3, endDate: '2026-12-10' }).success).toBe(
      true,
    );
  });
  it.each([
    ['five weeks', createSprintSchema, { weeks: 5 }],
    ['a date with a time', createSprintSchema, { startDate: '2026-11-30T00:00:00Z' }],
    ['30 February', createSprintSchema, { startDate: '2026-02-30' }],
    ['a 61-character name', createSprintSchema, { name: 'S'.repeat(61) }],
    ['a 201-character goal', createSprintSchema, { goal: 'g'.repeat(201) }],
    ['a NUL in the name', createSprintSchema, { name: 'Sprint\u0000' }],
    ['a change without version', changeSprintSchema, { name: 'Sprint 15' }],
  ])('refuses %s', (_name, schema, body) => {
    expect(z.safeParse(schema as z.ZodMiniType, body).success).toBe(false);
  });
  it('reads a list with its tally and the last ended sprint', () => {
    const list = {
      today: '2026-11-21',
      sprints: [
        {
          number: 14,
          name: 'Sprint 14',
          goal: '',
          startDate: '2026-11-16',
          endDate: '2026-11-26',
          state: 'active',
          version: 1,
          tally: { XS: 0, S: 4, M: 3, L: 2, XL: 0, none: 2 },
        },
      ],
      lastEnded: { number: 13, name: 'Sprint 13', endDate: '2026-11-15' },
    };
    expect(z.parse(sprintListSchema, list)).toEqual(list);
  });
});

describe('the sprint in the other contracts', () => {
  it('reads an issue with and without its sprint (decision 24)', () => {
    const sprintOnly = z.pick(issueSchema, { sprint: true });
    expect(z.safeParse(sprintOnly, { sprint: { number: 15, name: 'Sprint 15' } }).success).toBe(
      true,
    );
    expect(z.safeParse(sprintOnly, { sprint: null }).success).toBe(true);
    expect(z.safeParse(sprintOnly, {}).success).toBe(true);
  });
  it('takes the backlog or a sprint number in the list query', () => {
    expect(z.parse(issueListQuery, { sprint: 'backlog' }).sprint).toBe('backlog');
    expect(z.parse(issueListQuery, { sprint: '14' }).sprint).toBe(14);
    expect(z.safeParse(issueListQuery, { sprint: 'Sprint 14' }).success).toBe(false);
    expect(z.safeParse(issueListQuery, { sprint: '0' }).success).toBe(false);
    expect(z.safeParse(issueListQuery, { sprint: '3000000000' }).success).toBe(false);
    // Only the digits the path takes (M3 decision 4), so a number reads the same sprint in both.
    for (const sprint of ['0x0e', '1e3', '14.0', '01', ' 14', '+14', ''])
      expect([sprint, z.safeParse(issueListQuery, { sprint }).success]).toEqual([sprint, false]);
  });
  it('takes a sprint word in search_issues and move_issues_to_sprint', () => {
    expect(z.parse(searchIssuesInput, { project: 'flt', sprint: ' Current ' }).sprint).toBe(
      'Current',
    );
    expect(
      z.safeParse(moveIssuesToSprintInput, { keys: ['flt-1'], sprint: 'next', position: 'top' })
        .success,
    ).toBe(true);
    expect(
      z.safeParse(moveIssuesToSprintInput, {
        keys: ['FLT-1'],
        sprint: 'next',
        position: 'top',
        after: 'FLT-2',
      }).success,
    ).toBe(false);
    expect(z.safeParse(moveIssuesToSprintInput, { keys: keys(51), sprint: 'next' }).success).toBe(
      false,
    );
  });
  it('refuses a key twice in any case (decision 41)', () => {
    expect(
      z.safeParse(moveIssuesToSprintInput, { keys: ['flt-1', 'FLT-1'], sprint: 'next' }).success,
    ).toBe(false);
    expect(
      z.safeParse(moveIssuesToSprintInput, { keys: ['FLT-1', 'FLT-2'], sprint: 'next' }).success,
    ).toBe(true);
  });
});
