import { defineConfig } from 'vitest/config';

// Read by the unit-test builder (angular.json, test `runnerConfig: true`). Ceilings for a busy machine, not waits: a test still ends as soon as it is done. Vitest's defaults (5 s a test, 10 s a hook) failed passing tests on a machine with a load average around 40.
export default defineConfig({
  test: { testTimeout: 20_000, hookTimeout: 30_000 },
});
