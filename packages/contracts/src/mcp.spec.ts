import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { FILTER_VALUE, issueListQuery, issueSearchQuery } from './mcp.js';

describe('issueListQuery', () => {
  it('takes one value as a string and several as an array, trimmed, with limit 50 by default', () => {
    expect(z.parse(issueListQuery, { status: 'In progress' })).toEqual({
      status: ['In progress'],
      limit: 50,
    });
    expect(
      z.parse(issueListQuery, {
        status: ['In progress', ' Code review '],
        assignee: ['me', 'none'],
        limit: '20',
      }),
    ).toEqual({
      status: ['In progress', 'Code review'],
      assignee: ['me', 'none'],
      limit: 20,
    });
  });
  it.each([
    ['an empty list', { status: [] }],
    ['21 values', { status: Array(21).fill('a') }],
    ['a bracketed key', { 'status[]': 'a' }],
    ['an unknown priority', { priority: 'urgent' }],
    ['a limit of 0', { limit: '0' }],
    ['a limit that is not a number', { limit: 'abc' }],
    ['text twice', { text: ['a', 'b'] }],
    ['a NUL', { status: 'a\u0000' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(issueListQuery, query).success).toBe(false);
  });
  it('lower-cases an id and refuses "ME"', () => {
    expect(z.parse(FILTER_VALUE.assignee, '019AA0C0-0000-7000-8000-000000000001')).toBe(
      '019aa0c0-0000-7000-8000-000000000001',
    );
    expect(z.safeParse(FILTER_VALUE.assignee, 'ME').success).toBe(false);
  });
});

describe('issueSearchQuery', () => {
  it('takes the text trimmed, with limit 7 by default', () => {
    expect(z.parse(issueSearchQuery, { text: ' route ' })).toEqual({ text: 'route', limit: 7 });
    expect(z.parse(issueSearchQuery, { text: 'DSP-1', limit: '20' })).toEqual({
      text: 'DSP-1',
      limit: 20,
    });
  });
  it.each([
    ['no text', {}],
    ['blank text', { text: '   ' }],
    ['101 characters', { text: 'a'.repeat(101) }],
    ['text twice', { text: ['a', 'b'] }],
    ['a NUL', { text: 'a\u0000' }],
    ['a limit of 0', { text: 'a', limit: '0' }],
    ['a limit of 21', { text: 'a', limit: '21' }],
    ['a cursor', { text: 'a', cursor: 'x' }],
    ['a project', { text: 'a', project: 'DSP' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(issueSearchQuery, query).success).toBe(false);
  });
});
