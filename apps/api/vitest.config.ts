import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // Ceilings for a busy machine, not waits, as the web's (apps/web/vitest-base.config.mts): a test still ends as soon as it is done. Vitest's 5 s failed a 40 ms test with a fake Jira (import/jira-site.spec.ts) while the whole suite ran beside other jobs.
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
