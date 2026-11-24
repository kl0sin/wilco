import type { Injector } from '@angular/core';
import { menuLoading, setMenuLoading } from '../commands/menu-loading';
import { ToastService } from '../toasts/toast.service';
import { ON_MAC } from '../ui/atoms/shortcut';

/** The menu's lazy chunk; it fails in a stale tab after a redeploy or offline. An object, so a spec can stand in for it. */
export const menuChunk = { load: () => import('./command-menu') };

/** A pane of the overlay container with content: a dialog or popover is open. A pane emptied by a close may stay in the container, so the test is a pane with a child. */
const OVERLAY_OPEN = '.cdk-overlay-container .cdk-overlay-pane:not(:empty)';

const LOAD_FAILED = $localize`Search could not be loaded. Reload the page and try again.`;

/** The open menu's handle. Its type comes through the dynamic import: a static one, even of a type, would close an import cycle (the menu reads the sidebar's workspace links). */
type CommandMenuHandle = ReturnType<Awaited<ReturnType<typeof menuChunk.load>>['open']>;
let handle: CommandMenuHandle | null = null;

/** Whether the menu is open, and whether it waits (its chunk is loading, or a commit waits for its answer): the launcher's own flag, so neither the toggle nor the wait depends on the DOM. */
export function commandMenu(): { open: boolean; waiting: boolean } {
  return {
    open: menuLoading() || handle !== null,
    waiting: menuLoading() || (handle?.waiting() ?? false),
  };
}

/** What Mod+K means now (design 2026-11-24, "Opening and closing"), or null for any other key. A repeated chord never acts, so a held one cannot toggle the menu; with the menu open the chord closes it, unless it waits; otherwise it opens unless the key was handled already (the description editor's Link) or another overlay has content. */
export function menuKey(
  event: KeyboardEvent,
  menu: { open: boolean; waiting: boolean },
  doc: Document,
  mac = ON_MAC,
): 'open' | 'close' | null {
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (event.key.toLowerCase() !== 'k' || !mod || event.altKey || event.shiftKey) return null;
  if (event.repeat || event.isComposing) return null;
  if (menu.open) return menu.waiting ? null : 'close';
  if (event.defaultPrevented) return null;
  if (doc.querySelector(OVERLAY_OPEN)) return null;
  return 'open';
}

/** Loads the chunk on first use and opens the menu, which gives focus back to `returnTo` on a plain close; a failed load says so in a toast. Does nothing while the menu is open or loading, and does not open when another overlay opened while the chunk loaded (a C typed right after Mod+K opens New issue): the menu never opens over another overlay. */
export async function openCommandMenu(
  injector: Injector,
  returnTo: HTMLElement | null,
): Promise<void> {
  if (menuLoading() || handle) return;
  setMenuLoading(true);
  let chunk: Awaited<ReturnType<typeof menuChunk.load>>;
  try {
    chunk = await menuChunk.load();
  } catch {
    injector.get(ToastService).show(LOAD_FAILED);
    return;
  } finally {
    setMenuLoading(false);
  }
  if (document.querySelector(OVERLAY_OPEN)) return;
  const opened = chunk.open(injector, returnTo);
  handle = opened;
  void opened.closed.then(() => {
    if (handle === opened) handle = null;
  });
}

/** Closes the open menu (a plain close). */
export function closeCommandMenu(): void {
  handle?.close();
}

/** Starts loading the chunk early (pointerenter or focus on the field or the narrow button). */
export function preloadCommandMenu(): void {
  menuChunk.load().catch(() => undefined);
}
