import { type IssueLink, issueLinksSchema } from '@wilco/contracts';
import { sql } from 'kysely';
import type request from 'supertest';
import { IssueService } from '../src/issues/issue.service.js';
import { LinkService } from '../src/issues/link.service.js';
import { rows } from './support/db.js';
import { type Fleet, ownerAccess, startFleet } from './support/fleet.js';
import { client, type Person } from './support/http.js';
import { seedIssue, seedLink, setDeleted, setDone } from './support/links.js';

// An issue's links, read at the reader's visibility (links plan, task 1.6; design "API", "Read"). Piotr is an organisation Member: he reads Dispatch (DSP) and Depot floor (DPF), and not Harbour (HRB), a private project.
describe('reading the links of an issue', () => {
  let f: Fleet;
  const as = (who: Person) => client(f.app, who);
  const links = async (key: string, who: Person = f.piotr): Promise<IssueLink[]> =>
    issueLinksSchema.parse((await as(who).get(`/issues/${key}/links`).expect(200)).body).items;
  const read = async (key: string, who: Person = f.piotr) =>
    (await links(key, who)).map((link) => `${link.as} ${link.issue.key}`);
  const seen = (response: request.Response) => ({
    status: response.status,
    text: response.text,
    type: response.headers['content-type'],
    length: response.headers['content-length'],
  });
  const issue = (key: string, title: string) => seedIssue(key, title, f.anna.userId);

  beforeAll(async () => {
    f = await startFleet();
    for (const [key, name, visibility] of [
      ['DSP', 'Dispatch', 'organisation'],
      ['DPF', 'Depot floor', 'organisation'],
      ['HRB', 'Harbour', 'private'],
    ])
      await as(f.anna).post('/projects', { key, name, template: 'simple', visibility }).expect(201);
  });
  afterAll(() => f?.app.close());

  it('reads every wording from both ends, with the other end drawn as a list row', async () => {
    const [a, b, c, d, e, g] = [
      await issue('DSP', 'Route sheet prints twice'),
      await issue('DSP', 'Driver app loses the route'),
      await issue('DSP', 'Depot printer drops the second page'),
      await issue('DSP', 'Second page missing at the depot'),
      await issue('DSP', 'Route sheet shows yesterday’s depot'),
      await issue('DPF', 'Scanner drops reads'),
    ];
    await seedLink(a.id, b.id, 'blocks', f.anna.userId);
    await seedLink(c.id, d.id, 'duplicates', f.anna.userId);
    await seedLink(e.id, g.id, 'relates', f.anna.userId);
    expect(await read(a.key)).toEqual([`blocks ${b.key}`]);
    expect(await read(b.key)).toEqual([`blocked_by ${a.key}`]);
    expect(await read(c.key)).toEqual([`duplicates ${d.key}`]);
    expect(await read(d.key)).toEqual([`duplicated_by ${c.key}`]);
    expect(await read(e.key)).toEqual([`relates ${g.key}`]);
    expect(await read(g.key)).toEqual([`relates ${e.key}`]);
    // The other end is the issue list's row for it, picked to the link's fields.
    const listed = (await as(f.piotr).get('/projects/DSP/issues').expect(200)).body.items.find(
      (item: { key: string }) => item.key === b.key,
    );
    const [link] = await links(a.key);
    expect(link?.issue).toEqual({
      id: listed.id,
      key: listed.key,
      title: listed.title,
      type: listed.type,
      status: listed.status,
      assignee: listed.assignee,
    });
  });

  it('orders the links as the page groups them: by wording, open before done, then oldest first', async () => {
    const home = await issue('DSP', 'Night shift handover sheet');
    const relates = await issue('DSP', 'Handover notes by depot');
    const doneBlocker = await issue('DPF', 'Forklift charger trips');
    const openBlocker = await issue('DPF', 'Bay lights on the night shift');
    const blocks = await issue('DSP', 'Shift summary email');
    const duplicatedBy = await issue('DSP', 'Handover sheet for nights');
    const duplicates = await issue('DSP', 'Night handover form');
    const laterOpen = await issue('DSP', 'Depot keys handover');
    await seedLink(home.id, relates.id, 'relates', f.anna.userId);
    await seedLink(doneBlocker.id, home.id, 'blocks', f.anna.userId);
    await seedLink(home.id, blocks.id, 'blocks', f.anna.userId);
    await seedLink(openBlocker.id, home.id, 'blocks', f.anna.userId);
    await seedLink(duplicatedBy.id, home.id, 'duplicates', f.anna.userId);
    await seedLink(home.id, duplicates.id, 'duplicates', f.anna.userId);
    await seedLink(laterOpen.id, home.id, 'blocks', f.piotr.userId);
    await setDone(doneBlocker.id);
    // The open blockers first, oldest link first, then the done one, though its link is older than both.
    expect(await read(home.key)).toEqual([
      `blocked_by ${openBlocker.key}`,
      `blocked_by ${laterOpen.key}`,
      `blocked_by ${doneBlocker.key}`,
      `blocks ${blocks.key}`,
      `duplicates ${duplicates.key}`,
      `duplicated_by ${duplicatedBy.key}`,
      `relates ${relates.key}`,
    ]);
  });

  it("names the other end by its current key after its project's key changed", async () => {
    const a = await issue('DSP', 'Pallet labels print blank');
    const b = await issue('DPF', 'Label printer out of ribbon');
    await seedLink(a.id, b.id, 'relates', f.anna.userId);
    await rows(sql`update project set key = 'DPX' where key = 'DPF'`);
    try {
      expect(await read(a.key)).toEqual([`relates DPX-${b.key.split('-')[1]}`]);
    } finally {
      await rows(sql`update project set key = 'DPF' where key = 'DPX'`);
    }
  });

  it('leaves out a link to an issue the reader cannot see, to a deleted issue and a removed link', async () => {
    const a = await issue('DSP', 'Cold store door alarm');
    const hidden = await issue('HRB', 'Berth plan for the night shift');
    const deleted = await issue('DSP', 'Old cold store sheet');
    const removed = await issue('DSP', 'Door alarm test sheet');
    const kept = await issue('DSP', 'Alarm contact list');
    await seedLink(hidden.id, a.id, 'blocks', f.anna.userId);
    await seedLink(a.id, deleted.id, 'relates', f.anna.userId);
    await seedLink(a.id, removed.id, 'relates', f.anna.userId, { removedBy: f.anna.userId });
    await seedLink(a.id, kept.id, 'relates', f.anna.userId);
    await setDeleted(deleted.id, f.anna.userId);
    expect(await read(a.key)).toEqual([`relates ${kept.key}`]);
    // Anna, an Owner, sees the private end; nobody sees the deleted one or the removed link.
    expect(await read(a.key, f.anna)).toEqual([`blocked_by ${hidden.key}`, `relates ${kept.key}`]);
    // A restore brings the link back unchanged.
    await setDeleted(deleted.id, f.anna.userId, false);
    expect(await read(a.key)).toEqual([`relates ${deleted.key}`, `relates ${kept.key}`]);
  });

  it('answers a hidden, a deleted, a made-up and a malformed key with one 404 body', async () => {
    const hidden = await issue('HRB', 'Crane schedule for the morning');
    const gone = await issue('DSP', 'Superseded route sheet');
    await setDeleted(gone.id, f.anna.userId);
    const answers = [];
    for (const key of [hidden.key, gone.key, 'DSP-9999', 'HRB-9999', 'NOPE-1', 'dsp 1'])
      answers.push(seen(await as(f.piotr).get(`/issues/${encodeURIComponent(key)}/links`)));
    expect(answers[0]).toMatchObject({
      status: 404,
      text: JSON.stringify({
        statusCode: 404,
        code: 'issue_not_found',
        message: 'Issue not found',
      }),
    });
    for (const answer of answers.slice(1)) expect(answer).toEqual(answers[0]);
  });

  it('answers no-store', async () => {
    const a = await issue('DSP', 'Van check sheet');
    const response = await as(f.piotr).get(`/issues/${a.key}/links`).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    // A refusal carries it too: a link once seen must not stay in a cache.
    const refused = await as(f.piotr).get('/issues/HRB-1/links').expect(404);
    expect(refused.headers['cache-control']).toBe('no-store');
  });

  it('stands a loop of blockers in the table', async () => {
    const [a, b, c] = [
      await issue('DSP', 'Loading bay rota'),
      await issue('DSP', 'Bay door repair'),
      await issue('DSP', 'Door contractor visit'),
    ];
    await seedLink(a.id, b.id, 'blocks', f.anna.userId);
    await seedLink(b.id, c.id, 'blocks', f.anna.userId);
    await seedLink(c.id, a.id, 'blocks', f.anna.userId);
    expect(await read(a.key)).toEqual([`blocked_by ${c.key}`, `blocks ${b.key}`]);
    await as(f.piotr).get('/projects/DSP/board').expect(200);
  });

  it('reads through the service in a caller’s transaction', async () => {
    const a = await issue('DSP', 'Tyre check log');
    const b = await issue('DSP', 'Tyre supplier call');
    await seedLink(a.id, b.id, 'relates', f.anna.userId);
    const owner = await ownerAccess(f.anna.userId);
    const service = f.app.get(LinkService);
    expect((await service.list(owner, a.key)).map((link) => link.issue.key)).toEqual([b.key]);
    // The issue itself is read as IssueService.get reads it.
    await expect(f.app.get(IssueService).get(owner, a.key)).resolves.toMatchObject({ key: a.key });
  });
});
