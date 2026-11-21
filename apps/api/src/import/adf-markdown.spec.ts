import { FLEET } from '../../test/support/fake-jira.js';
import { adfToMarkdown } from './adf-markdown.js';

type Node = Record<string, unknown>;
const doc = (...content: Node[]): Node => ({ type: 'doc', version: 1, content });
const p = (...content: Node[]): Node => ({ type: 'paragraph', content });
const t = (text: string, ...marks: (string | Node)[]): Node => ({
  type: 'text',
  text,
  ...(marks.length > 0
    ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) }
    : {}),
});
const md = (...content: Node[]) => adfToMarkdown(doc(...content)).markdown;
const item = (...content: Node[]): Node => ({ type: 'listItem', content });
const cell = (type: string, text: string, attrs: Node = {}): Node => ({
  type,
  attrs,
  content: [p(t(text))],
});

describe('adfToMarkdown', () => {
  it.each<[string, Node[], string]>([
    ['a paragraph, blank line between blocks', [p(t('one')), p(t('two'))], 'one\n\ntwo'],
    [
      'headings 1 to 6',
      [1, 2, 6].map((level) => ({ type: 'heading', attrs: { level }, content: [t('Why')] })),
      '# Why\n\n## Why\n\n###### Why',
    ],
    [
      'strong, em, strike, code',
      [
        p(
          t('a', 'strong'),
          t(' '),
          t('b', 'em'),
          t(' '),
          t('c', 'strike'),
          t(' '),
          t('d()', 'code'),
        ),
      ],
      '**a** _b_ ~~c~~ `d()`',
    ],
    [
      'a link, outermost',
      [
        p(
          t('notes', 'strong', {
            type: 'link',
            attrs: { href: 'https://docs.example.net/harbour' },
          }),
        ),
      ],
      '[**notes**](https://docs.example.net/harbour)',
    ],
    ['code drops the other marks and escapes nothing', [p(t('a*b', 'code', 'strong'))], '`a*b`'],
    [
      'marks without Markdown keep their text',
      [
        p(
          t(
            'x',
            'underline',
            { type: 'textColor', attrs: { color: '#ff0000' } },
            { type: 'subsup', attrs: { type: 'sub' } },
          ),
        ),
      ],
      'x',
    ],
    [
      'Markdown characters in text are escaped',
      [p(t('a*b_c [d] <e> `f` \\g'))],
      'a\\*b\\_c \\[d\\] \\<e\\> \\`f\\` \\\\g',
    ],
    ['a hard break', [p(t('one'), { type: 'hardBreak' }, t('two'))], 'one\\\ntwo'],
    [
      'a mention, with and without @',
      [
        p({ type: 'mention', attrs: { id: '712020:x', text: '@Jan S.' } }, t(' '), {
          type: 'mention',
          attrs: { id: '712020:y', text: 'Tom R.' },
        }),
      ],
      '@Jan S. @Tom R.',
    ],
    [
      'an emoji, its character or its short name',
      [
        p(
          { type: 'emoji', attrs: { shortName: ':ship:', text: '🚢' } },
          { type: 'emoji', attrs: { shortName: ':anchor:' } },
        ),
      ],
      '🚢:anchor:',
    ],
    [
      'an inline card with and without a url',
      [
        p(
          { type: 'inlineCard', attrs: { url: 'https://jira.example.net/browse/HRB-12' } },
          t(' '),
          { type: 'inlineCard', attrs: { data: {} } },
        ),
      ],
      '<https://jira.example.net/browse/HRB-12> [link]',
    ],
    [
      'block and embed cards',
      [
        { type: 'blockCard', attrs: { url: 'https://docs.example.net/a' } },
        { type: 'embedCard', attrs: { url: 'https://docs.example.net/b' } },
      ],
      '<https://docs.example.net/a>\n\n<https://docs.example.net/b>',
    ],
    [
      'a status',
      [p({ type: 'status', attrs: { text: 'IN REVIEW', color: 'blue' } })],
      '`IN REVIEW`',
    ],
    ['a date', [p({ type: 'date', attrs: { timestamp: '1772668800000' } })], '2026-03-05'],
    [
      'a nested bullet list',
      [
        {
          type: 'bulletList',
          content: [
            item(p(t('a'))),
            item(p(t('b')), { type: 'bulletList', content: [item(p(t('c')))] }),
          ],
        },
      ],
      '- a\n- b\n  - c',
    ],
    [
      'an ordered list from its order',
      [{ type: 'orderedList', attrs: { order: 3 }, content: [item(p(t('a'))), item(p(t('b')))] }],
      '3. a\n4. b',
    ],
    [
      'a code block with its language',
      [
        {
          type: 'codeBlock',
          attrs: { language: 'typescript' },
          content: [t('const a = 1;\nconst b = a * 2;')],
        },
      ],
      '```typescript\nconst a = 1;\nconst b = a * 2;\n```',
    ],
    ['a code block without a language', [{ type: 'codeBlock', content: [t('x')] }], '```\nx\n```'],
    [
      'a blockquote of two paragraphs',
      [{ type: 'blockquote', content: [p(t('one')), p(t('two'))] }],
      '> one\n>\n> two',
    ],
    ['a rule', [p(t('a')), { type: 'rule' }, p(t('b'))], 'a\n\n---\n\nb'],
    [
      'panels with their label',
      [
        { type: 'panel', attrs: { panelType: 'warning' }, content: [p(t('Mind the rate.'))] },
        { type: 'panel', attrs: { panelType: 'custom' }, content: [p(t('x'))] },
      ],
      '> **Warning:** Mind the rate.\n\n> **Note:** x',
    ],
    [
      'a table, first row as header, pipes escaped, colspan padded',
      [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [cell('tableHeader', 'Port'), cell('tableHeader', 'Interval')],
            },
            { type: 'tableRow', content: [cell('tableCell', 'North | South', { colspan: 2 })] },
          ],
        },
      ],
      '| Port | Interval |\n| --- | --- |\n| North \\| South |  |',
    ],
    [
      'a table whose first row has plain cells',
      [
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [cell('tableCell', 'a')] },
            { type: 'tableRow', content: [cell('tableCell', 'b')] },
          ],
        },
      ],
      '| a |\n| --- |\n| b |',
    ],
    [
      'media: files as attachments, external as images',
      [
        {
          type: 'mediaSingle',
          content: [{ type: 'media', attrs: { type: 'file', id: 'f1', alt: 'berths.png' } }],
        },
        {
          type: 'mediaGroup',
          content: [
            { type: 'media', attrs: { type: 'file', id: 'f2' } },
            {
              type: 'media',
              attrs: { type: 'external', url: 'https://docs.example.net/b.png', alt: 'map' },
            },
          ],
        },
        p(t('see '), { type: 'mediaInline', attrs: { type: 'file', id: 'f3' } }),
      ],
      '[attachment: berths.png]\n\n[attachment: f2] ![map](https://docs.example.net/b.png)\n\nsee [attachment: f3]',
    ],
    [
      'a task list',
      [
        {
          type: 'taskList',
          content: [
            { type: 'taskItem', attrs: { state: 'DONE' }, content: [t('agree')] },
            { type: 'taskItem', attrs: { state: 'TODO' }, content: [t('alert')] },
          ],
        },
      ],
      '- [x] agree\n- [ ] alert',
    ],
    [
      'a decision list',
      [
        {
          type: 'decisionList',
          content: [{ type: 'decisionItem', attrs: { state: 'DECIDED' }, content: [t('poll')] }],
        },
      ],
      '- poll',
    ],
    [
      'an expand and a nested expand',
      [
        { type: 'expand', attrs: { title: 'Raw' }, content: [p(t('a'))] },
        { type: 'nestedExpand', attrs: { title: 'More' }, content: [p(t('b'))] },
      ],
      '**Raw**\n\na\n\n**More**\n\nb',
    ],
    [
      'extensions and layouts keep their content',
      [
        { type: 'bodiedExtension', attrs: { extensionKey: 'x' }, content: [p(t('inside'))] },
        {
          type: 'layoutSection',
          content: [
            { type: 'layoutColumn', content: [p(t('left'))] },
            { type: 'layoutColumn', content: [p(t('right'))] },
          ],
        },
        { type: 'extension', attrs: { extensionKey: 'toc' } },
        p(t('a'), { type: 'inlineExtension', attrs: { extensionKey: 'x', text: 'inline' } }),
      ],
      'inside\n\nleft\n\nright\n\na',
    ],
    [
      'emphasis with outer spaces keeps them outside',
      [p(t('Berth times are '), t('often stale ', 'strong'), t('today'), t(' ', 'em'), t('end'))],
      'Berth times are **often stale** today end',
    ],
    [
      'adjacent runs with equal marks merged',
      [p(t('a', 'strong'), t('b', 'strong'), t('c', 'em'))],
      '**ab**_c_',
    ],
    [
      'code with backticks inside, and a fence inside a code block',
      [
        p(t('a`b', 'code'), t(' '), t('`x', 'code')),
        { type: 'codeBlock', content: [t('```\nx\n```')] },
      ],
      '``a`b`` `` `x ``\n\n````\n```\nx\n```\n````',
    ],
    [
      'line starts that Markdown would read as structure',
      [
        p(t('# not a heading')),
        p(t('- not a list')),
        p(t('1. not a list')),
        p(t('~~not struck~~')),
      ],
      '\\# not a heading\n\n\\- not a list\n\n1\\. not a list\n\n\\~\\~not struck\\~\\~',
    ],
    [
      'a table cell holding two paragraphs, a list and a hard break, in one line',
      [
        {
          type: 'table',
          content: [
            { type: 'tableRow', content: [cell('tableHeader', 'Note')] },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: {},
                  content: [
                    p(t('a'), { type: 'hardBreak' }, t('b')),
                    p(t('c')),
                    { type: 'bulletList', content: [item(p(t('d'))), item(p(t('e')))] },
                  ],
                },
              ],
            },
          ],
        },
      ],
      '| Note |\n| --- |\n| a b c - d - e |',
    ],
    [
      'media of type link, sync blocks, a mention without text',
      [
        { type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'link', id: 'l1' } }] },
        { type: 'syncBlock', attrs: { resourceId: 'r' }, content: [p(t('synced'))] },
        { type: 'bodiedSyncBlock', attrs: { resourceId: 'r' }, content: [p(t('bodied'))] },
        p({ type: 'mention', attrs: { id: '712020:z' } }),
      ],
      '[attachment: l1]\n\nsynced\n\nbodied\n\n@unknown',
    ],
    [
      'background colour, border and block marks keep their text',
      [
        {
          ...p(
            t(
              'x',
              { type: 'backgroundColor', attrs: { color: '#ffff00' } },
              { type: 'border', attrs: { size: 1, color: '#000' } },
            ),
          ),
          marks: [{ type: 'alignment', attrs: { align: 'center' } }],
        },
      ],
      'x',
    ],
  ])('renders %s', (_name, content, expected) => {
    expect(md(...content)).toBe(expected);
  });

  it('renders an unknown node as its text, and names it', () => {
    expect(
      adfToMarkdown(
        doc(
          p(t('before')),
          { type: 'futureWidget', content: [{ type: 'whatever', content: [t('kept as text')] }] },
          p(t('after')),
        ),
      ),
    ).toEqual({
      markdown: 'before\n\nkept as text\n\nafter',
      unknownNodes: ['futureWidget'],
    });
  });

  it('escapes the text of an unknown node inside a paragraph once', () => {
    expect(adfToMarkdown(doc(p(t('a '), { type: 'futureInline', content: [t('*b*')] })))).toEqual({
      markdown: 'a \\*b\\*',
      unknownNodes: ['futureInline'],
    });
  });

  it('escapes the ordered list marker with a parenthesis at the start of a line', () => {
    expect(md(p(t('1) not a list')), p(t('a'), { type: 'hardBreak' }, t('2) nor this')))).toBe(
      '1\\) not a list\n\na\\\n2\\) nor this',
    );
  });

  it('labels a panel of a type named like an Object property as a note', () => {
    expect(md({ type: 'panel', attrs: { panelType: 'constructor' }, content: [p(t('x'))] })).toBe(
      '> **Note:** x',
    );
  });

  it('handles huge runs of backticks, cells and whitespace without throwing or stalling', () => {
    const ticks = '` '.repeat(200_000);
    expect(() => md({ type: 'codeBlock', content: [t(ticks)] }, p(t(ticks, 'code')))).not.toThrow();
    const wide = {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: Array.from({ length: 200_000 }, () => cell('tableCell', 'a')),
        },
      ],
    };
    expect(() => md(wide)).not.toThrow();
    const started = Date.now();
    const spaces = ' '.repeat(200_000);
    expect(md(p(t(`x${spaces}x`, 'strong')))).toBe(`**x${spaces}x**`);
    md({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [{ type: 'tableCell', content: [p(t(`a${spaces}`)), p(t('b'))] }],
        },
      ],
    });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('stops at a million characters of Markdown whatever the shape, and says so once', () => {
    const row = (cells: number, colspan: number): Node => ({
      type: 'tableRow',
      content: Array.from({ length: cells }, () => ({
        type: 'tableCell',
        attrs: { colspan },
        content: [],
      })),
    });
    const empty: Node = { type: 'tableRow', content: [] };
    const table = (rows: Node[]): Node => ({ type: 'table', content: rows });
    let quoted: Node = p(t('\n'.repeat(5_000_000)));
    for (let i = 0; i < 97; i++) quoted = { type: 'blockquote', content: [quoted] };
    const shapes: [string, Node][] = [
      ['colspan, 300 rows', doc(table([row(1000, 1000), ...Array<Node>(300).fill(empty)]))],
      ['colspan, 100 rows', doc(table([row(1000, 1000), ...Array<Node>(100).fill(empty)]))],
      ['wide, 1.5M rows', doc(table([row(1000, 1), ...Array<Node>(1_500_000).fill(empty)]))],
      ['newlines in quotes', doc(quoted)],
      [
        'many tables side by side',
        doc(...Array<Node>(1000).fill(table([row(100, 10), ...Array<Node>(100).fill(empty)]))),
      ],
      ['a long text', doc(p(t('x'.repeat(3_000_000))))],
      [
        'tables in a media group',
        doc({
          type: 'mediaGroup',
          content: Array<Node>(600).fill(table([row(1, 1000), ...Array<Node>(300).fill(empty)])),
        }),
      ],
    ];
    const started = Date.now();
    for (const [name, adf] of shapes) {
      const result = adfToMarkdown(adf);
      expect(result.markdown.length, name).toBeLessThanOrEqual(1_000_000);
      expect(result.unknownNodes, name).toEqual(['too_long']);
    }
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('never cuts a description that fits', () => {
    const text = 'x'.repeat(999_000);
    expect(adfToMarkdown(doc(p(t(text))))).toEqual({ markdown: text, unknownNodes: [] });
  });

  it('never throws on what is not ADF', () => {
    for (const value of [
      null,
      undefined,
      'text',
      42,
      [],
      { type: 'doc' },
      { type: 'doc', content: 'x' },
      { content: [{}] },
    ])
      expect(() => adfToMarkdown(value)).not.toThrow();
    expect(adfToMarkdown(null)).toEqual({ markdown: '', unknownNodes: [] });
  });

  it('never throws on a date that is not one', () => {
    for (const timestamp of ['x', '1e20', '', 'NaN'])
      expect(md(p({ type: 'date', attrs: { timestamp } }))).toBe(timestamp); // the raw text
  });

  it('stops at 100 levels of nesting instead of exhausting the stack', () => {
    let deep: Node = t('bottom');
    for (let i = 0; i < 100_000; i++) deep = { type: 'blockquote', content: [deep] };
    const result = adfToMarkdown(doc(p(t('top')), deep));
    expect(result.unknownNodes).toEqual(['too_deep']);
    expect(result.markdown.startsWith('top')).toBe(true);
    expect(result.markdown).not.toContain('bottom');
  });
});

describe('adfToMarkdown on the fixture', () => {
  it('renders the description of FLT-7 as a whole', () => {
    const issue = FLEET.issues.find((i) => i.key === 'FLT-7');
    expect(adfToMarkdown(issue?.fields.description)).toEqual({
      markdown: FLT_7_MARKDOWN,
      unknownNodes: [],
    });
  });
});

const FLT_7_MARKDOWN = [
  '## Why',
  'Berth times in Fleet are **often stale** because the _nightly_ job uses `pollHarbour()`. See the [Harbour API notes](https://docs.example.net/harbour-api) and drop the ~~CSV export~~.\\\nAsked by @Jan S. 🚢 in <https://jira.example.net/browse/HRB-12>, currently `IN REVIEW`, due 2026-03-05.',
  '- Poll every 15 minutes\n- Keep the last good schedule\n  - for at most 2 hours',
  '1. Add the job\n2. Remove the nightly export',
  '```typescript\nconst every = 15 * 60_000;\nsetInterval(syncBerths, every);\n```',
  '> **Warning:** Harbour rate-limits clients above 10 requests a minute.',
  '> Stale berths cost us a slot last week. (Piotr)',
  '| **Port** | **Interval** |\n| --- | --- |\n| North quay | 15 min |',
  '---',
  '[attachment: berth-schedule.png]',
  '[attachment: 6e1d0c3a-0000-4000-8000-0000000000bb]',
  '- [x] Agree interval with Harbour\n- [ ] Alert when sync fails twice',
  '**Raw sample**',
  'berth=N3 eta=09:40',
].join('\n\n');
