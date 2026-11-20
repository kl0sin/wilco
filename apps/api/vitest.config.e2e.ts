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
    // Fits main.e2e-spec.ts, which spawns the built API and kills it after 15 seconds.
    testTimeout: 20_000,
  },
});
