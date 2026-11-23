import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivityStrip, stripBars } from './activity-strip';

const FLEET = [2, 4, 3, 0, 0, 3, 5, 2, 7, 5, 3, 0, 3, 9];
const QUIET = Array<number>(14).fill(0);

@Component({
  imports: [ActivityStrip],
  template: `<app-activity-strip [days]="one()" /><app-activity-strip [days]="two()" />`,
})
class Host {
  readonly one = signal<readonly number[]>(FLEET);
  readonly two = signal<readonly number[]>(QUIET);
}

describe('stripBars', () => {
  it('draws an active day 7 to 18 px by its share of the busiest day, an empty day as a 2 px track, today in its own tone', () => {
    const bars = stripBars(FLEET);
    expect(bars.map((bar) => bar.height)).toEqual([
      9, 12, 11, 2, 2, 11, 13, 9, 16, 13, 11, 2, 11, 18,
    ]);
    expect(bars.map((bar) => bar.tone).join(' ')).toBe(
      'person person person track track person person person person person person track person today',
    );
  });

  it('keeps one busy day from flattening the rest below 7 px', () => {
    const bars = stripBars([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 400]);
    expect([bars[0]?.height, bars[13]?.height]).toEqual([7, 18]);
  });

  it('draws fourteen tracks for a quiet fortnight, today too', () => {
    const bars = stripBars(QUIET);
    expect([bars.length, new Set(bars.map((bar) => `${bar.tone} ${bar.height}`))]).toEqual([
      14,
      new Set(['track 2']),
    ]);
  });

  it('draws a quiet today as a track after busy days', () => {
    expect(stripBars([...FLEET.slice(0, 13), 0]).at(-1)).toEqual({ height: 2, tone: 'track' });
  });
});

describe('ActivityStrip', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const strips = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('app-activity-strip'),
    ];
    const name = (strip: HTMLElement | undefined) =>
      document.getElementById(strip?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim();
    return { fixture, strips, name };
  }

  it('is one image named by how many of the 14 days were active, never a total of changes', async () => {
    const { strips, name } = await render();
    expect([strips[0]?.getAttribute('role'), name(strips[0]), name(strips[1])]).toEqual([
      'img',
      'Active on 11 of the last 14 days',
      'No activity in the last 14 days',
    ]);
    expect(strips[0]?.querySelectorAll('.bar').length).toBe(14);
  });

  it('says one day in the singular', async () => {
    const { fixture, strips, name } = await render();
    fixture.componentInstance.one.set([...QUIET.slice(0, 13), 4]);
    await fixture.whenStable();
    expect(name(strips[0])).toBe('Active on 1 of the last 14 days');
  });

  it('gives two strips on one page their own label ids', async () => {
    const { strips } = await render();
    const ids = strips.map((strip) => strip.getAttribute('aria-labelledby'));
    expect([ids.length, new Set(ids).size, ids.every((id) => !!id)]).toEqual([2, 2, true]);
  });
});

describe('ActivityStrip with dates (the history strip)', () => {
  const NINE = [
    '2026-11-16',
    '2026-11-17',
    '2026-11-18',
    '2026-11-19',
    '2026-11-20',
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
  ];

  @Component({
    imports: [ActivityStrip],
    template: `<app-activity-strip
      [days]="days()"
      [dates]="dates()"
      [todayIndex]="today()"
      [markToday]="mark()"
    />`,
  })
  class Dated {
    readonly mark = signal(true);
    readonly days = signal<readonly number[]>([1, 0, 1, 0, 0, 0, 0, 0, 0]);
    readonly dates = signal<readonly string[] | null>(NINE);
    readonly today = signal<number | null>(5);
  }

  async function render() {
    const fixture = TestBed.createComponent(Dated);
    await fixture.whenStable();
    const strip = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      'app-activity-strip',
    );
    const name = () =>
      document.getElementById(strip?.getAttribute('aria-labelledby') ?? '')?.textContent?.trim();
    const tones = () =>
      [...(strip?.querySelectorAll<HTMLElement>('.bar') ?? [])].map((bar) => bar.dataset['tone']);
    return { fixture, strip, name, tones };
  }

  it('draws a tick on each changed day of a window it is given', async () => {
    const { tones } = await render();
    expect(tones()).toEqual([
      'person',
      'track',
      'person',
      'track',
      'track',
      'track',
      'track',
      'track',
      'track',
    ]);
    expect(stripBars([1, 0, 1], { todayIndex: 2, accent: false }).map((bar) => bar.height)).toEqual(
      [18, 2, 18],
    );
  });

  it('draws the days after today as the track, and outlines today', async () => {
    const { fixture, strip, tones } = await render();
    fixture.componentInstance.days.set([0, 0, 0, 0, 1, 1, 1, 1, 1]);
    fixture.componentInstance.today.set(4);
    await fixture.whenStable();
    expect(tones()).toEqual([
      'track',
      'track',
      'track',
      'track',
      'person',
      'track',
      'track',
      'track',
      'track',
    ]);
    const outlined = [...(strip?.querySelectorAll('.bar') ?? [])].map((bar) =>
      bar.hasAttribute('data-today'),
    );
    expect(outlined.indexOf(true)).toBe(4);
    expect(outlined.filter(Boolean)).toHaveLength(1);
  });

  it('outlines no slot when today is not one of the window’s days (a weekend in a sprint)', async () => {
    const { fixture, strip, tones } = await render();
    fixture.componentInstance.days.set([0, 0, 0, 0, 1, 1, 1, 1, 1]);
    fixture.componentInstance.today.set(4);
    fixture.componentInstance.mark.set(false);
    await fixture.whenStable();
    expect(strip?.querySelector('[data-today]')).toBeNull();
    // The days after the last working day before it stay the track.
    expect(tones().slice(4)).toEqual(['person', 'track', 'track', 'track', 'track']);
  });

  it('draws no accent bar when dates are given', async () => {
    const { fixture, tones } = await render();
    fixture.componentInstance.days.set([0, 0, 0, 0, 0, 1, 0, 0, 0]);
    await fixture.whenStable();
    expect(tones()).not.toContain('today');
    expect(tones()[5]).toBe('person');
    // The projects' strip, without dates, keeps its accent today.
    expect(stripBars([0, 1]).at(-1)?.tone).toBe('today');
  });

  it('names the dates when there are at most five, and how many days of the window otherwise', async () => {
    const { fixture, name } = await render();
    expect(name()).toBe('Changed on Mon 16 Nov, Wed 18 Nov');
    // The last day of the sprint: every slot can hold a change.
    fixture.componentInstance.today.set(8);
    fixture.componentInstance.days.set([1, 1, 1, 1, 1, 1, 1, 0, 0]);
    await fixture.whenStable();
    expect(name()).toBe('Changed on 7 of 9 days');
    fixture.componentInstance.days.set([0, 0, 0, 0, 0, 0, 0, 0, 0]);
    await fixture.whenStable();
    expect(name()).toBe('No changes in these days');
  });

  it('keeps the projects’ name and bars when no dates are given', async () => {
    const { fixture, name, tones } = await render();
    fixture.componentInstance.dates.set(null);
    fixture.componentInstance.today.set(null);
    fixture.componentInstance.days.set([...QUIET.slice(0, 13), 4]);
    await fixture.whenStable();
    expect(name()).toBe('Active on 1 of the last 14 days');
    expect(tones().at(-1)).toBe('today');
  });
});
