import { TestBed } from '@angular/core/testing';
import { Icon, type IconName } from './icon';

describe('Icon', () => {
  it.each(['chevron-down', 'chevron-left', 'plus', 'search'] as IconName[])(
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
});
