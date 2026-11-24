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

  /** A matchMedia that answers `dark` and `reduced` as given, and lets the spec change the system's scheme. */
  function stubMedia(dark: boolean, reduced = false) {
    const listeners: ((event: MediaQueryListEvent) => void)[] = [];
    vi.stubGlobal(
      'matchMedia',
      (query: string) =>
        ({
          matches: query.includes('color-scheme') ? dark : reduced,
          addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
            listeners.push(listener),
          removeEventListener: () => undefined,
        }) as unknown as MediaQueryList,
    );
    return (matches: boolean) =>
      listeners.forEach((listener) => listener({ matches } as MediaQueryListEvent));
  }

  describe('with a system scheme', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    it('resolves Auto to the system: dark on a dark system, and follows it when it changes', () => {
      const change = stubMedia(true);
      const theme = TestBed.inject(ThemeService);
      expect([theme.choice(), theme.resolved()]).toEqual(['system', 'dark']);
      change(false);
      expect(theme.resolved()).toBe('light');
      theme.set('dark');
      change(false);
      expect(theme.resolved()).toBe('dark');
    });

    it('runs the circle only with full motion, and swaps at once under reduced motion', () => {
      const start = vi.fn((options: { update: () => void }) => {
        options.update();
        return { ready: new Promise<void>(() => undefined) };
      });
      Object.defineProperty(document, 'startViewTransition', {
        configurable: true,
        value: start,
      });
      try {
        const button = document.createElement('button');
        stubMedia(false, true);
        TestBed.inject(ThemeService).set('dark', button);
        expect([
          start.mock.calls.length,
          document.documentElement.getAttribute('data-theme'),
        ]).toEqual([0, 'dark']);
        vi.unstubAllGlobals();
        TestBed.resetTestingModule();
        localStorage.clear();
        document.documentElement.removeAttribute('data-theme');
        stubMedia(false, false);
        TestBed.inject(ThemeService).set('dark', button);
        expect(start).toHaveBeenCalledWith(expect.objectContaining({ types: ['theme'] }));
        expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      } finally {
        delete (document as { startViewTransition?: unknown }).startViewTransition;
      }
    });
  });
});
