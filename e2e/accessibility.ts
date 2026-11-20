import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Runs axe with WCAG 2.2 AA on the page as it is, in the light and the dark colour scheme. */
export async function checkAccessibility(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    // Controls fade their colours (--transition-colors) and list rows fade in (the stagger): read them once they have settled, not half way. Loops (a skeleton's shimmer, the sign-in backdrop) never finish and are left alone.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSTransition ||
              (animation instanceof CSSAnimation &&
                animation.effect?.getComputedTiming().iterations !== Infinity),
          )
          .map((animation) => animation.finished.catch(() => undefined)),
      ),
    );
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const found = violations.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    );
    expect(found, `${name} in ${colorScheme}`).toEqual([]);
  }
}
