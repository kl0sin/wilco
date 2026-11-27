import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Closes the pools of test/support/db.ts after each file.
    setupFiles: ['./test/support/setup.ts'],
    // The e2e files share one test database, so they run one at a time.
    fileParallelism: false,
    // Ceilings for a busy machine, not expected durations: quiet, a case takes well under a second and a fleet starts in about one. On 2026-11-26, with the load average near 40, a start-up hook passed 10 s, and a timed-out hook is not cancelled: it went on using wilco_test under the next file. main.e2e-spec.ts kills its child after 45 s, inside this limit. Hooks that need more set their own.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
