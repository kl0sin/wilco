import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../theme/theme.service';
import { Styleguide } from './styleguide';

async function render() {
  const fixture = TestBed.createComponent(Styleguide);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('Styleguide', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
  });

  it('has exactly one h1, and the host class the production build is checked for', async () => {
    const { el } = await render();
    expect([...el.querySelectorAll('h1')].map((h) => h.textContent?.trim())).toEqual([
      'Styleguide',
    ]);
    expect(el.classList).toContain('wl-styleguide');
  });

  it('shows every status glyph with its name, the unknown token as to do', async () => {
    const { el } = await render();
    const glyphs = [...el.querySelectorAll('app-status-glyph svg')].map((svg) =>
      svg.getAttribute('data-glyph'),
    );
    expect(glyphs).toEqual([
      'st-todo',
      'st-reopened',
      'st-progress',
      'st-review',
      'st-readyqa',
      'st-inqa',
      'st-done',
      'st-closed',
      'st-todo',
    ]);
  });

  it('shows the type icons, the priorities in both forms, every size, keys and the four faces', async () => {
    const { el } = await render();
    const named = (selector: string) =>
      [...el.querySelectorAll(selector)].map((node) => node.getAttribute('aria-label'));
    expect(named('app-type-icon [role="img"]')).toEqual(['Task', 'Bug', 'Epic', 'Story']);
    expect(named('app-priority-glyph svg[aria-label]')).toEqual([
      'Highest priority',
      'High priority',
    ]);
    expect(el.querySelectorAll('app-priority-glyph svg[aria-hidden="true"]').length).toBe(5);
    expect(named('app-size-chip [role="img"]')).toEqual([
      'Size XS',
      'Size S',
      'Size M',
      'Size L',
      'Size XL',
    ]);
    expect([...el.querySelectorAll('app-issue-key')].map((key) => key.textContent)).toEqual([
      'FLT-449',
      'FLEETOPS10-1234',
    ]);
    const faces = [...el.querySelectorAll('app-face')];
    expect(faces.map((face) => face.querySelector('svg')?.getAttribute('data-face'))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(faces.slice(0, 4).map((face) => face.getAttribute('aria-label'))).toEqual([
      'Tom R.',
      'Piotr',
      'Anna K.',
      'Jan S.',
    ]);
  });

  it('switches the theme through the theme service', async () => {
    const { fixture, el } = await render();
    const dark = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
      (radio) => radio.closest('label')?.textContent?.trim() === 'Dark',
    );
    dark?.click();
    await fixture.whenStable();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
