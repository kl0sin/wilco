import { PROJECT_KEY } from '@wilco/contracts';

/** Initials of several words; of one word, its first letter and the consonants after it. Three characters at most. */
export function suggestKey(name: string): string | null {
  const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const [first] = words;
  if (first === undefined) return null;
  const letters =
    words.length > 1
      ? words.map((word) => word.charAt(0)).join('')
      : first.charAt(0) +
        first
          .slice(1)
          .replace(/[AEIOU]/g, '')
          .slice(0, 2);
  const key = letters.replace(/^[0-9]+/, '').slice(0, 10);
  return PROJECT_KEY.test(key) ? key : null;
}
