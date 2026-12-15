import { TestBed } from '@angular/core/testing';
import type { PersonRef } from '@wilco/contracts';
import { LiveTags, TAG_MS, othersChanged } from './live-tags';

const ANNA: PersonRef = { id: 'a', name: 'Anna K.', image: null };
const MAJA: PersonRef = { id: 'm', name: 'Maja W.', image: null };
const change = (actor: PersonRef | null, at: string, via: 'web' | 'mcp' = 'web') => ({
  actor,
  via,
  clientName: via === 'mcp' ? 'Claude Code' : null,
  at,
});

describe('othersChanged (live updates design, option B)', () => {
  it('names the cards whose last change is newer and someone else’s, and new ones', () => {
    const before = [
      { key: 'DSP-1', lastChange: change(MAJA, '09:00') },
      { key: 'DSP-2', lastChange: change(MAJA, '09:00') },
      { key: 'DSP-3', lastChange: change(MAJA, '09:00') },
      { key: 'DSP-4', lastChange: null },
    ];
    const after = [
      { key: 'DSP-1', lastChange: change(MAJA, '09:00') },
      { key: 'DSP-2', lastChange: change(MAJA, '09:05', 'mcp') },
      { key: 'DSP-3', lastChange: change(ANNA, '09:05') },
      { key: 'DSP-4', lastChange: change(null, '09:05') },
      { key: 'DSP-5', lastChange: change(MAJA, '09:05') },
    ];
    expect(othersChanged(before, after, ANNA.id)).toEqual(
      new Map([
        ['DSP-2', { person: MAJA, client: 'Claude Code' }],
        ['DSP-5', { person: MAJA, client: null }],
      ]),
    );
  });
});

describe('LiveTags', () => {
  it('shows a tag for 4 s and its fade, then takes it away; one shown again stands again', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [LiveTags] });
    const tags = TestBed.inject(LiveTags);
    tags.show(new Map([['DSP-1', { person: MAJA, client: null }]]));
    expect([...tags.tags().keys()]).toEqual(['DSP-1']);
    await vi.advanceTimersByTimeAsync(TAG_MS - 1000);
    const again = { person: ANNA, client: null };
    tags.show(new Map([['DSP-1', again]]));
    await vi.advanceTimersByTimeAsync(1000);
    expect(tags.tags().get('DSP-1')).toBe(again);
    await vi.advanceTimersByTimeAsync(TAG_MS - 1000);
    expect(tags.tags().size).toBe(0);
    expect(TAG_MS).toBeGreaterThanOrEqual(4000);
  });
});
