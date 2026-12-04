import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { getHelpPageInput, type HelpPage, searchHelp, searchHelpInput } from './help.js';

const page = (path: string, more: Partial<HelpPage>): HelpPage => ({
  path,
  category: path.split('/')[0] as HelpPage['category'],
  title: '',
  summary: '',
  for: 'Everyone who signs in to wilco.',
  also: [],
  headings: [],
  ...more,
});
const PAGES = [
  page('start/words-wilco-uses', {
    title: 'Words wilco uses',
    summary: 'A short glossary.',
    also: ['glossary', 'Jira', 'fix version'],
  }),
  page('plan/plan-and-ship-a-release', {
    title: 'Plan and ship a release',
    summary: 'Name the next release, give it a target date and ship it.',
    also: ['version', 'fix version', 'milestone', 'release notes'],
    headings: ['How an issue gets into a release', 'Write the release notes'],
  }),
  page('plan/plan-a-sprint', {
    title: 'Plan a sprint',
    summary: 'Start a sprint and end it.',
    also: ['sprint', 'iteration'],
  }),
  page('admin/add-custom-fields', {
    title: 'Add custom fields',
    summary: 'Define a field for the organisation.',
    also: ['custom field', 'property'],
  }),
];
const paths = (query: string, category?: HelpPage['category']) =>
  searchHelp(PAGES, query, category).map((hit) => hit.page.path);

describe('searchHelp', () => {
  it('needs every word somewhere, and ranks the title above the also words, the headings and the summary', () => {
    expect(paths('plan')).toEqual(['plan/plan-and-ship-a-release', 'plan/plan-a-sprint']);
    expect(paths('plan custom')).toEqual([]);
    expect(paths('target')).toEqual(['plan/plan-and-ship-a-release']);
  });

  it('strips short endings and leaves out the small words of a question', () => {
    expect(paths('how do I ship releases')).toEqual(['plan/plan-and-ship-a-release']);
    expect(paths('shipping')).toEqual(['plan/plan-and-ship-a-release']);
    // Stemmed first, then the small words: "what's" is "what".
    expect(paths('what’s a sprint')).toEqual(['plan/plan-a-sprint']);
  });

  it('drops one-letter words and counts a repeated word once', () => {
    expect(paths('plan x')).toEqual(paths('plan'));
    const score = (query: string) => searchHelp(PAGES, query)[0]?.score;
    expect(score('ship ship release releases')).toBe(score('ship release'));
  });

  it('says which also word matched when the title does not show it', () => {
    const [hit] = searchHelp(PAGES, 'milestone');
    expect(hit).toMatchObject({
      page: { path: 'plan/plan-and-ship-a-release' },
      matched: 'milestone',
    });
    expect(searchHelp(PAGES, 'sprint')[0]?.matched).toBeNull();
  });

  it('adds the whole phrase, and keeps the guide’s category order on a tie', () => {
    expect(paths('fix version')).toEqual([
      'start/words-wilco-uses',
      'plan/plan-and-ship-a-release',
    ]);
    expect(paths('release notes')[0]).toBe('plan/plan-and-ship-a-release');
  });

  it('narrows to one category, and finds Admin pages for everyone', () => {
    expect(paths('fix version', 'plan')).toEqual(['plan/plan-and-ship-a-release']);
    expect(paths('custom field')).toEqual(['admin/add-custom-fields']);
    expect(paths('the')).toEqual([]);
  });

  it('takes a path of a folder and a file name only', () => {
    expect(z.safeParse(getHelpPageInput, { path: 'plan/plan-and-ship-a-release' }).success).toBe(
      true,
    );
    for (const path of ['../etc/passwd', 'plan/../x', 'plan/x.md', 'images/a.png', 'plan'])
      expect(z.safeParse(getHelpPageInput, { path }).success).toBe(false);
    expect(z.safeParse(searchHelpInput, { query: '  ' }).success).toBe(false);
  });
});
