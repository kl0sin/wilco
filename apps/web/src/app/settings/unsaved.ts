import { DestroyRef, inject, type Signal } from '@angular/core';
import type { ConfirmDialog } from '../ui/molecules/confirm-dialog';

/** A section with a draft the save bar keeps (General, Workflow, Code and environments): the route's `canDeactivate` (in `app.routes.ts`) calls its `canLeave`. */
export interface HasDraft {
  dirty(): boolean;
  canLeave(): boolean | Promise<boolean>;
}

/** Leaving a section with unsaved changes asks first (plan M7 decision 31, settings-general frame 18): a link in the nav or the top bar, or the browser's back. True at once when nothing is unsaved, and while the section's own Save is on its way: the changes are being kept, and a refusal is said in a toast wherever the person went. */
export const askToLeave = (
  dialog: ConfirmDialog,
  dirty: boolean,
  saving: boolean,
): boolean | Promise<boolean> =>
  !dirty ||
  saving ||
  dialog.confirm({
    heading: $localize`Leave without saving?`,
    body: $localize`Your changes to these settings are not saved.`,
    action: $localize`Leave`,
    tone: 'danger',
    cancel: $localize`Stay`,
  });

/** While `dirty`, closing or reloading the tab asks the browser's own question; the listener goes with the page. Call it in an injection context. */
export function warnBeforeUnload(dirty: Signal<boolean>): void {
  const warn = (event: BeforeUnloadEvent) => {
    if (!dirty()) return;
    event.preventDefault();
    // Older browsers ask only when a return value is set.
    event.returnValue = '';
  };
  window.addEventListener('beforeunload', warn);
  inject(DestroyRef).onDestroy(() => window.removeEventListener('beforeunload', warn));
}
