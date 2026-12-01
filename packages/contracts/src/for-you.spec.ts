import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import {
  followBodySchema,
  followSchema,
  forYouLookSchema,
  forYouNewSchema,
  forYouQuery,
  forYouSchema,
  releaseSchema,
  type ForYou,
} from './for-you.js';

const ANNA = { id: '019aa0c0-0000-7000-8000-000000000a01', name: 'Anna K.', image: null };
const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000a02', name: 'Piotr', image: null };
const AT = '2026-11-30T08:52:00.000Z';

const answer = (): ForYou => ({
  readAt: '2026-11-30T09:00:00.000Z',
  look: '2026-11-26T16:40:00.000Z',
  needs: [
    {
      issue: {
        key: 'DSP-221',
        title: 'Route sheet prints the old depot',
        kind: 'issue',
        type: { name: 'Bug', icon: 'bug' },
        status: { name: 'Review', color: 'lavender', category: 'in_progress' },
        projectKey: 'DSP',
      },
      at: AT,
      opened: false,
      waits: null,
      acts: [
        { kind: 'moved', actor: PIOTR, viaMcp: false, at: AT, status: 'Review' },
        { kind: 'commented', actor: PIOTR, viaMcp: false, at: AT },
        {
          kind: 'blocker_closed',
          actor: PIOTR,
          viaMcp: false,
          at: AT,
          blocker: { key: 'DSP-219' },
        },
        { kind: 'delivered', actor: PIOTR, viaMcp: false, at: AT, delivery: { key: 'DPF-140' } },
        { kind: 'took', actor: ANNA, viaMcp: true, at: AT },
        { kind: 'health', actor: PIOTR, viaMcp: false, at: AT, health: 'at_risk' },
        {
          kind: 'changed',
          actor: PIOTR,
          viaMcp: false,
          at: AT,
          field: 'assignee',
          value: null,
          person: ANNA,
        },
      ],
      more: false,
      quote: { commentId: '019aa0c0-0000-7000-8000-0000000000c1', text: 'Can you read it?' },
    },
  ],
  follow: [],
  older: { needs: false, follow: false },
});

describe('forYouSchema', () => {
  it('takes a whole answer, and a first look with nothing', () => {
    expect(z.safeParse(forYouSchema, answer()).success).toBe(true);
    expect(
      z.safeParse(forYouSchema, {
        readAt: AT,
        look: null,
        needs: [],
        follow: [],
        older: { needs: false, follow: false },
      }).success,
    ).toBe(true);
  });

  it('refuses an unknown kind, an extra key and an act with a title', () => {
    const unknown = answer();
    (unknown.needs[0]?.acts[0] as { kind: string }).kind = 'asked_for_review';
    expect(z.safeParse(forYouSchema, unknown).success).toBe(false);
    expect(z.safeParse(forYouSchema, { ...answer(), count: 3 }).success).toBe(false);
    const titled = answer();
    Object.assign(titled.needs[0]?.acts[2] ?? {}, { blocker: { key: 'DSP-219', title: 'Hidden' } });
    expect(z.safeParse(forYouSchema, titled).success).toBe(false);
    const named = answer();
    Object.assign(named.needs[0]?.acts[0] ?? {}, { title: 'Route sheet' });
    expect(z.safeParse(forYouSchema, named).success).toBe(false);
  });
});

describe('the probe, the look and the query', () => {
  it('takes { new } and { readAt } only', () => {
    expect(z.safeParse(forYouNewSchema, { new: true }).success).toBe(true);
    expect(z.safeParse(forYouNewSchema, { new: 1 }).success).toBe(false);
    expect(z.safeParse(forYouLookSchema, { readAt: AT }).success).toBe(true);
    expect(z.safeParse(forYouLookSchema, { readAt: AT, user: ANNA.id }).success).toBe(false);
  });

  it('takes a since and a project key, nothing else', () => {
    expect(z.safeParse(forYouQuery, {}).success).toBe(true);
    expect(z.safeParse(forYouQuery, { since: AT, project: 'DSP' }).success).toBe(true);
    expect(z.safeParse(forYouQuery, { since: 'yesterday' }).success).toBe(false);
    expect(z.safeParse(forYouQuery, { project: 'dsp' }).success).toBe(false);
    expect(z.safeParse(forYouQuery, { limit: '5' }).success).toBe(false);
  });
});

describe('following', () => {
  it('takes follow, stop and default, nothing else', () => {
    for (const state of ['follow', 'stop', 'default'])
      expect(z.safeParse(followBodySchema, { state }).success).toBe(true);
    expect(z.safeParse(followBodySchema, { state: 'mute' }).success).toBe(false);
    expect(z.safeParse(followBodySchema, { state: 'stop', user: ANNA.id }).success).toBe(false);
  });

  it('answers whether and why, the hand choice or null, and the waiting comment or null', () => {
    expect(
      z.safeParse(followSchema, { following: true, why: 'reported', hand: null, waiting: null })
        .success,
    ).toBe(true);
    expect(
      z.safeParse(followSchema, {
        following: false,
        why: null,
        hand: 'stop',
        waiting: { commentId: '019aa0c0-0000-7000-8000-0000000000c1', since: AT },
      }).success,
    ).toBe(true);
    expect(
      z.safeParse(followSchema, { following: true, why: 'watched', hand: null, waiting: null })
        .success,
    ).toBe(false);
    expect(z.safeParse(followSchema, { following: true, why: 'chosen' }).success).toBe(false);
    expect(
      z.safeParse(followSchema, { following: true, why: 'chosen', hand: 'mute', waiting: null })
        .success,
    ).toBe(false);
  });
});

describe('the release', () => {
  it('carries the previous release time to the microsecond, or null, and nothing else', () => {
    for (const previous of [null, '2026-11-30T08:52:01.123456Z'])
      expect(z.safeParse(releaseSchema, { previous }).success).toBe(true);
    expect(z.safeParse(releaseSchema, {}).success).toBe(false);
    expect(z.safeParse(releaseSchema, { previous: 'yesterday' }).success).toBe(false);
    expect(z.safeParse(releaseSchema, { previous: null, at: AT }).success).toBe(false);
  });
});
