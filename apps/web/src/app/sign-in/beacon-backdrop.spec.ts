import { TestBed } from '@angular/core/testing';
import { BeaconBackdrop } from './beacon-backdrop';

describe('BeaconBackdrop', () => {
  it('draws the rings, six pulses and five orbiting faces, all hidden from screen readers', async () => {
    const fixture = TestBed.createComponent(BeaconBackdrop);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect([
      el.querySelectorAll('circle.ring').length,
      el.querySelectorAll('circle.pulse').length,
      el.querySelectorAll('app-face').length,
    ]).toEqual([4, 6, 5]);
    // Decoration only: no face is an image with a name.
    expect(el.querySelectorAll('[role="img"], [aria-label]').length).toBe(0);
    // The four drawings of the mockup's people and the rule face, as in signin-light.html.
    expect(
      [...el.querySelectorAll('app-face [data-face]')].map((face) =>
        face.getAttribute('data-face'),
      ),
    ).toEqual(['1', '2', '3', '4', 'rule']);
  });
});
