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

  const paint = (host: HTMLElement, selector: string, property: string) =>
    declared(host.querySelector(selector)!, property).split(' | ').at(-1);

  async function mark(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(Mark);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('is two half discs in ink at rest, never the accent (logo direction D)', async () => {
    const host = await mark({});
    expect([
      host.querySelectorAll('path').length,
      host.querySelector('path')?.getAttribute('d'),
      host.querySelector('circle, rect'),
      paint(host, 'path', 'fill'),
    ]).toEqual([1, 'M1.5 10.75a6 6 0 0 1 12 0zM10.5 13.25a6 6 0 0 0 12 0z', null, 'var(--text)']);
  });

  it('has a quiet tone in --text3 (a failure, a missing page)', async () => {
    const host = await mark({ tone: 'quiet' });
    expect([host.classList.contains('quiet'), paint(host, 'path', 'fill')]).toEqual([
      true,
      'var(--text3)',
    ]);
  });

  it('has an ink tone for wilco as the actor of its own changes: a round face, like the people beside it', async () => {
    const host = await mark({ tone: 'ink', size: 22 });
    expect([
      host.classList.contains('ink'),
      host.classList.contains('quiet'),
      host.querySelector('svg')?.getAttribute('width'),
      host.querySelector('circle')?.getAttribute('r'),
      paint(host, 'circle', 'fill'),
      paint(host, 'path', 'fill'),
    ]).toEqual([true, false, '22', '12', 'var(--text)', 'var(--card)']);
  });

  it('in a lockup is cropped to its ink and sized by the lockup token, in em of the word beside it', async () => {
    const host = await mark({ lockup: true });
    const svg = host.querySelector('svg')!;
    expect([
      host.classList.contains('lockup'),
      svg.getAttribute('viewBox'),
      svg.getAttribute('width'),
      paint(host, 'svg', 'inline-size'),
    ]).toEqual([true, '1.5 4.75 21 14.5', null, 'var(--lockup-mark)']);
  });
});
