import { describe, expect, it } from 'vitest';
import {
  createIssueSchema,
  createProjectSchema,
  transitionIssueSchema,
  updateIssueSchema,
} from './index.js';

const STATUS = '019aa0c0-0000-7000-8000-000000000001';

// PostgreSQL stores neither U+0000 nor a lone UTF-16 surrogate, so every free-text field refuses both with the same code.
describe('free text', () => {
  const codes = (result: { success: boolean; error?: { issues: { code: string }[] } }) =>
    result.success ? [] : (result.error?.issues.map((issue) => issue.code) ?? []);
  const cases: [string, (text: string) => unknown][] = [
    ['an issue title', (text) => createIssueSchema.safeParse({ title: text })],
    ['a description', (text) => createIssueSchema.safeParse({ title: 'x', description: text })],
    ['a label', (text) => updateIssueSchema.safeParse({ version: 1, labels: [text] })],
    [
      'a note',
      (text) => transitionIssueSchema.safeParse({ version: 1, toStatusId: STATUS, note: text }),
    ],
    [
      'a project name',
      (text) => createProjectSchema.safeParse({ key: 'FLT', name: text, template: 'simple' }),
    ],
    [
      'a project description',
      (text) =>
        createProjectSchema.safeParse({
          key: 'FLT',
          name: 'Fleet',
          template: 'simple',
          description: text,
        }),
    ],
  ];
  it.each(cases)('refuses U+0000 and lone surrogates in %s', (_, parse) => {
    for (const text of ['a\u0000b', 'a\uD800', '\uDFFFb', 'a\uD83D'])
      expect(codes(parse(text) as never), JSON.stringify(text)).toEqual(['invalid_format']);
  });
  it.each(cases)('keeps emoji and other paired surrogates in %s', (_, parse) => {
    expect(codes(parse('Fleet 😀 𝔽') as never)).toEqual([]);
  });
});
