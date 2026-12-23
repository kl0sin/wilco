import { vi } from 'vitest';

/** The style rules of a list of rules: those at its top level, or with `media` those inside an `@media` or `@container` rule whose condition says it. */
const rulesOf = (rules: CSSRuleList, media?: string): CSSStyleRule[] =>
  [...rules].flatMap((rule) => {
    if (rule instanceof CSSStyleRule) return media === undefined ? [rule] : [];
    if (media !== undefined && 'conditionText' in rule && 'cssRules' in rule)
      return (rule as CSSConditionRule).conditionText.includes(media)
        ? rulesOf((rule as CSSConditionRule).cssRules)
        : [];
    return [];
  });

/** For specs only: what the page's style sheets declare for an element, every matching rule's value joined by " | " in sheet order; with `media`, only the rules under that `@media` (or `@container`) condition. jsdom computes neither animations nor SVG paint, so a spec of a look that lives in CSS reads the declaration instead. */
export const declared = (element: Element, property: string, media?: string): string =>
  [...document.styleSheets]
    .flatMap((sheet) => rulesOf(sheet.cssRules, media))
    .filter((rule) => element.matches(rule.selectorText))
    .map((rule) => rule.style.getPropertyValue(property))
    .filter(Boolean)
    .join(' | ');

/** For specs only: fakes the clock from now on and answers a step that renders, lets `ms` of the product's time pass (its timers run, each in order) and renders again, so a test waits for a delay exactly instead of sleeping for it on a machine that may be slow. Call it after the first `whenStable()`: the zoneless scheduler's own timer would never run before it. A timer the product set before on the real clock still goes when the product clears it. A second render in the same test keeps the clock the first one faked while something is due on it, as faking it again would drop that. The test setup takes the real clock back after each test. */
export function fakeClock(fixture: { detectChanges(): void }): (ms: number) => Promise<void> {
  if (!vi.isFakeTimers() || vi.getTimerCount() === 0)
    vi.useFakeTimers({ shouldClearNativeTimers: true });
  return async (ms) => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(ms);
    fixture.detectChanges();
  };
}

/** For specs only: a page's view transition still running (`document.activeViewTransition`), so a spec can see a dialog's open end it (`openDialog`). Call `end` in a `finally`. */
export function runningTransition(): { skipTransition: ReturnType<typeof vi.fn>; end: () => void } {
  const skipTransition = vi.fn();
  Object.defineProperty(document, 'activeViewTransition', {
    configurable: true,
    get: () => ({ skipTransition }),
  });
  return {
    skipTransition,
    end: () => delete (document as { activeViewTransition?: unknown }).activeViewTransition,
  };
}
