import type { Page } from '@playwright/test';

/** Animations that are still moving: running and longer than the 0.01 ms the reduced-motion tokens leave. Shared by the styleguide's motion checks and the flows' sign-in check, so both judge "nothing moves" alike. */
export const moving = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (animation) =>
          animation.playState === 'running' && Number(animation.effect?.getTiming().duration) > 1,
      )
      .map((animation) => (animation as CSSAnimation).animationName ?? 'transition'),
  );
