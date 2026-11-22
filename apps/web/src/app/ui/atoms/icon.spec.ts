import { TestBed } from '@angular/core/testing';
import { Icon, type IconName } from './icon';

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
});
