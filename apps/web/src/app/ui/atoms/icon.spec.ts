import { TestBed } from '@angular/core/testing';
import { Icon, type IconName } from './icon';
import { TypeIcon } from './type-icon';

describe('Icon', () => {
  it.each([
    'chevron-down',
    'chevron-left',
    'chevron-right',
    'plus',
    'search',
    'check',
    'copy',
    'terminal',
    'eye',
    'eye-off',
    'pen',
    'clock',
    'lock',
    'people',
    'warning',
    'arrow-up',
    'arrow-down',
    'grip',
    'sliders',
    'archive',
    'fields',
    'arrow-right',
    'to-top',
    'to-bottom',
    'sprint',
    'backlog',
    'desktop',
    'globe',
    'code',
    'plug',
    'prompt',
    'download',
    'external',
    'key',
  ] as IconName[])(
    'draws %s in the colour around it, hidden from screen readers, 14 px unless told otherwise',
    async (name) => {
      const fixture = TestBed.createComponent(Icon);
      fixture.componentRef.setInput('name', name);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      const svg = host.querySelector('svg');
      expect([
        host.getAttribute('aria-hidden'),
        svg?.getAttribute('width'),
        svg?.getAttribute('stroke'),
        svg?.querySelectorAll('path, circle').length ? 'drawn' : 'empty',
      ]).toEqual(['true', '14', 'currentColor', 'drawn']);
      fixture.componentRef.setInput('size', 10);
      await fixture.whenStable();
      expect([svg?.getAttribute('width'), svg?.getAttribute('height')]).toEqual(['10', '10']);
    },
  );

  it('draws the chevrons on their 10 px grid and the rest on 14 px', async () => {
    const fixture = TestBed.createComponent(Icon);
    const grid = async (name: IconName) => {
      fixture.componentRef.setInput('name', name);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector('svg')?.getAttribute('viewBox');
    };
    expect([await grid('chevron-right'), await grid('chevron-down'), await grid('copy')]).toEqual([
      '0 0 10 10',
      '0 0 10 10',
      '0 0 14 14',
    ]);
  });

  it('draws the Ideas board’s glyph, a light bulb, on the shell’s 16 px grid, as the type icon draws it, unlike Connect’s beacon', async () => {
    const draw = async (name: 'idea' | 'beacon') => {
      const fixture = TestBed.createComponent(Icon);
      fixture.componentRef.setInput('name', name);
      await fixture.whenStable();
      return (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    };
    const svg = await draw('idea');
    const bulb = 'M6 11.5c0-1.7-2.5-2.6-2.5-5.5a4.5 4.5 0 0 1 9 0c0 2.9-2.5 3.8-2.5 5.5ZM6.5 14h3';
    expect([
      svg.getAttribute('viewBox'),
      svg.querySelectorAll('circle').length,
      [...svg.querySelectorAll('path')].map((path) => path.getAttribute('d')),
    ]).toEqual(['0 0 16 16', 0, [bulb]]);
    const typeIcon = TestBed.createComponent(TypeIcon);
    typeIcon.componentRef.setInput('icon', 'idea');
    typeIcon.componentRef.setInput('name', 'Idea');
    await typeIcon.whenStable();
    expect((typeIcon.nativeElement as HTMLElement).querySelector('path')?.getAttribute('d')).toBe(
      bulb,
    );
    const beacon = await draw('beacon');
    expect(beacon.innerHTML).not.toBe(svg.innerHTML);
  });
});
