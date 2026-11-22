import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { Size, SizeTally as Counts } from '@wilco/contracts';
import { SizeChip } from './size-chip';

const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];

/** Each size in the words of a sentence ("Sizes: small 2, medium 3"), lower case on their own (not `SIZE_NAMES` lowered, which would break a language whose nouns keep their capital). */
const SIZE_WORDS: Readonly<Record<Size, string>> = {
  XS: $localize`extra small`,
  S: $localize`small`,
  M: $localize`medium`,
  L: $localize`large`,
  XL: $localize`extra large`,
};

/** How many of a sprint's issues have each size (sprint frame 02, plan decision 25): each size with a count above zero as its chip and the count in mono, in size order, then "No size" and its count; nothing at all when every count is zero. Counts bounded by one sprint, never a sum and never points. One image named in words ("Sizes: small 2, medium 3, no size 1": mockups report C2-I7). No motion. */
@Component({
  selector: 'app-size-tally',
  imports: [SizeChip],
  host: { '[attr.role]': "name() ? 'img' : null", '[attr.aria-label]': 'name()' },
  template: `
    @for (item of sized(); track item.size) {
      <span class="item"
        ><app-size-chip [size]="item.size" plain />&ngsp;<span class="count">{{
          item.count
        }}</span></span
      >
    }
    @if (tally().none > 0) {
      <span class="item"
        ><span class="none" i18n>No size</span>&ngsp;<span class="count">{{
          tally().none
        }}</span></span
      >
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-14);
      min-inline-size: 0;
    }
    :host:empty {
      display: none;
    }
    .item {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      white-space: nowrap;
    }
    .count {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
      line-height: var(--lh-mono-sm);
      font-weight: var(--fw-semibold);
      font-variant-numeric: tabular-nums;
      color: var(--text);
    }
    .none {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
  `,
})
export class SizeTally {
  readonly tally = input.required<Counts>();
  private readonly locale = inject(LOCALE_ID);
  protected readonly sized = computed(() =>
    SIZES.filter((size) => this.tally()[size] > 0).map((size) => ({
      size,
      count: this.tally()[size],
    })),
  );
  /** Null when there is nothing to name, so the empty tally is no image. */
  protected readonly name = computed(() => {
    const parts = this.sized().map(
      ({ size, count }) => $localize`${SIZE_WORDS[size]}:size: ${count}:count:`,
    );
    const none = this.tally().none;
    if (none > 0) parts.push($localize`no size ${none}:count:`);
    if (parts.length === 0) return null;
    const list = new Intl.ListFormat(this.locale, { style: 'short', type: 'unit' }).format(parts);
    return $localize`Sizes: ${list}:list:`;
  });
}
