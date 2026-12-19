import { Component, computed, input } from '@angular/core';

/** The first letters of a name's first two words, upper case ("Harbor Systems" is HS, "Lena P." is LP); one letter where `one`. */
export function initials(name: string, one = false): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, one ? 1 : 2).map((word) => [...word][0]?.toUpperCase() ?? '');
  return letters.join('') || '?';
}

/** A name's possessive in English: "Harbor Systems’", "Northwind’s". */
export const possessive = (name: string): string =>
  /s$/i.test(name.trim()) ? `${name}’` : `${name}’s`;

/** The organisation's mark in the portal's header and on its sign-in pages (customer-service prototype): its initials in the display face, on ink. Decorative: the name beside it says who it is. */
@Component({
  selector: 'app-org-mark',
  host: { 'aria-hidden': 'true' },
  template: `{{ letters() }}`,
  styles: `
    :host {
      --org-mark: 30px;
      --org-mark-type: 17px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      inline-size: var(--org-mark);
      block-size: var(--org-mark);
      border-radius: var(--radius-sm);
      background: var(--ink);
      color: var(--on-ink);
      font-family: var(--font-display);
      font-weight: var(--fw-display);
      font-size: var(--org-mark-type);
      line-height: 1;
    }
  `,
})
export class OrgMark {
  readonly name = input.required<string>();
  protected readonly letters = computed(() => initials(this.name()));
}

/** A customer in their own portal: a plain disc with their initial, never orange (customer-service prototype, round 2). Decorative: the name beside it says who it is. */
@Component({
  selector: 'app-person-disc',
  host: { 'aria-hidden': 'true', '[style.--disc]': "size() + 'px'" },
  template: `{{ letter() }}`,
  styles: `
    :host {
      --disc-type: 11px;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      inline-size: var(--disc);
      block-size: var(--disc);
      border-radius: 50%;
      background: var(--lane);
      color: var(--text);
      font-family: var(--font-sans);
      font-size: var(--disc-type);
      font-weight: var(--fw-semibold);
      line-height: 1;
    }
  `,
})
export class PersonDisc {
  readonly name = input.required<string>();
  readonly size = input<20 | 24 | 28>(24);
  protected readonly letter = computed(() => initials(this.name(), true));
}
