// The page-level samples at /styleguide/pages/:sample, one list for every styleguide spec (it mirrors SAMPLE_PAGES in apps/web/src/app/styleguide/styleguide-page.ts, which the e2e package cannot import).
export const SAMPLES = [
  'header',
  'loading',
  'failed',
  'retrying',
  'missing',
  'empty',
  'empty-member',
  'empty-filtered',
  'stage',
  'failed-framed',
  'missing-framed',
] as const;

// The styleguide's categories, each a page at /styleguide/<category>, with the headings of the sections it draws in their order (it mirrors CATEGORIES in apps/web/src/app/styleguide/styleguide.ts and the cases of styleguide.html). Together they are every section of the one long page the styleguide was until 2026-12-02, each on exactly one page.
export const CATEGORIES = {
  foundations: [
    'Glyphs',
    'Value labels and face looks',
    'Project list atoms',
    'Customer requests',
    'Motion',
  ],
  'buttons-and-fields': ['Buttons and links', 'Fields', 'New project parts'],
  'layout-and-shell': ['Page layout', 'Shell'],
  controls: ['Shared controls', 'People and filter controls', 'Property selects', 'Command menu'],
  settings: [
    'Settings controls',
    'Configuration parts',
    "A project's own Ideas in Settings",
    'Customer Service',
    'Deleted issues',
  ],
  issue: ['Issue parts', "A customer's request", 'Links between issues', 'Files', 'Issue preview'],
  backlog: ['Planning', 'Saved views'],
  board: ['Board', 'Epics'],
  ideas: [
    'Ideas: health and scale',
    'Ideas: the row',
    'Ideas: the composer',
    'Ideas: filters',
    'Ideas: view',
  ],
  'for-you': ['For you: the desk', 'For you: the strip'],
  code: ['Code'],
  connect: ['Connect your assistant'],
  help: ['Help'],
  support: ['Support portal'],
} as const;

export type Category = keyof typeof CATEGORIES;
