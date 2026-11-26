import type { BrowserContext, Page } from '@playwright/test';

/** Opens the backlog as One list in this page or context (epics plan Task 3.5): grouped by epic is the default in a project with an epic-level type, and the flows that call this are One list's. */
export async function oneList(target: Page | BrowserContext): Promise<void> {
  await target.addInitScript(() => {
    try {
      localStorage.setItem('wilco:backlog:view', 'one');
    } catch {
      // Storage blocked: the page shows its default.
    }
  });
}
