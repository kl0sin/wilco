import type { Injector } from '@angular/core';

/** Says `text` politely through CDK's LiveAnnouncer, loaded on first use: imported statically it pulls about 20 kB of CDK into the initial bundle for sentences that are only said now and then (a busy label after a wait, an error on a field that already has focus). Nothing is said when `stillWanted` turns false while the announcer loads (the wait ended, the part went away), and a chunk that cannot be loaded (after a redeploy) costs the words, nothing else. */
export async function announcePolitely(
  injector: Injector,
  text: string,
  stillWanted: () => boolean = () => true,
): Promise<void> {
  try {
    const { LiveAnnouncer } = await import('@angular/cdk/a11y');
    if (stillWanted()) await injector.get(LiveAnnouncer).announce(text, 'polite');
  } catch {
    // What is on screen still says it; the words are lost.
  }
}
