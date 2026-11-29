import { inPreviewDialog } from './preview-ref';

/** The holder a key belongs to: the outermost frame around `element` (`[data-key-holder]`, which a preview's frame and the issue in it set), so the frame's head and surface share the keys of the issue inside; null for the page itself. */
const holderOf = (element: Element | null | undefined): Element | null => {
  let holder = element?.closest?.('[data-key-holder]') ?? null;
  for (let up = holder?.parentElement?.closest('[data-key-holder]'); up;) {
    holder = up;
    up = up.parentElement?.closest('[data-key-holder]');
  }
  return holder;
};

/** Whether a key press is a page's single-key shortcut (C opens New issue or puts focus in the Ideas adder, E edits the description, L links, A attaches): the bare letter, outside every field, menu, list and dialog (WCAG 2.2 SC 2.1.4: a single-key shortcut that a field never takes). `from`, the part asking: its key answers only in its own holder, the frame focus is in or, outside every frame, the page (issue preview design, call 36), so two instances of a part on one screen never both answer. */
export function opensOnKey(
  event: KeyboardEvent,
  openDialogs: number,
  letter = 'c',
  from?: Element,
): boolean {
  const target = event.target as Element | null;
  // A part of the board's modal, asked with focus inside it (call 36): the modal is not a dialog to its own parts.
  const own = from !== undefined && inPreviewDialog(from) && inPreviewDialog(target);
  if (own) openDialogs -= 1;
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
      own
        ? 'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"]'
        : 'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], .cdk-overlay-container',
    ) &&
    (from === undefined || holderOf(target) === holderOf(from))
  );
}
