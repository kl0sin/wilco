import { describe, expect, it } from 'vitest';
import { pitchOf, shareFrom } from './ideas-rows.js';

// The pitch and the share as the board answers them (Ideas design, "The idea's own fields" and "The share").
describe('the pitch', () => {
  it('is the first paragraph, its lines joined, its marks dropped', () => {
    expect(
      pitchOf(
        "The driver app keeps the day's **stops**, _photos_ and `signatures`,\nand sends them when [signal](https://example.com) is back.\n\nWhy it matters: tunnels.",
      ),
    ).toBe(
      "The driver app keeps the day's stops, photos and signatures, and sends them when signal is back.",
    );
    expect(pitchOf('\n\n  Drivers see the next stop.  \n')).toBe('Drivers see the next stop.');
    expect(
      pitchOf('A ~~slow~~ quick win \\*really\\* ![scanner](x.png) <https://example.com>'),
    ).toBe('A slow quick win *really* scanner https://example.com');
  });
  it('is empty when the first block is a heading, a list, code, a quote or a rule, or there is none', () => {
    for (const description of [
      '',
      '   \n\n',
      '# Offline first\n\nThe driver app keeps working.',
      'Offline first\n=====\n\nThe driver app keeps working.',
      'Offline first\n---',
      '- stops\n- photos',
      '1. stops\n2. photos',
      '```\ncode\n```',
      '    indented code',
      '> a quote from a driver',
      '***',
      '<div>html</div>',
    ])
      expect(pitchOf(description)).toBe('');
  });
  it('ends where a heading, a fence or a quote starts under it', () => {
    expect(pitchOf('Drivers keep working.\n## Why\nTunnels.')).toBe('Drivers keep working.');
    expect(pitchOf('Drivers keep working.\n```\nx\n```')).toBe('Drivers keep working.');
  });
  it('is at most 280 characters, cut with an ellipsis', () => {
    const pitch = pitchOf('word '.repeat(100));
    expect(pitch).toHaveLength(280);
    expect(pitch.endsWith('…')).toBe(true);
    expect(pitchOf('x'.repeat(280))).toBe('x'.repeat(280));
  });
});

describe('the share', () => {
  const none = { attached: false, empty: false, done: 0, inProgress: 0, doneWeekAgo: 0 };
  it('is nothing attached without a counting link', () => {
    expect(shareFrom(undefined)).toEqual(none);
  });
  it('is attached and empty when the delivery set has no issue', () => {
    expect(shareFrom({ todo: 0, inProgress: 0, done: 0, doneWeekAgo: 0 })).toEqual({
      ...none,
      attached: true,
      empty: true,
    });
  });
  it('is whole percentages floored, a non-zero part never 0 %, 100 % only when all are done', () => {
    expect(shareFrom({ todo: 999, inProgress: 0, done: 1, doneWeekAgo: 0 })).toEqual({
      attached: true,
      empty: false,
      done: 1,
      inProgress: 0,
      doneWeekAgo: 0,
    });
    expect(shareFrom({ todo: 1, inProgress: 0, done: 999, doneWeekAgo: 999 })).toMatchObject({
      done: 99,
      doneWeekAgo: 99,
    });
    expect(shareFrom({ todo: 0, inProgress: 0, done: 3, doneWeekAgo: 3 })).toMatchObject({
      done: 100,
      doneWeekAgo: 100,
    });
    expect(shareFrom({ todo: 5, inProgress: 3, done: 2, doneWeekAgo: 1 })).toEqual({
      attached: true,
      empty: false,
      done: 20,
      inProgress: 30,
      doneWeekAgo: 10,
    });
  });
});
