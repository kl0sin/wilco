/** Puts focus on the first h1 inside `root` (made focusable from script only), or, for a section inside a page (the settings' sections), on its page's h1, or on `root` itself when there is none: where a screen reader should start after the page changed under it. The app uses it after a navigation (without a scroll, `options`, on a new page it put at its top), `Retry` after a Try again. In its own file, so the eager App does not bring `Retry` into the initial bundle. */
export function focusHeading(root: HTMLElement, options?: FocusOptions): void {
  const target =
    root.querySelector<HTMLElement>('h1') ??
    root.closest('app-page')?.querySelector<HTMLElement>('h1') ??
    root;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus(options);
}
