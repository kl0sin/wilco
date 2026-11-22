// The page-level samples at /styleguide/pages/:sample, one list for every styleguide spec (it mirrors SAMPLE_PAGES in apps/web/src/app/styleguide/styleguide-page.ts, which the e2e package cannot import).
export const SAMPLES = [
  'header',
  'loading',
  'failed',
  'retrying',
  'missing',
  'empty',
  'empty-member',
  'stage',
  'failed-framed',
  'missing-framed',
] as const;
