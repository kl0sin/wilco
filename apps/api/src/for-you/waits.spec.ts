import { describe, expect, it } from 'vitest';
import { WAITING_SOURCES, waitsFor } from './waits.js';

// Which mentions wait (For you design, "Which mentions wait"; plan call 1): rule (c), the one list every other place reads.
describe('rule (c): which mentions wait', () => {
  it('waits for an answer on a mention in a comment, and on one that came with a move', () => {
    expect(WAITING_SOURCES).toEqual(['comment', 'comment_with_move']);
    expect(waitsFor('comment')).toBe('answer');
    expect(waitsFor('comment_with_move')).toBe('answer');
  });

  it('clears when opened a mention that came with an assignment, and one in a description', () => {
    expect(waitsFor('comment_with_assignment')).toBe('open');
    expect(waitsFor('description')).toBe('open');
  });
});
