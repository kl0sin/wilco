import {
  type CodeRelease,
  codeProjectSchema,
  codeReleaseSchema,
  codeReleasesSchema,
  issueSchema,
  type ProjectDetail,
  projectDetailSchema,
} from '@wilco/contracts';
import { sql } from 'kysely';
import { mailSite } from '../src/mail/outbox.js';
import { LateWatch } from '../src/service/late-watch.js';
import { type Desk, startDesk } from './support/customers.js';
import { one, rows } from './support/db.js';
import { DISPATCH_WEB, pushEvent, seedConnection, sendWebhook, sha } from './support/github.js';
import { client, type Person } from './support/http.js';
import { seedIssue } from './support/links.js';

type Item = { id: string; key: string };

// The release knows its customers (solved-when-shipped design, "The release page and the Ship dialog"): a planned or open release names the requests not told yet whose fix has an issue in it, each with what it still waits for; a shipped one names the requests it told (`told_release_id`). A request in a project the reader cannot read is never named, only said to exist.
describe('the customers of a release', () => {
  let d: Desk;
  const projects: Record<string, ProjectDetail> = {};
  const as = (who: Person) => client(d.app, who);

  const itemOf = (company: string, number: number) =>
    one(
      sql<Item>`select i.id, p.key || '-' || i.number as key from service_request r join issue i on i.id = r.issue_id join project p on p.id = i.project_id
        where r.company_id = ${company}::uuid and r.number = ${number}`,
    );
  const numberOf = async (item: Item) =>
    (
      await one(
        sql<{
          number: number;
        }>`select number from service_request where issue_id = ${item.id}::uuid`,
      )
    ).number;
  // Raises a request in a project as `who`, its first kind, answering its issue.
  const raise = async (title: string, key = 'DSP', who: Person = d.lena): Promise<Item> => {
    const kinds = (await d.service(key)).kinds;
    const sent = await d
      .portal(who)
      .post('/requests', {
        project: projects[key]!.id,
        kind: kinds[0]!.id,
        title,
        message: `${title}, since this morning.`,
      })
      .expect(201);
    return itemOf(who === d.kasia ? d.oakline : d.northwind, sent.body.number as number);
  };
  const team = (title: string, key = 'DSP') => seedIssue(key, title, d.anna.userId);
  const status = (key: string, name: string) =>
    projects[key.split('-')[0]!]!.statuses.find((s) => s.name === name)!.id;
  const move = async (key: string, name: string): Promise<void> => {
    const { version } = issueSchema.parse(
      (await as(d.anna).get(`/issues/${key}`).expect(200)).body,
    );
    await as(d.anna)
      .post(`/issues/${key}/transition`, { version, toStatusId: status(key, name) })
      .expect(200);
  };
  const link = (blocker: Item, request: Item) =>
    as(d.anna)
      .post(`/issues/${blocker.key}/links`, { as: 'blocks', other: request.key })
      .expect(201);
  const plan = (key: string, release: string, keys: string[]) =>
    as(d.anna).put(`/projects/${key}/release-issues`, { release, keys }).expect(200);
  const release = async (key: string, name: string, who: Person = d.anna): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (await as(who).get(`/projects/${key}/releases/${name}`).expect(200)).body,
    );
  const nextName = async (key: string) =>
    codeReleasesSchema.parse((await as(d.anna).get(`/projects/${key}/releases`).expect(200)).body)
      .next.name;
  const ship = async (key: string, unfinished: 'move' | 'out' = 'move'): Promise<CodeRelease> =>
    codeReleaseSchema.parse(
      (
        await as(d.anna)
          .post(`/projects/${key}/releases/${await nextName(key)}/ship`, { unfinished })
          .expect(200)
      ).body,
    );
  const setting = async (key: string, solvedWhen: 'ships' | 'done') =>
    as(d.anna)
      .patch(`/projects/${key}/service`, { version: (await d.service(key)).version, solvedWhen })
      .expect(200);
  const told = (item: Item) =>
    one(
      sql<{
        told_at: Date | null;
        told_release_id: string | null;
      }>`select told_at, told_release_id from service_request where issue_id = ${item.id}::uuid`,
    );
  const releaseId = async (key: string, name: string) =>
    (
      await one(
        sql<{
          id: string;
        }>`select r.id from code_release r join project p on p.id = r.project_id where p.key = ${key} and r.name = ${name}`,
      )
    ).id;
  const mails = (item: Item) =>
    rows(
      sql<{
        to: string;
        text: string;
        html: string;
      }>`select "to", text, html from mail_outbox where issue_id = ${item.id}::uuid and kind = 'solved' order by created_at, "to"`,
    );
  // A customer row as the release answers it, the fields every case names.
  const row = async (
    item: Item,
    title: string,
    rest: Partial<CodeRelease['customers'][number]>,
  ): Promise<CodeRelease['customers'][number]> => ({
    key: item.key,
    title,
    number: await numberOf(item),
    company: { name: 'Northwind Logistics', mark: 'Northwind' },
    people: ['Lena P.'],
    fixedBy: [],
    self: false,
    hears: 'ship',
    // What the ship tells under "Take out": what it tells anyway, unless a case says otherwise.
    whenOut: (rest.hears ?? 'ship') === 'ship' || rest.hears === 'nobody' ? 'ship' : null,
    later: null,
    laterEnvironment: false,
    reopened: null,
    toldAt: null,
    closed: false,
    ...rest,
  });

  // Requests named here across the cases: the next release is `rc-one`, the one after it `rc-two`.
  const r: Record<string, Item> = {};
  const fixes: Record<string, Item> = {};

  beforeAll(async () => {
    d = await startDesk();
    projects.DSP = d.dsp;
    projects.DPF = d.dpf;
    const first = await release('DSP', 'next');
    await as(d.anna)
      .patch(`/projects/DSP/releases/${first.name}`, {
        version: first.version,
        name: 'rc-one',
        target: '2026-12-24',
      })
      .expect(200);
  });
  afterAll(() => d?.app.close());

  it('lists the customers waiting for the next release with what each waits for', async () => {
    // Its fix in progress; its fix Done and the request open; held Done by its blocker; the request itself in it; told at Done before its blocker was planned; nobody left to mail.
    r.open = await raise('Route export leaves out the last stop');
    fixes.open = await team('Route export drops the last row');
    await link(fixes.open, r.open);
    await plan('DSP', 'next', [fixes.open.key]);

    r.waits = await raise('Driver app logs out every hour');
    fixes.waits = await team('Session refresh fails after the tablet sleeps');
    await link(fixes.waits, r.waits);
    await plan('DSP', 'next', [fixes.waits.key]);
    await move(fixes.waits.key, 'Done');

    r.held = await raise('Van list sorts by plate');
    fixes.held = await team('Van list sorts by depot');
    await link(fixes.held, r.held);
    await plan('DSP', 'next', [fixes.held.key]);
    await move(fixes.held.key, 'Done');
    await move(r.held.key, 'Done');

    r.self = await raise('Depot code missing on labels');
    await plan('DSP', 'next', [r.self.key]);
    await move(r.self.key, 'Done');

    r.toldBefore = await raise('Gate opens twice');
    fixes.toldBefore = await team('Gate relay debounce');
    await link(fixes.toldBefore, r.toldBefore);
    await move(r.toldBefore.key, 'Done');
    expect((await told(r.toldBefore)).told_at).not.toBeNull();
    await plan('DSP', 'next', [fixes.toldBefore.key]);

    r.nobody = await raise('Pallet scanner freezes', 'DSP', d.kasia);
    fixes.nobody = await team('Scanner keeps its session');
    await link(fixes.nobody, r.nobody);
    await plan('DSP', 'next', [fixes.nobody.key]);
    await move(fixes.nobody.key, 'Done');
    await move(r.nobody.key, 'Done');
    // Kasia left Oakline: nobody there is left to mail.
    await rows(sql`update "user" set disabled_at = now() where id = ${d.kasia.userId}::uuid`);

    const next = await release('DSP', 'rc-one');
    expect(next.customersHidden).toBe(false);
    expect(next.customers).toEqual([
      await row(r.open, 'Route export leaves out the last stop', {
        fixedBy: [fixes.open.key],
        hears: 'fix_open',
      }),
      await row(r.waits, 'Driver app logs out every hour', {
        fixedBy: [fixes.waits.key],
        hears: 'request_open',
      }),
      await row(r.held, 'Van list sorts by plate', { fixedBy: [fixes.held.key], hears: 'ship' }),
      await row(r.self, 'Depot code missing on labels', { self: true, hears: 'ship' }),
      await row(r.nobody, 'Pallet scanner freezes', {
        company: { name: 'Oakline Freight', mark: 'Oakline' },
        people: [],
        fixedBy: [fixes.nobody.key],
        hears: 'nobody',
      }),
    ]);

    // A project that tells at Done: the request hears it when it is Done, whatever its fix.
    await setting('DPF', 'done');
    r.atDone = await raise('Forklift checklist prints blank', 'DPF');
    fixes.atDone = await team('Checklist template reads the forklift', 'DPF');
    await link(fixes.atDone, r.atDone);
    await plan('DPF', 'next', [fixes.atDone.key]);
    await move(fixes.atDone.key, 'Done');
    expect((await release('DPF', 'next')).customers).toEqual([
      await row(r.atDone, 'Forklift checklist prints blank', {
        fixedBy: [fixes.atDone.key],
        hears: 'at_done',
      }),
    ]);
    await setting('DPF', 'ships');
  });

  // An install whose mail is not set up sends nothing (CS D3 review): no screen names someone who would get the email.
  it('names nobody as getting the email while the install cannot send mail', async () => {
    const at = (one: CodeRelease, item: Item) => one.customers.find((c) => c.key === item.key);
    const emailed = async (item: Item) =>
      issueSchema
        .parse((await as(d.anna).get(`/issues/${item.key}`).expect(200)).body)
        .request?.emailed.map((person) => person.name);
    expect(at(await release('DSP', 'rc-one'), r.held!)).toMatchObject({
      people: ['Lena P.'],
      hears: 'ship',
    });
    expect(await emailed(r.held!)).toEqual(['Lena P.']);
    mailSite.ready = false;
    try {
      const next = await release('DSP', 'rc-one');
      expect(at(next, r.held!)).toMatchObject({ people: [], hears: 'nobody', whenOut: 'ship' });
      expect(at(next, r.self!)).toMatchObject({ people: [], hears: 'nobody' });
      expect(await emailed(r.held!)).toEqual([]);
    } finally {
      mailSite.ready = true;
    }
  });

  it('says Also waits for a later release for a fix in two releases, and the second ship tells it', async () => {
    await as(d.anna).post('/projects/DSP/releases', { name: 'rc-two' }).expect(201);
    r.two = await raise('Stop list jumps to the top');
    const first = await team('Stop list keeps its place');
    const second = await team('Stop list scrolls to the next stop');
    await link(first, r.two);
    await link(second, r.two);
    await plan('DSP', 'next', [first.key]);
    await plan('DSP', 'rc-two', [second.key]);
    await move(first.key, 'Done');
    await move(second.key, 'Done');
    await move(r.two.key, 'Done');

    const one = (await release('DSP', 'rc-one')).customers.find((c) => c.key === r.two!.key);
    expect(one).toMatchObject({ fixedBy: [first.key], hears: 'later', later: 'rc-two' });
    const two = (await release('DSP', 'rc-two')).customers.find((c) => c.key === r.two!.key);
    expect(two).toMatchObject({ fixedBy: [second.key], hears: 'later', later: 'rc-one' });

    expect((await ship('DSP')).name).toBe('rc-one');
    expect((await told(r.two)).told_at).toBeNull();
    // What rc-one's page said the ship would tell is what it told: the requests it said hear at the ship, and the one nobody is left to mail.
    for (const said of [r.held!, r.self!, r.nobody!])
      expect((await told(said)).told_release_id).toBe(await releaseId('DSP', 'rc-one'));
    for (const waits of [r.open!, r.waits!, r.two])
      expect((await told(waits)).told_release_id).toBeNull();

    const now = await release('DSP', 'rc-two');
    expect(now.customers.find((c) => c.key === r.two!.key)).toMatchObject({
      fixedBy: [second.key],
      hears: 'ship',
      later: null,
    });
    expect((await ship('DSP')).name).toBe('rc-two');
    expect((await told(r.two)).told_release_id).toBe(await releaseId('DSP', 'rc-two'));
    expect((await release('DSP', 'rc-one')).customers.map((c) => c.key).includes(r.two.key)).toBe(
      false,
    );
  });

  it('lists a DPF request on a DSP release for a reader of both, and only says hidden ones exist to a reader of DSP alone', async () => {
    r.hidden = await raise('Loading bay signage missing', 'DPF');
    const sign = await team('Bay signs read the loading plan');
    await link(sign, r.hidden);
    await plan('DSP', 'next', [sign.key]);
    const name = await nextName('DSP');

    const annas = await release('DSP', name);
    expect(annas.customers.find((c) => c.key === r.hidden!.key)).toEqual(
      await row(r.hidden, 'Loading bay signage missing', {
        fixedBy: [sign.key],
        hears: 'fix_open',
      }),
    );
    expect(annas.customersHidden).toBe(false);

    const jans = await release('DSP', name, d.jan);
    expect(jans.customersHidden).toBe(true);
    expect(jans.customers.map((c) => c.key)).not.toContain(r.hidden.key);
    expect(JSON.stringify(jans.customers)).not.toMatch(/DPF|Loading bay signage/);

    // The other way round: a DSP request whose blocker waits in Depot floor's release, read by Anna, who reads both.
    r.across = await raise('Depot door code wrong');
    const doors = await team('Door codes from the depot list', 'DPF');
    await link(doors, r.across);
    await plan('DPF', 'next', [doors.key]);
    expect(
      (await release('DPF', 'next')).customers.find((c) => c.key === r.across!.key),
    ).toMatchObject({ fixedBy: [doors.key], hears: 'fix_open' });
  });

  it('lists who a shipped release reached, by told_release_id, and no longer once it was told again with another', async () => {
    const reached = await release('DSP', 'rc-one');
    expect(reached.state).toBe('shipped');
    const { told_at } = await told(r.held!);
    expect(reached.customers).toEqual([
      await row(r.held!, 'Van list sorts by plate', {
        fixedBy: [fixes.held!.key],
        hears: 'told',
        toldAt: told_at!.toISOString(),
      }),
      await row(r.self!, 'Depot code missing on labels', {
        self: true,
        hears: 'told',
        toldAt: (await told(r.self!)).told_at!.toISOString(),
      }),
      await row(r.nobody!, 'Pallet scanner freezes', {
        company: { name: 'Oakline Freight', mark: 'Oakline' },
        people: [],
        fixedBy: [fixes.nobody!.key],
        hears: 'told',
        toldAt: (await told(r.nobody!)).told_at!.toISOString(),
      }),
    ]);
    // The ship's mail, in plain words in its text and drawn in its HTML.
    const [mail] = await mails(r.held!);
    expect(mail!.text).toContain(
      `Your request ${await numberOf(r.held!)}, “Van list sorts by plate”, is solved. The fix is in today’s update.`,
    );
    expect(mail!.html).toContain('The fix is in today’s update.');
    expect(mail!.text).not.toMatch(/\*\*|\]\(|^#/m);

    // Reopened, held again by new work in the next release, and told with that one: it leaves rc-one's list.
    await move(r.held!.key, 'In progress');
    const again = await team('Van list keeps the depot order');
    await link(again, r.held!);
    await plan('DSP', 'next', [again.key]);
    await move(again.key, 'Done');
    await move(r.held!.key, 'Done');
    const shipped = await ship('DSP');
    expect((await told(r.held!)).told_release_id).toBe(await releaseId('DSP', shipped.name));
    expect((await release('DSP', 'rc-one')).customers.map((c) => c.key)).not.toContain(r.held!.key);
    expect(
      (await release('DSP', shipped.name)).customers.find((c) => c.key === r.held!.key),
    ).toMatchObject({ hears: 'told', fixedBy: [again.key] });
    expect(await mails(r.held!)).toHaveLength(2);
  });

  it('names who the ship tells under Take out as well as under Move, the hidden ones only said, and the ship tells exactly them', async () => {
    const name = await nextName('DSP');
    const jans = () => release('DSP', name, d.jan);
    // Planned and Done, its blocker In progress in the release: taken out, the blocker holds nothing and the ship itself tells it.
    r.inIt = await raise('Routes as a PDF for drivers');
    const pdf = await team('Route PDF lays out the stops');
    await link(pdf, r.inIt);
    await plan('DSP', name, [r.inIt.key, pdf.key]);
    await move(pdf.key, 'In progress');
    await move(r.inIt.key, 'Done');
    // Done and in no release, its blocker In progress in the release: taken out, nothing of it ships, so the minute pass tells it.
    r.byPass = await raise('Tablet clock drifts after midnight');
    const clock = await team('Tablet clock syncs at midnight');
    await link(clock, r.byPass);
    await plan('DSP', name, [clock.key]);
    await move(clock.key, 'In progress');
    await move(r.byPass.key, 'Done');
    // Depot floor's, which Jan cannot read: open first, its blocker In progress in the release, it hears neither way.
    r.hiddenOut = await raise('Dock door sensor reads open', 'DPF');
    const dock = await team('Dock sensor ignores the first pulse');
    await link(dock, r.hiddenOut);
    await plan('DSP', name, [dock.key]);
    await move(dock.key, 'In progress');
    expect(await jans()).toMatchObject({
      customersHidden: true,
      hiddenHear: { move: false, out: false },
    });
    await move(r.hiddenOut.key, 'Done');
    expect((await jans()).hiddenHear).toEqual({ move: false, out: true });
    // And one this ship tells either way.
    r.hiddenShip = await raise('Dock lights stay on at noon', 'DPF');
    const lights = await team('Dock lights follow the daylight');
    await link(lights, r.hiddenShip);
    await plan('DSP', name, [lights.key]);
    await move(lights.key, 'Done');
    await move(r.hiddenShip.key, 'Done');
    expect((await jans()).hiddenHear).toEqual({ move: true, out: true });
    expect(JSON.stringify((await jans()).customers)).not.toMatch(/DPF|Dock/);

    const annas = await release('DSP', name);
    expect(annas.customersHidden).toBe(false);
    expect(annas.hiddenHear).toEqual({ move: false, out: false });
    const at = (item: Item) => annas.customers.find((c) => c.key === item.key);
    expect(at(r.inIt)).toEqual(
      await row(r.inIt, 'Routes as a PDF for drivers', {
        self: true,
        fixedBy: [pdf.key],
        hears: 'fix_open',
        whenOut: 'ship',
      }),
    );
    expect(at(r.byPass)).toMatchObject({ hears: 'fix_open', whenOut: 'pass' });
    expect(at(r.hiddenOut)).toMatchObject({ hears: 'fix_open', whenOut: 'pass' });
    expect(at(r.hiddenShip)).toMatchObject({ hears: 'ship', whenOut: 'ship' });

    // Taken out: the ship tells the two it named for the ship, the pass the two it named for later, 10 minutes on.
    expect((await ship('DSP', 'out')).name).toBe(name);
    const id = await releaseId('DSP', name);
    for (const now of [r.inIt, r.hiddenShip]) expect((await told(now)).told_release_id).toBe(id);
    for (const later of [r.byPass, r.hiddenOut]) expect((await told(later)).told_at).toBeNull();
    const watch = d.app.get(LateWatch);
    await watch.holds();
    await watch.holds(new Date(Date.now() + 11 * 60_000));
    for (const later of [r.byPass, r.hiddenOut]) {
      const { told_at, told_release_id } = await told(later);
      expect(told_at).not.toBeNull();
      expect(told_release_id).toBeNull();
    }
    expect(await mails(r.byPass)).toHaveLength(1);
  });

  it('never names a later release of a project the reader cannot read', async () => {
    const name = await nextName('DSP');
    const dpf = await release('DPF', await nextName('DPF'));
    await as(d.anna)
      .patch(`/projects/DPF/releases/${dpf.name}`, { version: dpf.version, name: 'dpf-night-7' })
      .expect(200);
    r.laterHidden = await raise('Depot door code wrong at night');
    const here = await team('Door codes from the night roster');
    const there = await team('Door panel keeps the night code', 'DPF');
    await link(here, r.laterHidden);
    await link(there, r.laterHidden);
    await plan('DSP', name, [here.key]);
    await plan('DPF', 'dpf-night-7', [there.key]);
    await move(here.key, 'Done');
    await move(there.key, 'Done');
    await move(r.laterHidden.key, 'Done');

    const at = (one: CodeRelease) => one.customers.find((c) => c.key === r.laterHidden!.key);
    expect(at(await release('DSP', name))).toMatchObject({
      hears: 'later',
      later: 'Depot floor dpf-night-7',
    });
    const jans = await release('DSP', name, d.jan);
    expect(at(jans)).toMatchObject({ hears: 'later', later: null, fixedBy: [here.key] });
    expect(JSON.stringify(jans)).not.toMatch(/dpf-night|Depot floor|DPF-/);
  });

  it('by environments: a blocker planned but only on dev holds its request, and an environment of a project the reader cannot read is never named', async () => {
    // Yard check, private (Jan cannot read it), by environments: dev, staging, production.
    await as(d.anna)
      .post('/projects', {
        key: 'YRD',
        name: 'Yard check',
        template: 'software',
        visibility: 'private',
      })
      .expect(201);
    projects.YRD = projectDetailSchema.parse(
      (await as(d.anna).get('/projects/YRD').expect(200)).body,
    );
    const ids = await seedConnection(d.app, d.anna, [DISPATCH_WEB]);
    const code = async () =>
      codeProjectSchema.parse((await as(d.anna).get('/projects/YRD/code').expect(200)).body);
    await as(d.anna)
      .put('/projects/YRD/code/repositories', {
        version: (await code()).version,
        repositoryIds: [ids.get(DISPATCH_WEB.id)],
      })
      .expect(200);
    for (const [env, branch] of [
      ['dev', 'main'],
      ['staging', 'release/staging'],
      ['production', 'production'],
    ])
      await as(d.anna)
        .post('/projects/YRD/environments', {
          version: (await code()).version,
          name: env,
          repositoryId: ids.get(DISPATCH_WEB.id),
          branch,
        })
        .expect(201);
    const onDev = (key: string) =>
      sendWebhook(
        d.app,
        'push',
        pushEvent(DISPATCH_WEB, 'main', [{ sha: sha(`dev ${key}`), message: `${key} on dev` }]),
      ).expect(200);
    const yard = (title: string) => seedIssue('YRD', title, d.anna.userId);

    // A Dispatch request whose Yard blocker is planned in Yard's next release and Done, but only on dev: the cut leaves it, so it still holds the request.
    r.onDev = await raise('Gate barrier sensor stuck');
    const barrier = await yard('Barrier reads the sensor twice');
    await link(barrier, r.onDev);
    const yardNext = await nextName('YRD');
    await plan('YRD', yardNext, [barrier.key]);
    await onDev(barrier.key);
    await move(barrier.key, 'Done');
    await move(r.onDev.key, 'Done');
    expect(
      (await release('YRD', yardNext)).customers.find((c) => c.key === r.onDev!.key),
    ).toMatchObject({ fixedBy: [barrier.key], hears: 'fix_open' });

    // A Dispatch request whose other blocker is in no release, on Yard's dev: Anna reads where it is, Jan only that it waits.
    const name = await nextName('DSP');
    r.envHidden = await raise('Yard lights stay on');
    const here = await team('Lights follow the depot timer');
    const there = await yard('Yard lights read the timer');
    await link(here, r.envHidden);
    await link(there, r.envHidden);
    await plan('DSP', name, [here.key]);
    await onDev(there.key);
    await move(here.key, 'Done');
    await move(r.envHidden.key, 'Done');
    const at = (one: CodeRelease) => one.customers.find((c) => c.key === r.envHidden!.key);
    // Another project's environment after that project's name, as a later release of it is.
    expect(at(await release('DSP', name))).toMatchObject({
      hears: 'later',
      later: 'Yard check dev',
      // An environment, never called a later release in the Ship dialog (CS D2 review, minor 4).
      laterEnvironment: true,
    });
    const jans = await release('DSP', name, d.jan);
    expect(at(jans)).toMatchObject({ hears: 'later', later: null, fixedBy: [here.key] });
    expect(JSON.stringify(jans)).not.toMatch(/Yard check|YRD-/);
  });

  it('leaves out the requests of an archived project', async () => {
    const name = await nextName('DSP');
    r.archived = await raise('Forklift checklist misses the brakes', 'DPF');
    const checklist = await team('Checklist lists the brakes');
    await link(checklist, r.archived);
    await plan('DSP', name, [checklist.key]);
    const keys = async () => (await release('DSP', name)).customers.map((c) => c.key);
    expect(await keys()).toContain(r.archived.key);
    const settings = await as(d.anna).get('/projects/DPF/settings').expect(200);
    await as(d.anna)
      .post('/projects/DPF/archive', { version: settings.body.project.configVersion as number })
      .expect(200);
    expect(await keys()).not.toContain(r.archived.key);
  });
});
