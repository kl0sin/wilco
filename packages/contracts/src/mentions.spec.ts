import { describe, expect, it } from 'vitest';
import { lowerMentionIds, mentionAt, mentionForm, mentionsIn, withMentions } from './mentions.js';
import { createCommentSchema, editCommentSchema } from './comments.js';
import { descriptionSchema } from './issues.js';

const ANNA = '019aa0c0-0000-7000-8000-00000000a001';
const PIOTR = '019aa0c0-0000-7000-8000-00000000b002';
const anna = mentionForm(ANNA, 'Anna K.');
const piotr = mentionForm(PIOTR, 'Piotr');

describe('mentionForm', () => {
  it('writes the reserved form, the label escaped', () => {
    expect(anna).toBe(`[@Anna K.](mention:user/${ANNA})`);
    expect(mentionForm(ANNA, 'A]n\\n[a')).toBe(`[@A\\]n\\\\n\\[a](mention:user/${ANNA})`);
  });
  it('reads back what it writes', () => {
    for (const label of ['Anna K.', 'A]n\\n[a', 'Ewa N. (Depot)', '*Maja*'])
      expect(mentionAt(mentionForm(ANNA, label))).toEqual({
        raw: mentionForm(ANNA, label),
        id: ANNA,
        label,
      });
  });
});

describe('lowerMentionIds', () => {
  const upper = ANNA.toUpperCase();
  it('stores a mention written with an upper-case id as the lower-case one, in prose only', () => {
    expect(
      lowerMentionIds(
        `Ask [@Anna K.](mention:user/${upper}) and \`[@Anna K.](mention:user/${upper})\``,
      ),
    ).toBe(`Ask [@Anna K.](mention:user/${ANNA}) and \`[@Anna K.](mention:user/${upper})\``);
    expect(mentionsIn(lowerMentionIds(`[@Anna K.](mention:user/${upper})`))).toEqual([ANNA]);
  });
  it('leaves every other text as it is', () => {
    const text = `[@Anna K.](mention:user/${ANNA}) and [Docs](https://example.com/${upper})`;
    expect(lowerMentionIds(text)).toBe(text);
  });
  it('is what a description, a new comment and an edit store', () => {
    const body = `[@Anna K.](mention:user/${upper})`;
    const stored = `[@Anna K.](mention:user/${ANNA})`;
    expect(descriptionSchema.parse(body)).toBe(stored);
    expect(createCommentSchema.parse({ body }).body).toBe(stored);
    expect(editCommentSchema.parse({ body, version: 1 }).body).toBe(stored);
  });
});

describe('mentionsIn', () => {
  it('finds each person once, in order, in prose, lists, tables, headings and quotes', () => {
    expect(mentionsIn(`${piotr} and ${anna}, then ${piotr} again`)).toEqual([PIOTR, ANNA]);
    expect(mentionsIn(`- an item ${anna}\n  - nested ${piotr}`)).toEqual([ANNA, PIOTR]);
    expect(mentionsIn(`| a | b |\n|---|---|\n| ${anna} | x |`)).toEqual([ANNA]);
    expect(mentionsIn(`## For ${anna}\n\n> asked by ${piotr}`)).toEqual([ANNA, PIOTR]);
    expect(mentionsIn(`*see ${anna}*`)).toEqual([ANNA]);
  });
  it('finds none in fenced code, indented code or a code span', () => {
    expect(mentionsIn('```\n' + anna + '\n```')).toEqual([]);
    expect(mentionsIn('~~~md\n' + anna + '\n~~~\n')).toEqual([]);
    expect(mentionsIn(`Text\n\n    ${anna}`)).toEqual([]);
    expect(mentionsIn(`- item\n\n      ${anna}`)).toEqual([]);
    expect(mentionsIn(`a \`${anna}\` b`)).toEqual([]);
    expect(mentionsIn(`a \`\`x ${anna} \`\` b`)).toEqual([]);
    expect(mentionsIn(`- item\n  \`\`\`\n  ${anna}\n  \`\`\``)).toEqual([]);
  });
  it('reads a line indented under a paragraph as the paragraph, and a lone backtick as text', () => {
    expect(mentionsIn(`Text\n    ${anna}`)).toEqual([ANNA]);
    expect(mentionsIn(`a \` b ${anna}`)).toEqual([ANNA]);
  });
  it('takes an escaped label and refuses an escaped bracket or an image', () => {
    expect(mentionsIn(mentionForm(ANNA, 'A]n\\a'))).toEqual([ANNA]);
    expect(mentionsIn(`\\${anna}`)).toEqual([]);
    expect(mentionsIn(`\\\\${anna}`)).toEqual([ANNA]);
    expect(mentionsIn(`!${anna}`)).toEqual([]);
  });
  it('refuses a malformed or upper-case uuid, an empty label and a label without @', () => {
    expect(mentionsIn('[@Anna](mention:user/019aa0c0-0000-7000-8000-00000000a00)')).toEqual([]);
    expect(mentionsIn(`[@Anna](mention:user/${ANNA.toUpperCase()})`)).toEqual([]);
    expect(mentionsIn(`[@](mention:user/${ANNA})`)).toEqual([]);
    expect(mentionsIn(`[Anna](mention:user/${ANNA})`)).toEqual([]);
    expect(mentionsIn(`[@Anna](mention:user/${ANNA} "title")`)).toEqual([]);
  });
  it('finds a mention inside link text, and none in a reference definition or an HTML block', () => {
    expect(mentionsIn(`[see ${anna}](https://example.com)`)).toEqual([ANNA]);
    expect(mentionsIn(`[ref]: https://example.com\n\n[x][ref] ${piotr}`)).toEqual([PIOTR]);
    expect(mentionsIn(`<div>\n${anna}\n</div>\n\n${piotr}`)).toEqual([PIOTR]);
    expect(mentionsIn(`<!--\n${anna}\n-->`)).toEqual([]);
    expect(mentionsIn(`<span title="${anna}">x</span>`)).toEqual([]);
    expect(mentionsIn(`[ref]: <https://example.com> "${anna}"\n\n[x][ref]`)).toEqual([]);
  });
  it('reads a mention whatever its label holds, and none in a link destination or title', () => {
    for (const label of [
      'a`b',
      'a <b> c',
      'see https://x.y',
      'a www.x.y',
      'a <!-- x',
      'a <https://x.y>',
    ])
      expect(mentionsIn(`${mentionForm(ANNA, label)} and \`c\` -->`)).toEqual([ANNA]);
    expect(mentionsIn(`[x](https://a.com/[@A](mention:user/${ANNA}))`)).toEqual([]);
    expect(mentionsIn(`[x](https://a.com "${anna}")`)).toEqual([]);
    expect(mentionsIn(`\\[x]([@A](mention:user/${ANNA}))`)).toEqual([ANNA]);
  });
});

describe('withMentions', () => {
  it('replaces each mention in prose and leaves code as it is', () => {
    const text = `Hi ${anna}, \`${piotr}\``;
    expect(withMentions(text, (_id, label) => `@${label}`)).toBe(`Hi @Anna K., \`${piotr}\``);
  });
});
