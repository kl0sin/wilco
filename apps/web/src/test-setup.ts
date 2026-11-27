import { afterEach, vi } from 'vitest';

/** Every spec file (angular.json, test `setupFiles`). Specs share their modules (the builder's isolate is false), so a clock one test faked must not run on into the next test or the next file. Everything still due on it runs out first, also what those timers start: a timer dropped there would leave its owner waiting for good (jsdom's frame timer, queued by a last render, and with it every later requestAnimationFrame). So a spec does not call vi.useRealTimers() itself: its own afterEach or finally runs before this one, restores the clock undrained and kills requestAnimationFrame for every later file in that worker. */
afterEach(async () => {
  if (!vi.isFakeTimers()) return;
  await vi.runAllTimersAsync();
  vi.useRealTimers();
});

/** vi.waitFor gives up after 1 s by default, which a busy machine overruns while the condition is on its way; 10 s is a ceiling, not a wait. A timeout a call passes still wins. The setup runs again for every file in the same worker, so the original is kept and wrapped once. */
const original: typeof vi.waitFor =
  (vi.waitFor as { original?: typeof vi.waitFor }).original ?? vi.waitFor;
const waitFor: typeof vi.waitFor = (callback, options) =>
  original(callback, typeof options === 'number' ? options : { timeout: 10_000, ...options });
vi.waitFor = Object.assign(waitFor, { original });
