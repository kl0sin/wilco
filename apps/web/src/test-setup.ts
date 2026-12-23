import { afterEach, vi } from 'vitest';

/** Every spec file (angular.json, test `setupFiles`). Specs share their modules (the builder's isolate is false), so a clock one test faked must not run on into the next test or the next file. Everything still due on it runs out first, also what those timers start: a timer dropped there would leave its owner waiting for good (jsdom's frame timer, queued by a last render, and with it every later requestAnimationFrame). So only this afterEach restores the clock. A spec's own vi.useRealTimers() would restore it undrained, as its afterEach or finally runs before this one: here it leaves the clock as it is, and the test fails once the clock is drained. vi.useFakeTimers() while the fake clock has something due would drop that too, so it throws. Such a drop killed requestAnimationFrame for every later file in that worker, and a later test that fakes only setTimeout then waited 20 s for a render that never came (token-form.spec, 2026-12-22). The originals are kept and wrapped once, as the setup runs again for every file in the same worker. */
const restore: typeof vi.useRealTimers =
  (vi.useRealTimers as { original?: typeof vi.useRealTimers }).original ?? vi.useRealTimers;
const fake: typeof vi.useFakeTimers =
  (vi.useFakeTimers as { original?: typeof vi.useFakeTimers }).original ?? vi.useFakeTimers;
let restored = false;
vi.useRealTimers = Object.assign(
  () => {
    restored = true;
    return vi;
  },
  { original: restore },
);
vi.useFakeTimers = Object.assign(
  (config?: Parameters<typeof vi.useFakeTimers>[0]) => {
    if (vi.isFakeTimers() && vi.getTimerCount() > 0)
      throw new Error(
        'The clock is fake already: faking it again would drop what is due on it (src/test-setup.ts).',
      );
    return fake.call(vi, config);
  },
  { original: fake },
);
afterEach(async () => {
  if (vi.isFakeTimers()) {
    await vi.runAllTimersAsync();
    restore.call(vi);
  }
  if (!restored) return;
  restored = false;
  throw new Error(
    'A spec does not restore the clock: src/test-setup.ts does, after running out what is due.',
  );
});

/** vi.waitFor gives up after 1 s by default, which a busy machine overruns while the condition is on its way; 10 s is a ceiling, not a wait. A timeout a call passes still wins. The setup runs again for every file in the same worker, so the original is kept and wrapped once. */
const original: typeof vi.waitFor =
  (vi.waitFor as { original?: typeof vi.waitFor }).original ?? vi.waitFor;
const waitFor: typeof vi.waitFor = (callback, options) =>
  original(callback, typeof options === 'number' ? options : { timeout: 10_000, ...options });
vi.waitFor = Object.assign(waitFor, { original });
