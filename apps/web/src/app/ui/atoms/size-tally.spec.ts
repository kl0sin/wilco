import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SizeTally as Counts } from '@wilco/contracts';
import { SizeTally } from './size-tally';

const ZERO: Counts = { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 };

@Component({
  imports: [SizeTally],
  template: `<app-size-tally [tally]="tally()" />`,
})
class Host {
  readonly tally = signal<Counts>({ ...ZERO, S: 4, M: 3, L: 2, none: 2 });
}

describe('SizeTally', () => {
  async function render() {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const tally = () => el.querySelector('app-size-tally') as HTMLElement;
    const shown = () =>
      [...tally().querySelectorAll('.item')].map((item) =>
        (item.textContent ?? '').replace(/\s+/g, ' ').trim(),
      );
    const set = async (counts: Partial<Counts>) => {
      fixture.componentInstance.tally.set({ ...ZERO, ...counts });
      await fixture.whenStable();
    };
    return { tally, shown, set };
  }

  it('shows each size with a count above zero, in size order, then no size', async () => {
    const { shown, set } = await render();
    expect(shown()).toEqual(['S 4', 'M 3', 'L 2', 'No size 2']);
    await set({ XL: 1, XS: 5 });
    expect(shown()).toEqual(['XS 5', 'XL 1']);
  });

  it('shows a tally of one size only, and of no size only', async () => {
    const { shown, set } = await render();
    await set({ M: 1 });
    expect(shown()).toEqual(['M 1']);
    await set({ none: 7 });
    expect(shown()).toEqual(['No size 7']);
  });

  it('shows nothing, and is no image, when the sprint has no issues', async () => {
    const { tally, set } = await render();
    await set({});
    expect(tally().textContent?.trim()).toBe('');
    expect(tally().getAttribute('role')).toBeNull();
    expect(tally().getAttribute('aria-label')).toBeNull();
  });

  it('reads as one phrase to a screen reader, with the sizes in words', async () => {
    const { tally, set } = await render();
    expect(tally().getAttribute('role')).toBe('img');
    expect(tally().getAttribute('aria-label')).toBe('Sizes: small 4, medium 3, large 2, no size 2');
    await set({ XS: 1, XL: 2 });
    expect(tally().getAttribute('aria-label')).toBe('Sizes: extra small 1, extra large 2');
    await set({ none: 1 });
    expect(tally().getAttribute('aria-label')).toBe('Sizes: no size 1');
  });

  it('never sums: no element holds the total', async () => {
    const { tally } = await render();
    const texts = [...tally().querySelectorAll('*')].map((node) => node.textContent?.trim());
    expect(texts).not.toContain('11');
    expect(tally().getAttribute('aria-label')).not.toContain('11');
  });
});
