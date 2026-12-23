import { describe, expect, it, vi } from 'vitest';
import { resolveMentions } from './mentions.js';

const TOM = { id: '0193b2c4-0000-7000-8000-000000000001', name: 'Tom R.' };
const TOMK = { id: '0193b2c4-0000-7000-8000-000000000002', name: 'Tom K.' };
const PIOTR = { id: '0193b2c4-0000-7000-8000-000000000003', name: 'Piotr' };
const PIOTR2 = { id: '0193b2c4-0000-7000-8000-000000000004', name: 'Piotr' };
const ODD = { id: '0193b2c4-0000-7000-8000-000000000005', name: 'Ewa [ops]' };
const link = (who: { id: string; name: string }, label = who.name) =>
  `[@${label}](mention:user/${who.id})`;

// The people who can read the project, as find_users answers part of a name or a whole email.
const readers = [TOM, TOMK, PIOTR, ODD];
const finder = (people = readers) =>
  vi.fn(async (query: string) =>
    query.includes('@')
      ? query === 'tom@example.com'
        ? [TOM]
        : []
      : people.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())),
  );

describe('resolveMentions', () => {
  it('turns a whole name or an email after @ into a mention, any case, the longest name first', async () => {
    const find = finder();
    const { body, unresolved } = await resolveMentions(
      '@tom r. and @Piotr, please look. (@Tom K.) Mail @tom@example.com.',
      find,
    );
    expect(body).toBe(
      `${link(TOM)} and ${link(PIOTR)}, please look. (${link(TOMK)}) Mail ${link(TOM)}.`,
    );
    expect(unresolved).toEqual([]);
    // One look-up per first word or email.
    expect(find.mock.calls.map(([query]) => query)).toEqual(['tom', 'piotr', 'tom@example.com']);
  });

  it('says which @ names no one, or more than one person, and changes nothing there', async () => {
    const { body, unresolved } = await resolveMentions(
      '@Tomasz and @Tom, ask @Piotr',
      finder([TOM, TOMK, PIOTR, PIOTR2]),
    );
    expect(body).toBe('@Tomasz and @Tom, ask @Piotr');
    expect(unresolved).toEqual([
      { said: '@Tomasz', people: [] },
      { said: '@Tom', people: [] },
      { said: '@Piotr', people: [PIOTR, PIOTR2] },
    ]);
  });

  it('leaves code, email addresses, links, a lone @ and mentions already written alone', async () => {
    const find = finder();
    const text = [
      'Mail jan@example.com or see https://example.com/@tom, meet @ 5.',
      `Already ${link(TOM)}.`,
      'Use `@Tom R.` in code, and ``@Piotr`` too.',
      '```ts',
      '@Piotr',
      '```',
      '    @Tom R. in an indented block',
    ].join('\n');
    expect(await resolveMentions(text, find)).toEqual({ body: text, unresolved: [] });
    expect(find).not.toHaveBeenCalled();
  });

  it('leaves an @ inside a code span alone, also after a space (minors line 305)', async () => {
    const find = finder();
    const text = 'Run `npm i @types/node` and `ping @Tom R.` first.';
    expect(await resolveMentions(text, find)).toEqual({ body: text, unresolved: [] });
    expect(find).not.toHaveBeenCalled();
  });

  it('takes the longest name the words start with: Tom R., not Tom beside him (minors line 305)', async () => {
    const TOM_ALONE = { id: '0193b2c4-0000-7000-8000-000000000006', name: 'Tom' };
    const { body, unresolved } = await resolveMentions(
      '@Tom R. and @Tom, please look.',
      finder([TOM_ALONE, TOM]),
    );
    expect(body).toBe(`${link(TOM)} and ${link(TOM_ALONE)}, please look.`);
    expect(unresolved).toEqual([]);
  });

  it('reads a name before ’s, and an @ in emphasis or quotes', async () => {
    const { body, unresolved } = await resolveMentions(
      '@Piotr’s branch, @piotr\'s too, **@Tom R.** and "@Piotr"',
      finder(),
    );
    expect(body).toBe(
      `${link(PIOTR)}’s branch, ${link(PIOTR)}'s too, **${link(TOM)}** and "${link(PIOTR)}"`,
    );
    expect(unresolved).toEqual([]);
  });

  it('never reads a name before a hyphen: @tom-r is not Tom, @jan-s is not Jan', async () => {
    const TOM_ALONE = { id: '0193b2c4-0000-7000-8000-000000000006', name: 'Tom' };
    const JAN = { id: '0193b2c4-0000-7000-8000-000000000007', name: 'Jan' };
    const text = 'Thanks @tom-r and @jan-s';
    const { body, unresolved } = await resolveMentions(text, finder([TOM_ALONE, TOM, JAN]));
    expect(body).toBe(text);
    expect(unresolved).toEqual([
      { said: '@tom-r', people: [] },
      { said: '@jan-s', people: [] },
    ]);
  });

  it('escapes brackets in the name it writes', async () => {
    const { body } = await resolveMentions('Ask @Ewa [ops] first', finder());
    expect(body).toBe(`Ask ${link(ODD, 'Ewa \\[ops\\]')} first`);
  });
});
