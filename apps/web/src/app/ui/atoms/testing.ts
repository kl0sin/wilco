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
