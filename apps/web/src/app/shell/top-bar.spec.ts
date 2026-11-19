import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../theme/theme.service';
import { TopBar } from './top-bar';

describe('TopBar', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('shows the wordmark', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('wilco');
  });

  it('offers three themes with the current one checked', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const group = (fixture.nativeElement as HTMLElement).querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Theme');
    const radios = [...(group?.querySelectorAll('[role="radio"]') ?? [])];
    expect(radios.map((radio) => radio.textContent?.trim())).toEqual(['System', 'Light', 'Dark']);
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'false',
    ]);
  });

  it('changes the theme when a person picks one', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const dark = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]'),
    ][2];
    dark?.click();
    await fixture.whenStable();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(dark?.getAttribute('aria-checked')).toBe('true');
  });

  it('moves and selects with the arrow keys, wrapping around', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const [system, , dark] = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    system?.focus();
    system?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await fixture.whenStable();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(dark?.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(dark);
  });

  it('keeps one tab stop, on the checked radio', async () => {
    const fixture = TestBed.createComponent(TopBar);
    await fixture.whenStable();
    const radios = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role="radio"]'),
    ];
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
  });
});
