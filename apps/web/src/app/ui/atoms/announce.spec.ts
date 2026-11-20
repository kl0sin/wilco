import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ANNOUNCE_DELAY_MS, announcePolitely } from './announce';

const regions = () => [...document.querySelectorAll<HTMLElement>('[aria-live]')];
const say = (text: string, stillWanted?: () => boolean) =>
  announcePolitely(TestBed.inject(Injector), text, stillWanted);

describe('announcePolitely', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says the text politely in one region nobody sees, only after the region was emptied', () => {
    say('Creating project…');
    const [region] = regions();
    expect([
      regions().length,
      region?.getAttribute('aria-live'),
      region?.getAttribute('aria-atomic'),
      region?.classList.contains('tw:sr-only'),
      region?.textContent,
    ]).toEqual([1, 'polite', 'true', true, '']);
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(region?.textContent).toBe('Creating project…');
  });

  it('keeps one region for every sentence, and says the same sentence again by clearing it first', () => {
    say('Name is required.');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    say('Name is required.');
    const between = regions()[0]?.textContent;
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect([regions().length, between, regions()[0]?.textContent]).toEqual([
      1,
      '',
      'Name is required.',
    ]);
  });

  it('says only the latest of two sentences sent close together', () => {
    say('First');
    say('Second');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(regions()[0]?.textContent).toBe('Second');
  });

  it('says nothing when the sentence is no longer wanted by the time it is due', () => {
    let wanted = true;
    say('Creating project…', () => wanted);
    wanted = false;
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(regions()[0]?.textContent).toBe('');
  });

  it('takes its region away, and the sentence still due, when the app goes', () => {
    say('Creating project…');
    TestBed.resetTestingModule();
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(regions()).toEqual([]);
  });

  it('appends no second region after the app came back', () => {
    say('One');
    TestBed.resetTestingModule();
    say('Two');
    vi.advanceTimersByTime(ANNOUNCE_DELAY_MS);
    expect(regions().map((region) => region.textContent)).toEqual(['Two']);
  });
});
