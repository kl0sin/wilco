import { helpDocSchema, helpIndexSchema } from '@wilco/contracts';
import request from 'supertest';
import { type Fleet, startFleet } from './support/fleet.js';
import { client } from './support/http.js';
import { callTool, mcpClient, tokenFor } from './support/mcp.js';

// Help in the app (help prototype, notes.md "How the app gets the pages"): the guide the image ships, its index, each page and its pictures, for anyone signed in; and the two MCP tools that read the same index.
describe('help', () => {
  let f: Fleet;
  beforeAll(async () => {
    f = await startFleet();
  });
  afterAll(() => f?.app.close());

  it('answers the index to anyone signed in, each page by its category, with the pictures’ sizes', async () => {
    const index = helpIndexSchema.parse(
      (await client(f.app, f.piotr).get('/help').expect(200)).body,
    );
    const release = index.pages.find((page) => page.path === 'plan/plan-and-ship-a-release');
    expect(release).toMatchObject({
      category: 'plan',
      title: 'Plan and ship a release',
      also: expect.arrayContaining(['milestone', 'fix version']),
      headings: expect.arrayContaining(['Write the release notes']),
    });
    expect(index.pages.every((page) => !/proposal|readme/i.test(page.path))).toBe(true);
    expect(index.images['release-releases-page.png']).toEqual([
      expect.any(Number),
      expect.any(Number),
    ]);
  });

  it('answers a page’s Markdown without its front matter or its title', async () => {
    const doc = helpDocSchema.parse(
      (await client(f.app, f.piotr).get('/help/plan/plan-and-ship-a-release').expect(200)).body,
    );
    expect(doc.page.title).toBe('Plan and ship a release');
    expect(doc.markdown).not.toMatch(/^---|^# /);
    expect(doc.markdown).toContain('](../images/release-releases-page.png)');
    const missing = await client(f.app, f.piotr).get('/help/plan/no-such-page').expect(404);
    expect(missing.body.code).toBe('help_not_found');
  });

  it('sends a picture of the guide as an image', async () => {
    const response = await client(f.app, f.piotr)
      .get('/help/images/release-releases-page.png')
      .expect(200);
    expect(response.headers['content-type']).toBe('image/png');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    // Asked again each time, answered 304 by its ETag: a new version's picture shows without a day's wait.
    expect(response.headers['cache-control']).toBe('private, no-cache');
    expect(response.headers['etag']).toBeTruthy();
    expect((response.body as Buffer).subarray(1, 4).toString('latin1')).toBe('PNG');
    await client(f.app, f.piotr).get('/help/images/nothing.png').expect(404);
  });

  it.each([
    '/help/images/..%2f..%2fpackage.json',
    '/help/images/%2e%2e%2fPROPOSAL.md',
    '/help/plan/..%2f..%2f..%2fpackage',
    '/help/%2e%2e/%2e%2e',
    '/help/%2e%2e%2fplan/plan-and-ship-a-release',
    '/help/images/..%5c..%5cpackage.json',
  ])('reads nothing outside the guide: %s', async (path) => {
    const response = await client(f.app, f.piotr).get(path);
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain('"name"');
  });

  it('answers 401 without a session', async () => {
    for (const path of [
      '/help',
      '/help/plan/plan-and-ship-a-release',
      '/help/images/release-releases-page.png',
    ])
      expect((await request(f.app.getHttpServer()).get(`/api/v1${path}`)).status).toBe(401);
  });

  it('lets a read token search the guide and read a page, as text and structured', async () => {
    const mcp = await mcpClient(f.app, (await tokenFor(f.app, f.piotr)).secret, 'modern');
    try {
      const found = await callTool(mcp, 'search_help', { query: 'milestone' });
      expect(found.isError).toBe(false);
      expect(found.structured).toEqual({
        pages: [
          expect.objectContaining({
            path: 'plan/plan-and-ship-a-release',
            category: 'plan',
            title: 'Plan and ship a release',
            matched: 'milestone',
          }),
        ],
      });
      expect(found.text).toContain('plan/plan-and-ship-a-release: Plan and ship a release.');

      const narrowed = await callTool(mcp, 'search_help', {
        query: 'milestone',
        category: 'assistants',
      });
      expect(narrowed.structured).toEqual({ pages: [] });
      expect(narrowed.text).toContain('Nothing in wilco’s help matches');

      const page = await callTool(mcp, 'get_help_page', { path: 'plan/plan-and-ship-a-release' });
      expect(page.isError).toBe(false);
      expect(page.structured).toMatchObject({
        path: 'plan/plan-and-ship-a-release',
        category: 'plan',
      });
      const markdown = String(page.structured?.['markdown']);
      expect(markdown).toContain('(Picture: The Releases page of Dispatch');
      expect(markdown).not.toContain('](../images/');
      expect(page.text.startsWith('# Plan and ship a release')).toBe(true);

      const gone = await callTool(mcp, 'get_help_page', { path: 'plan/no-such-page' });
      expect(gone).toMatchObject({ isError: true, text: expect.stringContaining('search_help') });
      const outside = await callTool(mcp, 'get_help_page', { path: '../package' });
      expect(outside.isError).toBe(true);
    } finally {
      await mcp.close();
    }
  });
});
