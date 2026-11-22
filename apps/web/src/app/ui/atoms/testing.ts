/** For specs only: what the page's style sheets declare for an element, every matching rule's value joined by " | " in sheet order. jsdom computes neither animations nor SVG paint, so a spec of a look that lives in CSS reads the declaration instead. */
export const declared = (element: Element, property: string): string =>
  [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule)
    .filter((rule) => element.matches(rule.selectorText))
    .map((rule) => rule.style.getPropertyValue(property))
    .filter(Boolean)
    .join(' | ');
