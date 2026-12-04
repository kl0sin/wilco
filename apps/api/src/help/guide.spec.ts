import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HELP_CATEGORIES, searchHelp } from '@wilco/contracts';
import { GUIDE_DIR, headingsOf, readGuide } from './guide.js';
import { withoutPictures } from '../mcp/help-tools.js';

const page = (title: string, body: string) =>
  `---\ntitle: ${title}\nsummary: What it does.\nfor: Project Admins.\nalso: one, two words\n---\n\n# ${title}\n\n${body}`;

describe('the guide', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'guide-'));
    for (const folder of ['plan', 'admin', 'self-host', 'images']) mkdirSync(join(dir, folder));
    writeFileSync(
      join(dir, 'README.md'),
      page('The guide', '- [Ship it](plan/ship-it.md)\n- [A first](plan/a-first.md)'),
    );
    writeFileSync(join(dir, 'PROPOSAL.md'), page('Proposal', 'Not shipped.'));
    writeFileSync(join(dir, 'plan', 'PROPOSAL.md'), page('Proposal', 'Not shipped.'));
    writeFileSync(
      join(dir, 'plan', 'ship-it.md'),
      page('Ship it', '## First\n\n```\n## not a heading\n```\n\n## Second **step**'),
    );
    writeFileSync(join(dir, 'plan', 'a-first.md'), page('A first', 'Text.'));
    writeFileSync(join(dir, 'plan', 'an-unlisted.md'), page('Unlisted', 'Text.'));
    writeFileSync(join(dir, 'plan', 'no-front-matter.md'), '# Loose\n');
    writeFileSync(join(dir, 'admin', 'add-a-field.md'), page('Add a field', 'Text.'));
    writeFileSync(join(dir, 'self-host', 'run-it.md'), page('Run it', 'Text.'));
    const png = Buffer.alloc(24);
    png.write('\x89PNG', 0, 'latin1');
    png.writeUInt32BE(1600, 16);
    png.writeUInt32BE(900, 20);
    writeFileSync(join(dir, 'images', 'a-shot.png'), png);
    writeFileSync(join(dir, 'images', 'notes.txt'), 'no');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('indexes the pages of the app’s categories from their front matter, by category in the home’s order, with their h2s', () => {
    const { index, docs } = readGuide(dir);
    expect(index.pages.map((p) => p.path)).toEqual([
      'plan/ship-it',
      'plan/a-first',
      'plan/an-unlisted',
      'admin/add-a-field',
    ]);
    expect(index.pages[0]).toEqual({
      path: 'plan/ship-it',
      category: 'plan',
      title: 'Ship it',
      summary: 'What it does.',
      for: 'Project Admins.',
      also: ['one', 'two words'],
      headings: ['First', 'Second step'],
    });
    expect(docs.get('plan/ship-it')?.markdown.startsWith('## First')).toBe(true);
  });

  it('knows the pictures by name and their size at half the pixels', () => {
    const { index, images } = readGuide(dir);
    expect(index.images).toEqual({ 'a-shot.png': [800, 450] });
    expect([...images.keys()]).toEqual(['a-shot.png']);
  });

  it('reads nothing from a folder that is not there', () => {
    expect(readGuide(join(dir, 'gone')).index).toEqual({ pages: [], images: {} });
  });

  it('reads every page and picture of the guide the repository ships', () => {
    const { index } = readGuide(GUIDE_DIR);
    const files = HELP_CATEGORIES.flatMap((category) =>
      readdirSync(join(GUIDE_DIR, category))
        .filter((name) => name.endsWith('.md'))
        .map((name) => `${category}/${name.slice(0, -3)}`),
    );
    expect(files.length).toBeGreaterThan(40);
    expect(index.pages.map((p) => p.path).sort()).toEqual(files.sort());
    expect(Object.keys(index.images).sort()).toEqual(
      readdirSync(join(GUIDE_DIR, 'images'))
        .filter((name) => name.endsWith('.png'))
        .sort(),
    );
  }, 20_000); // reads all 68 pictures' sizes: slow on a busy machine

  it.each([
    ['fix version', 'plan/plan-and-ship-a-release'],
    ['milestone', 'plan/plan-and-ship-a-release'],
    ['sprint', 'plan/plan-a-sprint'],
    ['webhook', 'admin/connect-github-and-environments'],
    ['token', 'assistants/connect-an-assistant'],
  ])('finds “%s” in the shipped guide by its pages’ also words', (query, path) => {
    const hits = searchHelp(readGuide(GUIDE_DIR).index.pages, query);
    expect(hits.slice(0, 2).map((hit) => hit.page.path)).toContain(path);
  });

  it('tells an assistant each picture by its words', () => {
    expect(withoutPictures('Look:\n\n![The Releases page.](../images/a.png)\n')).toBe(
      'Look:\n\n(Picture: The Releases page.)\n',
    );
    expect(headingsOf('## A\n### B\n## `C`')).toEqual(['A', 'C']);
  });
});
