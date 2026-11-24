/** Whether the keyboard has ⌘ for the main modifier (Apple), read once. */
export const ON_MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const SHOWN: Record<string, [mac: string, other: string]> = {
  Mod: ['⌘', 'Ctrl'],
  Alt: ['⌥', 'Alt'],
  Shift: ['⇧', 'Shift'],
  Enter: ['↵', '↵'],
};
const NAMED: Record<string, [mac: string, other: string]> = {
  Mod: ['Meta', 'Control'],
};

/** A shortcut written as `Mod Shift S` (Mod is ⌘ on a Mac and Ctrl elsewhere): the key caps to draw, in this platform's words. */
export function shortcutCaps(keys: string, mac = ON_MAC): string[] {
  return keys.split(' ').map((key) => SHOWN[key]?.[mac ? 0 : 1] ?? key);
}

/** The same shortcut as `aria-keyshortcuts` reads it (`Meta+Shift+S`). */
export function shortcutAria(keys: string, mac = ON_MAC): string {
  return keys
    .split(' ')
    .map((key) => NAMED[key]?.[mac ? 0 : 1] ?? key)
    .join('+');
}
