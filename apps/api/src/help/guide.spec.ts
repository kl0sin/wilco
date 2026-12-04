import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GUIDE_DIR, headingsOf, readGuide } from './guide.js';
import { withoutPictures } from '../mcp/help-tools.js';

const page = (title: string, body: string) =>
  `---\ntitle: ${title}\nsummary: What it does.\nfor: Project Admins.\nalso: one, two words\n---\n\n# ${title}\n\n${body}`;

describe('the guide', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'guide-'));
    for (const folder of ['plan', 'admin', 'self-host', 'images']) mkdirSync(join(dir, folder));
    writeFileSync(join(dir, 'README.md'), page('The guide', 'Start here.'));
    writeFileSync(join(dir, 'PROPOSAL.md'), page('Proposal', 'Not shipped.'));
    writeFileSync(join(dir, 'plan', 'PROPOSAL.md'), page('Proposal', 'Not shipped.'));
    writeFileSync(
      join(dir, 'plan', 'ship-it.md'),
      page('Ship it', '## First\n\n```\n## not a heading\n```\n\n## Second **step**'),
    );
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

  it('indexes the pages of the app’s categories from their front matter, by category, with their h2s', () => {
    const { index, docs } = readGuide(dir);
    expect(index.pages.map((p) => p.path)).toEqual(['plan/ship-it', 'admin/add-a-field']);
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

  it('reads the guide the repository ships', () => {
    const { index } = readGuide(GUIDE_DIR);
    expect(index.pages.map((p) => p.path)).toEqual(
      expect.arrayContaining(['plan/plan-and-ship-a-release', 'assistants/connect-an-assistant']),
    );
    expect(index.images['release-releases-page.png']).toBeDefined();
  });

  it('tells an assistant each picture by its words', () => {
    expect(withoutPictures('Look:\n\n![The Releases page.](../images/a.png)\n')).toBe(
      'Look:\n\n(Picture: The Releases page.)\n',
    );
    expect(headingsOf('## A\n### B\n## `C`')).toEqual(['A', 'C']);
  });
});
