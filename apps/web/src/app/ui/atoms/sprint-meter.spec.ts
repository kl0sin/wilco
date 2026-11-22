import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  addDays,
  daysBetween,
  daysLeft,
  formatDay,
  SprintMeter,
  workingDays,
} from './sprint-meter';

@Component({
  imports: [SprintMeter],
  template: `<app-sprint-meter [start]="start()" [end]="end()" [today]="today()" />`,
})
class Host {
  readonly start = signal('2026-11-16');
  readonly end = signal('2026-11-26');
  readonly today = signal('2026-11-23');
}

describe('workingDays and daysLeft', () => {
  it('counts Monday to Friday, both ends included', () => {
    const days = workingDays('2026-11-16', '2026-11-27');
    expect(days.length).toBe(10);
    expect(days).not.toContain('2026-11-21');
    expect(days).not.toContain('2026-11-22');
    expect([days[0], days.at(-1)]).toEqual(['2026-11-16', '2026-11-27']);
  });

  it('counts a one-day sprint, a sprint over a weekend only, and an end before the start', () => {
    expect(workingDays('2026-11-23', '2026-11-23')).toEqual(['2026-11-23']);
    expect(workingDays('2026-11-21', '2026-11-22')).toEqual([]);
    expect(workingDays('2026-11-27', '2026-11-26')).toEqual([]);
  });

  it('counts across a month and a year end, whatever the clock change', () => {
    expect(workingDays('2026-12-28', '2027-01-08').length).toBe(10);
    expect(workingDays('2026-10-19', '2026-10-30').length).toBe(10);
  });

  it('says the working days left, today counted on a working day, and one on the last day', () => {
    expect(daysLeft('2026-11-21', '2026-11-26')).toBe(4);
    expect(daysLeft('2026-11-23', '2026-11-26')).toBe(4);
    expect(daysLeft('2026-11-26', '2026-11-26')).toBe(1);
    expect(daysLeft('2026-11-27', '2026-11-26')).toBe(0);
  });
});

describe('addDays and daysBetween', () => {
  it('moves a day by calendar days and counts them in UTC, across a clock change and backwards', () => {
    expect(addDays('2026-11-23', 13)).toBe('2026-12-06');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-12-07', -7)).toBe('2026-11-30');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-11-30', '2026-12-13')).toBe(13);
    expect(daysBetween('2026-12-07', '2026-11-30')).toBe(-7);
  });
});

describe('formatDay', () => {
  it('writes a day as the app does, never as the raw ISO day, whatever the zone', () => {
    expect(formatDay('2026-11-30')).toBe('Mon 30 Nov');
    expect(formatDay('2026-11-26')).toBe('Thu 26 Nov');
    expect(formatDay('2027-01-01')).toBe('Fri 1 Jan');
  });
});

describe('SprintMeter', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const host = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;
    const meter = () => el.querySelector('app-sprint-meter') as HTMLElement;
    const bars = () => [...meter().querySelectorAll('.bar')];
    const kinds = () => bars().map((bar) => bar.getAttribute('data-day'));
    const name = () =>
      meter().getAttribute('aria-label') ??
      el
        .querySelector(`#${meter().getAttribute('aria-labelledby') ?? 'none'}`)
        ?.textContent?.trim();
    const set = async (patch: Partial<Record<'start' | 'end' | 'today', string>>) => {
      for (const [key, value] of Object.entries(patch))
        host[key as 'start' | 'end' | 'today'].set(value);
      await fixture.whenStable();
    };
    return { meter, bars, kinds, name, set };
  }

  it("draws one bar per working day with today's marked, the past before it and the future after", async () => {
    const { kinds } = await render();
    expect(kinds()).toEqual([
      'past',
      'past',
      'past',
      'past',
      'past',
      'today',
      'future',
      'future',
      'future',
    ]);
  });

  it('names itself once, as an image, by the working day', async () => {
    const { meter, name, set } = await render();
    expect(meter().getAttribute('role')).toBe('img');
    expect(name()).toBe('Working day 6 of 9');
    await set({ today: '2026-11-16' });
    expect(name()).toBe('Working day 1 of 9');
    await set({ today: '2026-11-26' });
    expect(name()).toBe('Working day 9 of 9');
    // Its bars are drawing only.
    expect(
      meter().querySelector('[aria-hidden="true"] .bar, .bars[aria-hidden="true"]'),
    ).not.toBeNull();
  });

  it('marks no bar on a weekend and says so in its name', async () => {
    const { kinds, name, set } = await render();
    await set({ today: '2026-11-21' });
    expect(kinds().filter((kind) => kind === 'today')).toEqual([]);
    expect(kinds().filter((kind) => kind === 'past').length).toBe(5);
    expect(name()).toBe('Weekend, 4 of 9 working days left');
  });

  it('says a sprint that falls on a weekend only has no working days, and draws no bar', async () => {
    const { kinds, name, set } = await render();
    await set({ start: '2026-11-21', end: '2026-11-22', today: '2026-11-21' });
    expect(kinds()).toEqual([]);
    expect(name()).toBe('No working days');
  });

  it('says when it begins before the first day, with every bar ahead', async () => {
    const { kinds, name, set } = await render();
    await set({ start: '2026-11-30', end: '2026-12-11', today: '2026-11-23' });
    expect(kinds().every((kind) => kind === 'future')).toBe(true);
    expect(kinds().length).toBe(10);
    expect(name()).toBe('Begins on Mon 30 Nov');
  });

  it('draws every bar past after the last day', async () => {
    const { kinds, name, set } = await render();
    await set({ today: '2026-11-27' });
    expect(kinds().every((kind) => kind === 'past')).toBe(true);
    expect(name()).toBe('Ended on Thu 26 Nov');
  });

  it('draws a one-day sprint and a four-week sprint', async () => {
    const { kinds, name, set } = await render();
    await set({ start: '2026-11-23', end: '2026-11-23', today: '2026-11-23' });
    expect(kinds()).toEqual(['today']);
    expect(name()).toBe('Working day 1 of 1');
    await set({ start: '2026-11-16', end: '2026-12-13', today: '2026-11-23' });
    expect(kinds().length).toBe(20);
  });

  it('draws four weeks without passing its container: the bars may shrink, the meter may not grow past them', async () => {
    const { meter, set } = await render();
    await set({ start: '2026-11-16', end: '2026-12-13' });
    const style = getComputedStyle(meter());
    expect(style.minInlineSize === '0px' || style.minWidth === '0px').toBe(true);
  });
});
