import { describe, expect, it } from 'vitest';
import { readinessSchema } from './index.js';

describe('readinessSchema', () => {
  it('accepts a ready answer', () => {
    const value = { status: 'ready', database: 'up', migrations: 'current' };
    expect(readinessSchema.parse(value)).toEqual(value);
  });

  it('rejects an unknown status', () => {
    expect(() =>
      readinessSchema.parse({ status: 'fine', database: 'up', migrations: 'current' }),
    ).toThrow();
  });

  it('rejects a missing field', () => {
    expect(() => readinessSchema.parse({ status: 'ready', database: 'up' })).toThrow();
  });
});
