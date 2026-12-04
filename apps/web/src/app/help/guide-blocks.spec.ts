import { guideBlocks, guideHref, slug } from './guide-blocks';

const known = (path: string) =>
  path === 'plan/plan-a-sprint' || path === 'assistants/connect-an-assistant';
const blocks = (markdown: string) =>
  guideBlocks(markdown, 'plan/plan-and-ship-a-release', { 'a-shot.png': [800, 450] }, known);

describe('guideBlocks', () => {
  it('gives headings GitHub’s ids, leaves out the title, and keeps the rest as HTML', () => {
    expect(blocks('# Title\n\n## Write the **release** notes\n\n### Then\n\nText.')).toEqual([
      { kind: 'heading', depth: 2, id: 'write-the-release-notes', text: 'Write the release notes' },
      { kind: 'heading', depth: 3, id: 'then', text: 'Then' },
      { kind: 'html', html: '<p>Text.</p>\n' },
    ]);
    expect(slug('Connect Claude, or another assistant?')).toBe(
      'connect-claude-or-another-assistant',
    );
  });

  it('makes a picture alone in its paragraph a figure from the API, with its size', () => {
    expect(blocks('![The page.](../images/a-shot.png)')).toEqual([
      { kind: 'figure', src: '/api/v1/help/images/a-shot.png', alt: 'The page.', size: [800, 450] },
    ]);
  });

  it('draws a code block as the app’s, and says which is a terminal', () => {
    expect(blocks('```sh\nclaude mcp add wilco\n```')).toEqual([
      { kind: 'code', code: 'claude mcp add wilco', shell: true },
    ]);
  });

  it('draws a list whose steps hold a code block item by item, so the code block is the app’s', () => {
    expect(
      blocks('1. Open a terminal.\n\n   ```sh\n   claude mcp add wilco\n   ```\n\n2. Type /mcp.'),
    ).toEqual([
      {
        kind: 'list',
        ordered: true,
        start: 1,
        items: [
          [
            { kind: 'html', html: '<p>Open a terminal.</p>\n' },
            { kind: 'code', code: 'claude mcp add wilco', shell: true },
          ],
          [{ kind: 'html', html: '<p>Type /mcp.</p>\n' }],
        ],
      },
    ]);
  });

  it('links the guide’s own pages in the app, keeps a page not written yet as words, and says where a self-host page lives', () => {
    const [list] = blocks(
      '- [Plan a sprint](plan-a-sprint.md)\n- [Connect](../assistants/connect-an-assistant.md#use-a-token)\n- [Epics](group-work-into-epics.md)\n- [Reach it](../self-host/reach-from-the-internet.md)\n- [Notes](#write-the-notes)\n- [Site](https://example.com)',
    );
    const html = list?.kind === 'html' ? list.html : '';
    expect(html).toContain('<a href="/help/plan/plan-a-sprint">Plan a sprint</a>');
    expect(html).toContain(
      '<a href="/help/assistants/connect-an-assistant#use-a-token">Connect</a>',
    );
    expect(html).toContain('<li>Epics</li>');
    expect(html).toContain(
      'Reach it <span class="out">(in the self-host guide, outside the app)</span>',
    );
    expect(html).toContain('<a href="#write-the-notes">Notes</a>');
    expect(html).toContain('<a href="https://example.com" rel="noreferrer">Site</a>');
  });

  it('keeps raw HTML as text, and a table in a box that scrolls', () => {
    const [raw] = blocks('<script>alert(1)</script>');
    expect(raw).toEqual({ kind: 'html', html: '&lt;script&gt;alert(1)&lt;/script&gt;' });
    const [table] = blocks('| A | B |\n| --- | --- |\n| 1 | 2 |');
    expect(
      table?.kind === 'html' && table.html.startsWith('<div class="table" tabindex="0"><table>'),
    ).toBe(true);
    expect(guideHref('../x/y/z.md', 'plan/a')).toBeNull();
  });
});
