import type { DestroyRef } from '@angular/core';

/** A dialog the command menu opened ignores the menu's Enter (design 2026-11-24, "A dialog the menu opens ignores its first Enter", plan decision 4): until the dialog is armed, a plain Enter (no Ctrl, Meta or Alt), repeated or not, and a repeated Mod+Enter (a key held since the menu) are stopped in the capture phase on `host`, so neither a field's own Enter handler nor the form's native submit sees it. Any other keydown, or a pointer press inside `host`, arms it; an Enter never does. Once armed it does nothing at all, and Mod+Enter always passes. */
export function holdMenuEnter(host: HTMLElement, destroyRef: DestroyRef): void {
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') return release();
    if ((event.ctrlKey || event.metaKey || event.altKey) && !event.repeat) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const release = () => {
    host.removeEventListener('keydown', key, true);
    host.removeEventListener('pointerdown', release, true);
  };
  host.addEventListener('keydown', key, true);
  host.addEventListener('pointerdown', release, true);
  destroyRef.onDestroy(release);
}
