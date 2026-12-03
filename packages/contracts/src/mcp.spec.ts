import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  deletedIssueListQuery,
  FILTER_VALUE,
  boardQuery,
  createIssueInput,
  epicListQuery,
  getBoardOutput,
  issueListQuery,
  issueSearchQuery,
  searchIssuesInput,
  setParentInput,
  answerReleaseSuggestionInput,
  createReleaseInput,
  setReleaseInput,
  shipReleaseInput,
  updateReleaseInput,
} from './mcp.js';

const keys = (n: number) => Array.from({ length: n }, (_, i) => `DSP-${i + 1}`);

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

describe('the epic filter', () => {
  it('takes keys in any case and none, OR within the key, on the list and the board', () => {
    expect(z.parse(issueListQuery, { epic: 'dsp-180' })).toEqual({ epic: ['DSP-180'], limit: 50 });
    expect(z.parse(issueListQuery, { epic: ['none', 'DSP-193'] }).epic).toEqual([
      'none',
      'DSP-193',
    ]);
    expect(z.parse(boardQuery, { epic: 'none' })).toEqual({ epic: ['none'] });
    expect(z.parse(issueListQuery, { epic: keys(20) }).epic).toHaveLength(20);
  });
  it.each([
    ['21 values', { epic: keys(21) }],
    ['an empty list', { epic: [] }],
    ['a project key', { epic: 'DSP' }],
    ['None in capitals', { epic: 'NONE' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(issueListQuery, query).success).toBe(false);
    expect(z.safeParse(boardQuery, query).success).toBe(false);
  });
  it('has one name from the address to the service: parent is not a key of either query', () => {
    expect(z.safeParse(issueListQuery, { parent: 'DSP-180' }).success).toBe(false);
    expect(z.safeParse(boardQuery, { parent: 'DSP-180' }).success).toBe(false);
  });
  it('lets search_issues ask for issues with no epic', () => {
    expect(z.parse(searchIssuesInput, { parent: 'none' }).parent).toBe('none');
    expect(z.parse(searchIssuesInput, { parent: ' dsp-180 ' }).parent).toBe('DSP-180');
  });
});

describe('epicListQuery', () => {
  it('takes text, a cursor and a limit of up to 100, 100 by default', () => {
    expect(z.parse(epicListQuery, {})).toEqual({ limit: 100 });
    expect(z.parse(epicListQuery, { text: ' billing ', limit: '20', cursor: 'abc' })).toEqual({
      text: 'billing',
      limit: 20,
      cursor: 'abc',
    });
  });
  it.each([
    ['a limit of 0', { limit: '0' }],
    ['a limit of 101', { limit: '101' }],
    ['blank text', { text: '  ' }],
    ['an unknown key', { sprint: 'backlog' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(epicListQuery, query).success).toBe(false);
  });
  // Backlog filters design, "One change to the epics list": the rows' `epic` key, word for word.
  it('takes the epic key as the rows do: absent, one key as a string, none, up to twenty in order', () => {
    expect(z.parse(epicListQuery, { limit: '20' })).toEqual({ limit: 20 });
    expect(z.parse(epicListQuery, { epic: 'dsp-180' })).toEqual({ epic: ['DSP-180'], limit: 100 });
    expect(z.parse(epicListQuery, { epic: 'none' }).epic).toEqual(['none']);
    expect(z.parse(epicListQuery, { epic: [' DSP-193', 'none', 'dpf-12'] }).epic).toEqual([
      'DSP-193',
      'none',
      'DPF-12',
    ]);
    expect(z.parse(epicListQuery, { epic: keys(20).reverse() }).epic).toEqual(keys(20).reverse());
    expect(
      z.parse(epicListQuery, { epic: ['DSP-180', 'DSP-193'], text: 'offline', limit: '1' }),
    ).toEqual({ epic: ['DSP-180', 'DSP-193'], text: 'offline', limit: 1 });
  });
  it.each([
    ['21 values', { epic: keys(21) }],
    ['an empty list', { epic: [] }],
    ['a malformed key', { epic: 'dsp-180x' }],
    ['None in capitals', { epic: 'NONE' }],
    ['an unknown key beside it', { epic: 'DSP-180', parent: 'DSP-180' }],
  ])('refuses %s, as the rows refuse it', (_name, query) => {
    expect(z.safeParse(epicListQuery, query).success).toBe(false);
    expect(z.safeParse(issueListQuery, query).success).toBe(false);
  });
});

describe('the epic tools', () => {
  it('create_issue takes a parent by its key', () => {
    expect(
      z.parse(createIssueInput, { project: 'dsp', title: 'Offline queue', parent: 'dsp-180' }),
    ).toEqual({ project: 'DSP', title: 'Offline queue', parent: 'DSP-180' });
  });
  it('set_parent takes 1 to 50 keys, each once, and an epic or null', () => {
    expect(z.parse(setParentInput, { keys: ['dsp-273'], parent: 'dsp-193' })).toEqual({
      keys: ['DSP-273'],
      parent: 'DSP-193',
    });
    expect(z.parse(setParentInput, { keys: keys(50), parent: null }).keys).toHaveLength(50);
  });
  it.each([
    ['no key', { keys: [], parent: null }],
    ['51 keys', { keys: keys(51), parent: null }],
    ['a key twice in two cases', { keys: ['DSP-1', 'dsp-1'], parent: null }],
    ['no parent', { keys: ['DSP-1'] }],
    ['none as a parent', { keys: ['DSP-1'], parent: 'none' }],
    ['a place', { keys: ['DSP-1'], parent: null, before: 'DSP-2' }],
  ])('set_parent refuses %s', (_name, input) => {
    expect(z.safeParse(setParentInput, input).success).toBe(false);
  });
  it("get_board's cards name their epic by its key, or null", () => {
    const card = (epic: unknown) => ({
      key: 'DSP-273',
      title: 'Sync stalls',
      assignee: null,
      size: null,
      resolution: null,
      stuckDays: null,
      blockedBy: [],
      epic,
    });
    const board = (epic: unknown) => ({
      scope: 'open',
      sprint: null,
      columns: [{ status: 'To do', cards: [card(epic)] }],
      done: [],
      doneMore: false,
      nextCursor: null,
      archived: false,
    });
    expect(z.parse(getBoardOutput, board('DSP-193')).columns[0]?.cards[0]?.epic).toBe('DSP-193');
    expect(z.parse(getBoardOutput, board(null)).columns[0]?.cards[0]?.epic).toBeNull();
    expect(z.safeParse(getBoardOutput, board(undefined)).success).toBe(false);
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

describe('deletedIssueListQuery', () => {
  it('takes a cursor and a limit of 1 to 100, 50 by default', () => {
    expect(z.parse(deletedIssueListQuery, {})).toEqual({ limit: 50 });
    expect(z.parse(deletedIssueListQuery, { cursor: 'abc', limit: '100' })).toEqual({
      cursor: 'abc',
      limit: 100,
    });
  });
  it.each([
    ['a limit of 0', { limit: '0' }],
    ['a limit of 101', { limit: '101' }],
    ['an empty cursor', { cursor: '' }],
    ['an unknown key', { text: 'route' }],
  ])('refuses %s', (_name, query) => {
    expect(z.safeParse(deletedIssueListQuery, query).success).toBe(false);
  });
});

describe('release tools', () => {
  it('set_release takes keys each once and a release, next, or null to take out', () => {
    expect(z.parse(setReleaseInput, { keys: ['dsp-247'], release: 'next' })).toEqual({
      keys: ['DSP-247'],
      release: 'next',
    });
    expect(z.parse(setReleaseInput, { keys: ['DSP-247'], release: null }).release).toBeNull();
    expect(z.safeParse(setReleaseInput, { keys: ['DSP-1', 'dsp-1'], release: '2.6' }).success).toBe(
      false,
    );
    expect(z.safeParse(setReleaseInput, { keys: [], release: '2.6' }).success).toBe(false);
  });

  it('ship_release needs the real name and what happens to unfinished work', () => {
    expect(
      z.safeParse(shipReleaseInput, { project: 'dsp', name: '2.5', unfinished: 'move' }).success,
    ).toBe(true);
    expect(z.safeParse(shipReleaseInput, { project: 'DSP', name: '2.5' }).success).toBe(false);
    expect(
      z.safeParse(answerReleaseSuggestionInput, { key: 'DSP-247', answer: 'later' }).success,
    ).toBe(false);
    expect(
      z.safeParse(updateReleaseInput, { project: 'DSP', name: '2.6', target: null }).success,
    ).toBe(true);
    expect(
      z.safeParse(createReleaseInput, { project: 'DSP', name: '2.8', target: '18 Dec' }).success,
    ).toBe(false);
  });
});
