import { TestBed } from '@angular/core/testing';
import { QuietMeter } from './quiet-meter';

describe('QuietMeter', () => {
  it('draws ten bars, the first three past, hidden from screen readers', async () => {
    const fixture = TestBed.createComponent(QuietMeter);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const bars = [...el.querySelectorAll('.bar')];
    expect(bars).toHaveLength(10);
    expect(bars.map((bar) => bar.classList.contains('past'))).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
