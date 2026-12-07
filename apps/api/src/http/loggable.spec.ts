import pg from 'pg';
import { loggable } from './loggable.js';

describe('loggable', () => {
  it('gives a database error its code, constraint and frames, never its message or detail', () => {
    const error = new pg.DatabaseError(
      'invalid input syntax for type uuid: "anna@example.com\n    at forged"',
      0,
      'error',
    );
    error.code = '22P02';
    error.constraint = 'issue_title_check';
    error.detail = 'Key (email)=(anna@example.com) already exists.';
    const text = loggable(error);
    expect(text).toMatch(/^DatabaseError 22P02 issue_title_check\n\s+at /);
    expect(text).not.toContain('anna@example.com');
    expect(text).not.toContain('forged');
  });

  it('keeps the stack of any other error', () => {
    const error = new Error('Something broke');
    expect(loggable(error)).toBe(error.stack);
    expect(loggable('plain')).toBe('plain');
  });
});
