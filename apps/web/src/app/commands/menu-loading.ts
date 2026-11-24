let loading = false;

/** Whether the command menu's chunk is loading after Mod+K or a click: the menu is on its way though no overlay shows it yet, so a page's dialog (New issue on C) does not open under or over it. The shell's launcher sets it. */
export function menuLoading(): boolean {
  return loading;
}

export function setMenuLoading(now: boolean): void {
  loading = now;
}
