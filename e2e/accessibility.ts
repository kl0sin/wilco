import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Runs axe with WCAG 2.2 AA on the page as it is, in the light and the dark colour scheme. */
export async function checkAccessibility(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    // Controls fade their colours (--transition-colors), list rows fade in (the stagger) and live reads slide and fade rows (element.animate, live/flip.ts): read them once they have settled, not half way. Loops (a skeleton's shimmer, the sign-in backdrop) never finish and are left alone.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSTransition ||
              animation.effect?.getComputedTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const { violations: all } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    // The @ picker's list scrolls by ↑ ↓ from the text it serves (aria-activedescendant) and is never a Tab stop: axe exempts such a list only under a combobox, which a multiline text cannot be. Only this rule, only that list.
    const violations = [];
    for (const violation of all) {
      if (violation.id === 'scrollable-region-focusable') {
        const inPicker = await page.evaluate(
          (targets) =>
            targets.map(
              (target) => !!document.querySelector(target)?.closest('.wl-mention-picker'),
            ),
          violation.nodes.map((node) => String(node.target[0])),
        );
        violation.nodes = violation.nodes.filter((_, at) => !inPicker[at]);
        if (!violation.nodes.length) continue;
      }
      violations.push(violation);
    }
    const found = violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    );
    expect(found, `${name} in ${colorScheme}`).toEqual([]);
  }
}
