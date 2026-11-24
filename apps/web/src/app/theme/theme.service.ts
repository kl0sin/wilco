import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'wilco.theme';
const CHOICES: readonly ThemeChoice[] = ['light', 'dark', 'system'];

/** The choices with their labels, in the order every theme control lists them: Light, Dark, Auto. The stored value of Auto stays `system`, as before the shell redesign. */
export function themeOptions(): readonly { value: ThemeChoice; label: string }[] {
  const labels: Record<ThemeChoice, string> = {
    light: $localize`Light`,
    dark: $localize`Dark`,
    system: $localize`Auto`,
  };
  return CHOICES.map((value) => ({ value, label: labels[value] }));
}

/** The circle of light (d-beacon-signal README, Theme): its length and curve; JavaScript runs it, so it reads no CSS token. */
const REVEAL = { duration: 560, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly root = this.document.documentElement;
  private readonly current = signal<ThemeChoice>(readStored());
  readonly choice = this.current.asReadonly();
  private readonly systemDark = signal(false);
  /** The theme on screen: the choice, or the system's under Auto. The sidebar's control shows the moon in light and the sun in dark. */
  readonly resolved = computed(() => {
    const choice = this.current();
    if (choice !== 'system') return choice;
    return this.systemDark() ? 'dark' : 'light';
  });

  constructor() {
    this.apply(this.current());
    const query = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)');
    if (!query) return;
    this.systemDark.set(query.matches);
    const changed = (event: MediaQueryListEvent) => this.systemDark.set(event.matches);
    query.addEventListener('change', changed);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', changed));
  }

  /** Applies and stores a choice. With `from`, a change of the theme on screen grows as a circle of the new theme from that control (a view transition of the type `theme`); without View Transitions, or under reduced motion, it swaps at once. */
  set(choice: ThemeChoice, from?: Element): void {
    const before = this.resolved();
    this.current.set(choice);
    store(choice);
    const start = this.document.startViewTransition?.bind(this.document);
    const still = this.document.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!from || !start || still || before === this.resolved()) {
      this.apply(choice);
      return;
    }
    const box = from.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const view = this.document.defaultView;
    const radius = Math.hypot(
      Math.max(x, (view?.innerWidth ?? 0) - x),
      Math.max(y, (view?.innerHeight ?? 0) - y),
    );
    const transition = start({ update: () => this.apply(choice), types: ['theme'] });
    transition.ready
      .then(() =>
        this.root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { ...REVEAL, pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => undefined);
  }

  private apply(choice: ThemeChoice): void {
    if (choice === 'system') this.root.removeAttribute('data-theme');
    else this.root.setAttribute('data-theme', choice);
  }
}

function store(choice: ThemeChoice): void {
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // Storage can be blocked (private mode, site settings); the choice then lasts for this visit only.
  }
}

function readStored(): ThemeChoice {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return CHOICES.find((choice) => choice === stored) ?? 'system';
  } catch {
    return 'system';
  }
}
