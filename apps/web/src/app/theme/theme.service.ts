import { DOCUMENT, Injectable, inject, signal } from '@angular/core';

export type ThemeChoice = 'system' | 'light' | 'dark';

const STORAGE_KEY = 'wilco.theme';
const CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

/** The choices with their labels, in the order every theme control lists them. */
export function themeOptions(): readonly { value: ThemeChoice; label: string }[] {
  const labels: Record<ThemeChoice, string> = {
    system: $localize`System`,
    light: $localize`Light`,
    dark: $localize`Dark`,
  };
  return CHOICES.map((value) => ({ value, label: labels[value] }));
}

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly current = signal<ThemeChoice>(readStored());
  readonly choice = this.current.asReadonly();

  constructor() {
    this.apply(this.current());
  }

  set(choice: ThemeChoice): void {
    this.current.set(choice);
    this.apply(choice);
    try {
      localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Storage can be blocked (private mode, site settings); the choice then lasts for this visit only.
    }
  }

  private apply(choice: ThemeChoice): void {
    if (choice === 'system') this.root.removeAttribute('data-theme');
    else this.root.setAttribute('data-theme', choice);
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
