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
