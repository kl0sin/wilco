/** The holder a key belongs to: the nearest frame around `element` (`[data-key-holder]`, which a preview's issue sets on its host), or null for the page itself. */
const holderOf = (element: Element | null | undefined): Element | null =>
  element?.closest?.('[data-key-holder]') ?? null;

/** Whether a key press is a page's single-key shortcut (C opens New issue or puts focus in the Ideas adder, E edits the description, L links, A attaches): the bare letter, outside every field, menu, list and dialog (WCAG 2.2 SC 2.1.4: a single-key shortcut that a field never takes). `from`, the part asking: its key answers only in its own holder, the frame focus is in or, outside every frame, the page (issue preview design, call 36), so two instances of a part on one screen never both answer. */
export function opensOnKey(
  event: KeyboardEvent,
  openDialogs: number,
  letter = 'c',
  from?: Element,
): boolean {
  const target = event.target as Element | null;
  return (
    event.key.toLowerCase() === letter &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.repeat &&
    !event.defaultPrevented &&
    openDialogs === 0 &&
    !target?.closest?.(
      // A trigger that opens on a typed letter (the project switcher, a select) keeps its letters.
      'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], .cdk-overlay-container',
    ) &&
    (from === undefined || holderOf(target) === holderOf(from))
  );
}
