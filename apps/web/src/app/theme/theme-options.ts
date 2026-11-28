import { CHOICES, type ThemeChoice } from './theme.service';

/** The choices with their labels, in the order every theme control lists them: Light, Dark, Auto. The stored value of Auto stays `system`, as before the shell redesign. */
export function themeOptions(): readonly { value: ThemeChoice; label: string }[] {
  const labels: Record<ThemeChoice, string> = {
    light: $localize`Light`,
    dark: $localize`Dark`,
    system: $localize`Auto`,
  };
  return CHOICES.map((value) => ({ value, label: labels[value] }));
}
