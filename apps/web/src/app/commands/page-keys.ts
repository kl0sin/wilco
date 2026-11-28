/** Whether a key press is a page's single-key shortcut (C opens New issue or puts focus in the Ideas adder, E edits the description): the bare letter, outside every field, menu, list and dialog (WCAG 2.2 SC 2.1.4: a single-key shortcut that a field never takes). */
export function opensOnKey(event: KeyboardEvent, openDialogs: number, letter = 'c'): boolean {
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
    )
  );
}
