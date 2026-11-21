import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LastChangePipe, lastChange } from './last-change';
import { NOW } from './now';

// Local constructors throughout: the text is about the viewer's own calendar, whatever zone the run is in.
const NOW_LOCAL = new Date(2026, 10, 20, 15, 0); // Friday 20 November 2026, 15:00

describe('lastChange', () => {
  it.each([
    ['earlier today', 'Today, 14:35', new Date(2026, 10, 20, 14, 35)],
    ['just after midnight', 'Today, 00:05', new Date(2026, 10, 20, 0, 5)],
    ['yesterday, late', 'Yesterday', new Date(2026, 10, 19, 23, 59)],
    ['yesterday, early', 'Yesterday', new Date(2026, 10, 19, 0, 1)],
    ['two days ago', 'Wed 18 Nov', new Date(2026, 10, 18, 9, 0)],
    ['six days ago', 'Sat 14 Nov', new Date(2026, 10, 14, 9, 0)],
    ['seven days ago', '13 Nov', new Date(2026, 10, 13, 9, 0)],
    ['earlier this year', '2 Jan', new Date(2026, 0, 2, 9, 0)],
    ['another year', '16 Nov 2025', new Date(2025, 10, 16, 9, 0)],
  ])('says %s as "%s"', (_, text, at) => {
    expect(lastChange(at, NOW_LOCAL)).toBe(text);
  });

  it('says yesterday across the turn of the year, before it says the year', () => {
    expect([
      lastChange(new Date(2026, 11, 31, 22, 0), new Date(2027, 0, 1, 8, 0)),
      lastChange(new Date(2026, 11, 29, 22, 0), new Date(2027, 0, 1, 8, 0)),
      lastChange(new Date(2026, 11, 20, 22, 0), new Date(2027, 0, 1, 8, 0)),
    ]).toEqual(['Yesterday', 'Tue 29 Dec', '20 Dec 2026']);
  });

  it('says nothing for a time it cannot read, instead of throwing', () => {
    expect(lastChange(new Date('not a time'), NOW_LOCAL)).toBe('');
  });

  it('counts calendar days, not 24-hour spans, across a clock change', () => {
    // 29 March 2026 has 23 hours where clocks go forward (Europe), 1 November where they go back (America); in any zone these stay calendar days.
    expect([
      lastChange(new Date(2026, 2, 28, 23, 30), new Date(2026, 2, 29, 23, 30)),
      lastChange(new Date(2026, 9, 31, 23, 30), new Date(2026, 10, 1, 23, 30)),
      lastChange(new Date(2026, 2, 29, 0, 30), new Date(2026, 2, 29, 23, 30)),
    ]).toEqual(['Yesterday', 'Yesterday', 'Today, 00:30']);
  });

  it('says the date of a change stamped later than now (a clock ahead of the viewer’s), and Today for later today', () => {
    expect([
      lastChange(new Date(2026, 10, 20, 15, 10), NOW_LOCAL),
      lastChange(new Date(2026, 10, 22, 9, 0), NOW_LOCAL),
    ]).toEqual(['Today, 15:10', '22 Nov']);
  });
});

@Component({
  imports: [LastChangePipe],
  template: `<time [attr.datetime]="at">{{ at | lastChange }}</time>`,
})
class Host {
  readonly at = new Date(2026, 10, 19, 10, 0).toISOString();
}

describe('LastChangePipe', () => {
  it('reads the time from NOW, so specs and the styleguide can fix it', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: NOW, useValue: () => NOW_LOCAL }] });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent?.trim()).toBe('Yesterday');
  });

  it('uses the clock by default', () => {
    const now = TestBed.inject(NOW)();
    expect(Math.abs(now.getTime() - Date.now())).toBeLessThan(1000);
  });
});
