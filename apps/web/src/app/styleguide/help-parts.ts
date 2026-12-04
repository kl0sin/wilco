import { Component, computed } from '@angular/core';
import type { HelpPage } from '@wilco/contracts';
import { guideBlocks } from '../help/guide-blocks';
import { HelpArticle } from '../help/help-article';
import { HelpResults } from '../help/help-results';

const page = (path: string, title: string, summary: string, also: string[]): HelpPage => ({
  path,
  category: path.split('/')[0] as HelpPage['category'],
  title,
  summary,
  for: 'Everyone who signs in to wilco.',
  also,
  headings: [],
});
const PAGES: HelpPage[] = [
  page('start/keyboard-shortcuts', 'Keyboard shortcuts', 'Every key wilco answers to.', ['keys']),
  page('plan/plan-a-sprint', 'Plan a sprint', 'Start a sprint, fill it and end it.', ['sprint']),
  page(
    'plan/plan-and-ship-a-release',
    'Plan and ship a release',
    'Name the next release, put issues in it and ship it.',
    ['milestone', 'fix version'],
  ),
  page('admin/add-custom-fields', 'Add custom fields', 'Define a field for the organisation.', [
    'custom field',
  ]),
];

/** A picture the styleguide can show without the API: a light shot, as the guide's are. */
const SHOT =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="200"><rect width="640" height="200" fill="whitesmoke"/><rect x="24" y="24" width="400" height="56" rx="10" fill="white" stroke="gainsboro"/><rect x="24" y="104" width="400" height="56" rx="10" fill="white" stroke="gainsboro"/></svg>',
  );
const MARKDOWN = `A release is a set of issues that go out together, such as **1.1**.

![The Releases page of Dispatch, drawn plainly.](images/sample.png)

1. **Ship 1.1** ships the next release.
2. **Plan a later release** adds a release after it. See [Write the notes](#write-the-notes).

## Write the notes

- **Copy line for assistant** copies a line. See [Plan a sprint](plan-a-sprint.md).
- [Let Claude reach your wilco](../self-host/reach-from-the-internet.md), for Admins

| The row says | It means |
| --- | --- |
| planned | Someone put it here. |

\`\`\`sh
claude mcp add wilco --transport http https://wilco.example.com/mcp
\`\`\`
`;

/** Help's parts (help prototype, approved 2026-12-04; the page header's help button is on the header sample page): the help home's results browsing, searching, for an Admin and with nothing found; and a guide page's text with a picture, numbered steps, links, a table and a code block. Invented data only. */
@Component({
  selector: 'app-help-parts',
  imports: [HelpArticle, HelpResults],
  template: `
    <h3 i18n>Browsing, for a Member</h3>
    <app-help-results class="browse" [pages]="pages" [query]="''" [category]="'all'" />
    <h3 i18n>Searching “milestone”</h3>
    <app-help-results class="found" [pages]="pages" [query]="'milestone'" [category]="'all'" />
    <h3 i18n>Searching “custom field”, an Admin page</h3>
    <app-help-results class="admin" [pages]="pages" [query]="'custom field'" [category]="'all'" />
    <h3 i18n>Nothing found in Plan</h3>
    <app-help-results
      class="none"
      [pages]="pages"
      [query]="'export to excel'"
      [category]="'plan'"
    />
    <h3 i18n>A guide page’s text</h3>
    <app-help-article class="article" [blocks]="blocks()" [go]="go" />
  `,
  styles: `
    h3 {
      margin: var(--space-24) 0 var(--space-12);
    }
  `,
})
export class HelpParts {
  protected readonly pages = PAGES;
  protected readonly blocks = computed(() =>
    guideBlocks(MARKDOWN, 'plan/plan-and-ship-a-release', {}, (path) =>
      PAGES.some((each) => each.path === path),
    ).map((block) =>
      block.kind === 'figure' ? { ...block, src: SHOT, size: [640, 200] as const } : block,
    ),
  );
  protected readonly go = () => undefined;
}
