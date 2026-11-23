import { TestBed } from '@angular/core/testing';
import { declared } from './testing';
import { Mark } from './mark';

describe('Mark', () => {
  it.each([
    [undefined, '24'],
    [16, '16'],
    [40, '40'],
  ] as const)(
    'is drawn at %s px (%s), hidden from screen readers, without a colour of its own',
    async (size, drawn) => {
      const fixture = TestBed.createComponent(Mark);
      if (size !== undefined) fixture.componentRef.setInput('size', size);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      const svg = host.querySelector('svg');
      expect([
        host.getAttribute('aria-hidden'),
        svg?.getAttribute('width'),
        svg?.getAttribute('height'),
        host.querySelectorAll('[style]').length,
      ]).toEqual(['true', drawn, drawn, 0]);
      expect(host.innerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    },
  );

  it('has a quiet tone that does not light the accent (a failure, a missing page)', async () => {
    const fixture = TestBed.createComponent(Mark);
    fixture.componentRef.setInput('tone', 'quiet');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const paint = (selector: string, property: string) =>
      declared(host.querySelector(selector)!, property).split(' | ').at(-1);
    expect([
      host.classList.contains('quiet'),
      paint('rect', 'fill'),
      paint('circle', 'fill'),
      paint('path', 'stroke'),
    ]).toEqual([
      true,
      'color-mix(in srgb, var(--text3) 18%, transparent)',
      'var(--text3)',
      'var(--text3)',
    ]);
  });

  it('has an ink tone for wilco as the actor of its own changes, never the accent (sprint frame 18)', async () => {
    const fixture = TestBed.createComponent(Mark);
    fixture.componentRef.setInput('tone', 'ink');
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const paint = (selector: string, property: string) =>
      declared(host.querySelector(selector)!, property).split(' | ').at(-1);
    expect([
      host.classList.contains('ink'),
      host.classList.contains('quiet'),
      paint('rect', 'fill'),
      paint('circle', 'fill'),
      paint('path', 'stroke'),
    ]).toEqual([true, false, 'var(--text)', 'var(--card)', 'var(--card)']);
  });
});
