import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();
  });

  it('follows the system until the person chooses', () => {
    const theme = TestBed.inject(ThemeService);
    expect(theme.choice()).toBe('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('applies and remembers a choice', () => {
    TestBed.inject(ThemeService).set('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('wilco.theme')).toBe('dark');
  });

  it('restores the choice on the next start', () => {
    localStorage.setItem('wilco.theme', 'light');
    const theme = TestBed.inject(ThemeService);
    expect(theme.choice()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('goes back to the system', () => {
    const theme = TestBed.inject(ThemeService);
    theme.set('dark');
    theme.set('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem('wilco.theme')).toBe('system');
  });

  it('ignores a stored value it does not know', () => {
    localStorage.setItem('wilco.theme', 'sepia');
    expect(TestBed.inject(ThemeService).choice()).toBe('system');
  });

  it('follows the system when reading storage throws', () => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(TestBed.inject(ThemeService).choice()).toBe('system');
    } finally {
      Storage.prototype.getItem = original;
    }
  });

  it('still works when storage throws', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      const theme = TestBed.inject(ThemeService);
      expect(() => theme.set('dark')).not.toThrow();
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
