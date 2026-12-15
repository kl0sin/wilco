import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ActivityItem, IdeaState, Me, ProjectDetail, StatusUpdate } from '@wilco/contracts';
import { callsBut, fakeServer, type Reply } from '../api/testing';
import { CommandRegistry } from '../commands/command-registry';
import { IssuePage } from '../issues/issue-page';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import {
  IDEA_PEOPLE,
  IDEA_PROJECT,
  IDEA_PROJECT_READER,
  ideaIssue,
  ideaState,
  pageBoard,
  STAGES,
} from './page-testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
/** Olek B., the business side, on the board (a Member binding of Ideas). */
const OLEK: Me = {
  ...PIOTR,
  user: { ...PIOTR.user, id: IDEA_PEOPLE.olek.id, name: 'Olek B.', email: 'olek@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
};
/** Ewa N., an organisation Member off the board: she reads the idea and changes nothing. */
const EWA: Me = {
  ...OLEK,
  user: { ...OLEK.user, id: IDEA_PEOPLE.ewa.id, name: 'Ewa N.', email: 'ewa@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: false, archived: false },
};
const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
/** What a screen reader takes: aria-hidden parts left out. */
const spoken = (node: Node | null | undefined): string =>
  !node
    ? ''
    : node.nodeType === Node.TEXT_NODE
      ? (node.textContent ?? '')
      : (node as Element).getAttribute?.('aria-hidden') === 'true'
        ? ''
        : [...node.childNodes].map(spoken).join(' ');

async function render(
  n: 3 | 21 | 5 | 11,
  {
    me = OLEK,
    project = IDEA_PROJECT,
    state = ideaState(n),
    comments = [],
    updates = [],
    deleted = false,
    routes = {},
  }: {
    me?: Me;
    project?: ProjectDetail;
    state?: IdeaState;
    comments?: ActivityItem[];
    updates?: StatusUpdate[];
    /** The idea was deleted: the Admin's read-only page of it (deleted issues design). */
    deleted?: boolean;
    routes?: Record<string, Reply | readonly Reply[]>;
  } = {},
) {
  const key = `IDEA-${n}`;
  const server = fakeServer({
    [`GET /issues/${key}`]: deleted
      ? { status: 404, body: { statusCode: 404, code: 'issue_not_found', message: '' } }
      : ok(ideaIssue(n)),
    [`GET /issues/${key}/deleted`]: ok({
      ...ideaIssue(n),
      deleted: { at: '2026-11-26T09:00:00.000Z', by: IDEA_PEOPLE.anna },
      restorable: true,
    }),
    'GET /projects/IDEA': ok(project),
    [`GET /issues/${key}/activity`]: ok({ items: comments, nextCursor: null }),
    [`GET /issues/${key}/activity?show=comments`]: ok({ items: comments, nextCursor: null }),
    [`GET /issues/${key}/updates?limit=20`]: ok({ items: updates, nextCursor: null }),
    'GET /projects/IDEA/people': ok({ items: Object.values(IDEA_PEOPLE) }),
    [`GET /issues/${key}/links`]: ok({ items: [] }),
    'GET /ideas': ok(pageBoard({ you: { onBoard: me !== EWA, admin: false } })),
    [`GET /ideas/${key}`]: ok(state),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      // Friday 27 November 2026, 10:00 (plan call 8).
      { provide: NOW, useValue: () => new Date('2026-11-27T10:00:00') },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key });
  await fixture.whenStable();
  await vi.waitFor(() =>
    expect(fixture.nativeElement.querySelector('app-idea-head')).not.toBeNull(),
  );
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (selector: string) => tidy(spoken(el.querySelector(selector)));
  const all = (selector: string) =>
    [...el.querySelectorAll(selector)].map((node) => tidy(spoken(node)));
  return { fixture, el, server, text, all };
}

describe('the idea’s page (ideas design, "The web: the idea’s page")', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('task 4.1: the deferred sections and the parts hidden', () => {
    it('loads the idea’s part, the chunk’s marker on its host', async () => {
      const { el } = await render(3);
      expect(el.querySelector('app-idea-head')?.classList).toContain('wl-idea-sections');
    });

    it('reads its crumbs as Ideas › the title, Ideas leading to the list under its own key (Ideas per project design, "Workspace › Ideas")', async () => {
      const { el, all } = await render(3);
      expect(
        all('nav[aria-label="Breadcrumb"] a, nav[aria-label="Breadcrumb"] [aria-current]'),
      ).toEqual(['Ideas', 'Drivers can work a whole shift without signal']);
      expect(el.querySelector('nav[aria-label="Breadcrumb"] a')?.getAttribute('href')).toBe(
        '/projects/IDEA/ideas',
      );
    });

    it('hides Type, Priority, Labels, Size, Sprint, Parent, the epic on the key line and Send to', async () => {
      const { el, all } = await render(3);
      const terms = all('app-details-rail dt');
      for (const hidden of ['Type', 'Priority', 'Labels', 'Size', 'Sprint', 'Parent', 'Status'])
        expect(terms).not.toContain(hidden);
      expect(el.querySelector('app-issue-header app-type-icon')).toBeNull();
      expect(el.querySelector('app-issue-header .epic')).toBeNull();
      expect(el.querySelector('app-issue-header .send')).toBeNull();
      expect(el.querySelector('app-issue-header .row')).toBeNull();
    });

    it('heads the page with the stage and the Area as kicker, the title, the pitch, the share and the latest update', async () => {
      const { el, text } = await render(3);
      expect([
        text('app-issue-header .keyline .stage'),
        tidy(el.querySelector('app-issue-header .keyline .dot')?.textContent),
        text('app-issue-header .keyline .in'),
      ]).toEqual(['Being built', '·', 'Driver app']);
      expect(el.querySelector('app-issue-header #status-button')).not.toBeNull();
      expect(text('h1')).toBe('Drivers can work a whole shift without signal');
      expect(text('app-idea-head .pitch')).toBe(
        'The driver app keeps the day’s stops, photos and signatures, and sends them the moment signal is back.',
      );
      expect(tidy(el.querySelector('app-idea-head .share-block .percent')?.textContent)).toBe(
        '37% done',
      );
      expect(el.querySelector('app-idea-head .share')?.getAttribute('aria-label')).toBe(
        '37% done, 20% in progress',
      );
      expect(tidy(el.querySelector('app-idea-head .share-line')?.textContent)).toBe(
        '20% in progress · from 27% a week ago · by the end of January, in two months',
      );
      expect(text('app-idea-head .now')).toBe(
        'On track Jan S. Tue 24 Nov Tunnel test passed at the Northgate depot; car parks are next week. Post an update',
      );
    });

    // Ideas review 4: "from … a week ago" only when the share grew since (ideas design, the row's "from" rule).
    it('leaves "from … a week ago" out when the share a week ago is today’s', async () => {
      const today = ideaState(3);
      const { el } = await render(3, {
        state: { ...today, delivery: { ...today.delivery!, doneWeekAgo: today.delivery!.done } },
      });
      expect(tidy(el.querySelector('app-idea-head .share-line')?.textContent)).toBe(
        '20% in progress · by the end of January, in two months',
      );
    });

    it('says the idea is not in delivery yet, and no update yet, when nothing is attached and nobody posted', async () => {
      const { el, text } = await render(21);
      expect(el.querySelector('app-idea-head .share-block')).toBeNull();
      expect(text('app-idea-head .not-yet')).toBe(
        'Not in delivery yet: someone on the board attaches the work that builds it.',
      );
      expect(text('app-idea-head .now')).toBe('No update yet. Post the first update');
    });

    it('shows the description after its pitch as “Why it matters, and for whom”', async () => {
      const { el, text } = await render(3);
      expect(text('app-description-card h2')).toBe('Why it matters, and for whom');
      const prose = text('app-description-card .prose');
      expect(prose.startsWith('Drivers lose signal in tunnels')).toBe(true);
      expect(prose).not.toContain('The driver app keeps the day’s stops');
      expect(el.querySelector('app-idea-head .raised')).toBeNull();
    });

    it('leaves the card out when there is nothing after the pitch, and says who raised it for which segments', async () => {
      const { el, text } = await render(21);
      expect(el.querySelector('app-description-card')).toBeNull();
      expect(text('app-idea-head .raised')).toBe('Raised by Olek B. for retail.');
    });

    it('ends “Raised by” with one full stop when the name ends with one', async () => {
      const { text } = await render(5);
      expect(text('app-idea-head .raised')).toBe('Raised by Anna K.');
    });

    it('heads Status updates with its lead, then the composer and the stream', async () => {
      const { el, text } = await render(3);
      expect(text('app-idea-body h2')).toBe('Status updates');
      expect(text('app-idea-body .lead')).toBe(
        'Anyone on the board posts one: the health now, and a sentence or two if there is something to say. The newest is what the list shows.',
      );
      expect(el.querySelector('app-update-stream .compose app-update-composer')).not.toBeNull();
      expect(text('app-update-stream ol.ups')).toBe(
        'Nobody has posted an update. The first one sets the health the list shows.',
      );
      const sections = [...el.querySelectorAll('.body > *')].map((node) =>
        node.tagName.toLowerCase(),
      );
      expect(sections.indexOf('app-description-card')).toBeLessThan(
        sections.indexOf('app-idea-body'),
      );
      expect(sections.indexOf('app-idea-body')).toBeLessThan(sections.indexOf('app-links-section'));
    });

    it('says to a reader that nobody has posted an update, with no composer', async () => {
      const { el, text } = await render(21, { me: EWA, project: IDEA_PROJECT_READER });
      await vi.waitFor(() => expect(text('app-update-stream ol.ups')).not.toBe(''));
      expect(text('app-update-stream ol.ups')).toBe('Nobody has posted an update.');
      expect(el.querySelector('app-update-stream app-update-composer')).toBeNull();
    });
  });

  describe('task 4.2: Details by role, the done forms and the reader’s', () => {
    it('lists Details in the design’s order by role, the groups behind hairlines, Key last in mono', async () => {
      const { el, all } = await render(3);
      expect(all('app-details-rail dt')).toEqual([
        'Health',
        'Stage',
        'Horizon',
        'Owner',
        'Raised by',
        'Impact',
        'Effort',
        'Category',
        'Confidence',
        'Goal',
        'Area',
        'Customer segments',
        'Customers',
        'Start',
        'Target',
        'Key',
      ]);
      const grouped = [...el.querySelectorAll('app-details-rail dl > div.group dt')].map((term) =>
        tidy(term.textContent),
      );
      expect(grouped).toEqual(['Impact', 'Goal', 'Start', 'Key']);
      // Two columns on a sheet 640 to 960 wide: who and what on the left, Goal opens the right.
      expect(
        [...el.querySelectorAll('app-details-rail dl > div.column-start dt')].map((term) =>
          tidy(term.textContent),
        ),
      ).toEqual(['Goal']);
      const rows = [...el.querySelectorAll('app-details-rail dl > div')];
      const row = (term: string) =>
        rows.find((each) => tidy(each.querySelector('dt')?.textContent) === term)!;
      expect(tidy(spoken(row('Health').querySelector('dd')))).toBe('On track');
      expect(tidy(spoken(row('Stage').querySelector('dd')))).toBe('Being built');
      expect(row('Key').querySelector('.key')?.textContent?.trim()).toBe('IDEA-3');
      // People on the board change the owner and the fields in place; Stage and Raised by are read; Health leads to the composer.
      expect(row('Owner').querySelector('app-select')).not.toBeNull();
      expect(row('Horizon').querySelector('app-select')).not.toBeNull();
      expect(row('Health').querySelector('app-select')).toBeNull();
      expect(row('Health').querySelector('button')?.getAttribute('aria-label')).toBe(
        'Health: On track. Post an update',
      );
      expect(row('Stage').querySelector('button, app-select')).toBeNull();
    });

    it('draws Impact and Effort as the scale’s ticks with the word, as the list’s rows do, and the other lists as words', async () => {
      const { el } = await render(3);
      const rows = [...el.querySelectorAll('app-details-rail dl > div')];
      const row = (term: string) =>
        rows.find((each) => tidy(each.querySelector('dt')?.textContent) === term)!;
      for (const [term, word] of [
        ['Impact', 'very high'],
        ['Effort', 'high'],
      ] as const) {
        expect(row(term).querySelector('app-select app-scale-ticks')).not.toBeNull();
        expect(tidy(row(term).querySelector('app-scale-ticks .word.shown')?.textContent)).toBe(
          word,
        );
      }
      for (const term of ['Horizon', 'Category', 'Confidence'])
        expect(row(term).querySelector('app-scale-ticks')).toBeNull();
    });

    it('draws an empty field with nothing at rest and “Set” for hover and focus, for people on the board', async () => {
      const { el } = await render(21);
      const rows = [...el.querySelectorAll('app-details-rail dl > div')];
      const goal = rows.find((each) => tidy(each.querySelector('dt')?.textContent) === 'Goal')!;
      const property = goal.querySelector('app-custom-field-property')!;
      expect(property.classList).toContain('quiet-empty');
      expect(tidy(property.querySelector('.none')?.textContent)).toBe('Set');
    });

    it('a Shipped idea keeps its share, signs its shipping note, and reads its Horizon', async () => {
      const { el, text, all } = await render(5);
      expect(el.querySelector('app-idea-head .share-block')).not.toBeNull();
      expect(text('app-idea-head .now')).toBe(
        'Shipped Tom R. Thu 12 Nov Live at every depot since 12 November; the spreadsheet is retired.',
      );
      const rows = [...el.querySelectorAll('app-details-rail dl > div')];
      const horizon = rows.find(
        (each) => tidy(each.querySelector('dt')?.textContent) === 'Horizon',
      )!;
      expect(horizon.querySelector('app-select')).toBeNull();
      expect(all('app-details-rail dt')[0]).toBe('Health');
    });

    it('a Not doing idea draws no share and no state line, the reason signed under the header', async () => {
      const { el, text } = await render(11);
      expect(el.querySelector('app-idea-head .share-block')).toBeNull();
      expect(el.querySelector('app-idea-head .not-yet')).toBeNull();
      expect(el.querySelector('app-idea-head .now')).toBeNull();
      expect(text('app-idea-head .reason')).toBe(
        'Anna K. Tue 10 Nov Every customer we asked takes the digital note; printers at five depots would cost more than they save.',
      );
    });

    it('a person not on the board reads the page with the not-on-board line, no control and no empty field', async () => {
      const { el, text, all } = await render(21, { me: EWA, project: IDEA_PROJECT_READER });
      expect(text('app-idea-head .reader')).toBe(
        'You can read everything here; anyone on the board can add you to change it.',
      );
      expect(el.querySelector('app-details-rail app-select')).toBeNull();
      expect(el.querySelector('app-issue-header #status-button')).toBeNull();
      expect(all('app-details-rail dt')).toEqual([
        'Health',
        'Stage',
        'Horizon',
        'Owner',
        'Raised by',
        'Impact',
        'Effort',
        'Category',
        'Area',
        'Customer segments',
        'Customers',
        'Key',
      ]);
    });
  });
  describe('task 4.3: Status updates, the ways to the composer and Comments', () => {
    const field = (el: HTMLElement) =>
      el.querySelector<HTMLTextAreaElement>('app-update-stream app-update-composer textarea');
    const button = (el: HTMLElement, name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('button')].find(
        (each) => tidy(each.textContent) === name,
      );

    it('says "Post an update" under the latest update, which puts the caret in the composer', async () => {
      const { el, fixture } = await render(3);
      await vi.waitFor(() => expect(field(el)).not.toBeNull());
      expect(document.activeElement).not.toBe(field(el));
      const post = el.querySelector<HTMLButtonElement>('app-idea-head .now button.post')!;
      expect(tidy(post.textContent)).toBe('Post an update');
      post.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(field(el));
    });

    it('says "No update yet." with "Post the first update" on an idea with none', async () => {
      const { el, fixture } = await render(21);
      await vi.waitFor(() => expect(field(el)).not.toBeNull());
      expect(tidy(spoken(el.querySelector('app-idea-head .now')))).toBe(
        'No update yet. Post the first update',
      );
      el.querySelector<HTMLButtonElement>('app-idea-head .now button.post')!.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(field(el));
    });

    it('opens the composer from Details’ Health with a click', async () => {
      const { el, fixture } = await render(3);
      await vi.waitFor(() => expect(field(el)).not.toBeNull());
      const health = el.querySelector<HTMLButtonElement>('app-idea-health button')!;
      expect(health.getAttribute('aria-label')).toBe('Health: On track. Post an update');
      health.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(field(el));
    });

    it('offers a reader and a done idea no way to post', async () => {
      const reader = await render(3, { me: EWA, project: IDEA_PROJECT_READER });
      await vi.waitFor(() => expect(reader.el.querySelector('app-update-stream')).not.toBeNull());
      expect(reader.el.querySelector('app-idea-head button.post')).toBeNull();
      expect(reader.el.querySelector('app-idea-health button')).toBeNull();
      expect(field(reader.el)).toBeNull();
      TestBed.resetTestingModule();
      const shipped = await render(5);
      await vi.waitFor(() => expect(shipped.el.querySelector('app-update-stream')).not.toBeNull());
      expect(shipped.el.querySelector('app-idea-head button.post')).toBeNull();
      expect(field(shipped.el)).toBeNull();
    });

    it('lists "Post an update…" in the command menu after Comment, putting the caret in the composer', async () => {
      const { el, fixture } = await render(3);
      await vi.waitFor(() => expect(field(el)).not.toBeNull());
      const verbs = TestBed.inject(CommandRegistry).page()?.()?.verbs ?? [];
      const ids = verbs.map((verb) => verb.id);
      expect(ids.indexOf('post-update')).toBe(ids.indexOf('comment') + 1);
      const post = verbs.find((verb) => verb.id === 'post-update')!;
      expect(post.label).toBe('Post an update…');
      post.open?.({ title: null, returnTo: null });
      await fixture.whenStable();
      expect(document.activeElement).toBe(field(el));
    });

    it('shows Comments by default, with "Show the history" as the fold at its foot', async () => {
      const { el, fixture, server } = await render(3);
      await vi.waitFor(() =>
        expect(
          server.calls.some((call) => call.path === '/issues/IDEA-3/activity?show=comments'),
        ).toBe(true),
      );
      expect(server.calls.some((call) => call.path === '/issues/IDEA-3/activity')).toBe(false);
      const section = el.querySelector('app-activity-section')!;
      expect(tidy(section.querySelector('h2')?.textContent)).toBe('Comments');
      expect(section.querySelector('.wl-segmented')).toBeNull();
      button(el, 'Show the history')!.click();
      await vi.waitFor(() =>
        expect(server.calls.some((call) => call.path === '/issues/IDEA-3/activity')).toBe(true),
      );
      await fixture.whenStable();
      await vi.waitFor(() => expect(button(el, 'Hide the history')).toBeDefined());
    });
  });

  describe('task 4.5: the stage moves only through the move panel, its note the idea’s', () => {
    const label = (el: HTMLElement) =>
      tidy(el.querySelector('app-move-panel app-form-field label')?.textContent);
    async function moveTo(
      el: HTMLElement,
      fixture: { whenStable(): Promise<unknown> },
      name: string,
    ) {
      el.querySelector<HTMLButtonElement>('#status-button')!.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => tidy(item.textContent).includes(name))!
        .click();
      await fixture.whenStable();
    }

    it('asks why for Not doing, the note required, and what changed for customers for Shipped, optional', async () => {
      const { el, fixture } = await render(21);
      await moveTo(el, fixture, 'Not doing');
      expect(label(el)).toBe('Why not? Everyone on the board reads this.');
      expect(el.querySelector('app-move-panel textarea')?.hasAttribute('required')).toBe(true);
      el.querySelector<HTMLButtonElement>('app-move-panel button[appButton="line"]')!.click();
      await fixture.whenStable();
      await moveTo(el, fixture, 'Shipped');
      expect(label(el)).toBe('What changed for customers? (optional)');
    });

    // Integration 4: the flow found the header blank after the move; the reason is the idea's state's, read again when the stage changes.
    it('signs the reason under the header once the move to Not doing is answered', async () => {
      const notDoing = STAGES.closed;
      const reason = 'Drivers already scan returns at the depot.';
      const { el, fixture, server, text } = await render(21, {
        routes: {
          'POST /issues/IDEA-21/transition': ok({
            ...ideaIssue(21),
            status: notDoing,
            version: 3,
            transitions: [],
          }),
          'GET /ideas/IDEA-21': [
            ok(ideaState(21)),
            ok(
              ideaState(21, {
                doneWords: { note: reason, by: IDEA_PEOPLE.olek, at: '2026-11-27T09:30:00.000Z' },
              }),
            ),
          ],
        },
      });
      await moveTo(el, fixture, 'Not doing');
      const note = el.querySelector<HTMLTextAreaElement>('app-move-panel textarea')!;
      note.value = reason;
      note.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      // The move's answer held: the pill shows Not doing at once, and nothing reads the idea's state before the answer.
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        if (String(input).endsWith('/issues/IDEA-21/transition')) await held;
        return server.fetch(input, init);
      });
      el.querySelector<HTMLButtonElement>('app-move-panel [data-move]')!.click();
      await vi.waitFor(() => expect(text('app-issue-header .keyline')).toContain('Not doing'));
      const early = server.calls.filter((call) => call.path === '/ideas/IDEA-21').length;
      release();
      await vi.waitFor(() => expect(text('app-idea-head .reason')).toContain(reason));
      expect(early).toBe(1);
      // Read again after the move's answer, never while the pill already shows Not doing and the move is on its way.
      const order = server.calls.map((call) => `${call.method} ${call.path}`);
      expect(order.filter((call) => call === 'GET /ideas/IDEA-21')).toHaveLength(2);
      expect(order.lastIndexOf('GET /ideas/IDEA-21')).toBeGreaterThan(
        order.indexOf('POST /issues/IDEA-21/transition'),
      );
    });

    // Polish 11: a move saved, the idea's state not read (offline at that second): never the open form under the done pill.
    describe('when the state is not read again after a saved move', () => {
      const notDoing = STAGES.closed;
      const reason = 'Drivers already scan returns at the depot.';
      const after = async () => {
        const page = await render(21, {
          routes: {
            'POST /issues/IDEA-21/transition': ok({
              ...ideaIssue(21),
              status: notDoing,
              version: 3,
              transitions: [],
            }),
            'GET /ideas/IDEA-21': [
              ok(ideaState(21)),
              'offline',
              ok(
                ideaState(21, {
                  doneWords: { note: reason, by: IDEA_PEOPLE.olek, at: '2026-11-27T09:30:00.000Z' },
                }),
              ),
            ],
          },
        });
        await moveTo(page.el, page.fixture, 'Not doing');
        const note = page.el.querySelector<HTMLTextAreaElement>('app-move-panel textarea')!;
        note.value = reason;
        note.dispatchEvent(new Event('input'));
        await page.fixture.whenStable();
        page.el.querySelector<HTMLButtonElement>('app-move-panel [data-move]')!.click();
        await vi.waitFor(() =>
          expect(page.text('app-idea-head [role="alert"]')).toBe('The idea could not be read.'),
        );
        return page;
      };

      it('says the idea could not be read, with Try again, in place of the open form', async () => {
        const { el, text } = await after();
        expect(text('app-issue-header .keyline')).toContain('Not doing');
        expect(el.querySelector('app-idea-head .now')).toBeNull();
        expect(el.querySelector('app-idea-head button.post')).toBeNull();
        expect(el.querySelector('app-update-composer')).toBeNull();
        expect(text('app-idea-head app-page-state button')).toBe('Try again');
      });

      it('reads it once more when the page is next focused', async () => {
        const { el, text, server } = await after();
        el.querySelector<HTMLButtonElement>('app-idea-head app-page-state button')!.focus();
        window.dispatchEvent(new Event('focus'));
        await vi.waitFor(() => expect(text('app-idea-head .reason')).toContain(reason));
        expect(el.querySelector('app-idea-head app-page-state')).toBeNull();
        await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
        // Once: the open, the read that failed, the read on focus.
        expect(server.calls.filter((call) => call.path === '/ideas/IDEA-21')).toHaveLength(3);
      });

      it('reads it again on Try again', async () => {
        const { el, text, fixture } = await after();
        el.querySelector<HTMLButtonElement>('app-idea-head app-page-state button')!.click();
        await fixture.whenStable();
        await vi.waitFor(() => expect(text('app-idea-head .reason')).toContain(reason));
        expect(el.querySelector('app-idea-head app-page-state')).toBeNull();
        await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
      });
    });

    it('opens the move panel from the command menu’s Move too, never moving an idea without it', async () => {
      const { el, fixture, server } = await render(21);
      const registry = TestBed.inject(CommandRegistry);
      const move = registry
        .page()?.()
        ?.verbs.find((verb) => verb.id === 'move');
      const step = move?.step?.();
      const notDoing = step?.groups
        .flatMap((group) => group.options)
        .find((option) => option.label === 'Not doing');
      expect(await notDoing?.commit?.()).toBe(false);
      await fixture.whenStable();
      expect(label(el)).toBe('Why not? Everyone on the board reads this.');
      expect(callsBut(server.calls, 'seen').some((call) => call.method === 'POST')).toBe(false);
    });
  });

  // Integration 4: the review's points (a), (c) and (f), on the whole page.
  describe('one answer to "on the board", and nothing to act on where nothing can change', () => {
    const update = (by = IDEA_PEOPLE.olek): StatusUpdate => ({
      id: '019aa0c0-0000-7000-8000-000000007001',
      issueKey: 'IDEA-3',
      author: by,
      occurredAt: '2026-11-24T09:00:00.000Z',
      via: 'web',
      clientName: null,
      body: 'Tunnel test passed at the Northgate depot.',
      version: 1,
      editedAt: null,
      deleted: null,
      health: 'on_track',
    });
    const comment = (by = IDEA_PEOPLE.olek): ActivityItem => ({
      type: 'comment',
      id: '019aa0c0-0000-7000-8000-000000007101',
      issueKey: 'IDEA-3',
      author: by,
      occurredAt: '2026-11-25T09:00:00.000Z',
      via: 'web',
      clientName: null,
      body: 'Brackwater asked whether the car parks are in by January.',
      version: 1,
      editedAt: null,
      deleted: null,
      health: null,
    });
    const settled = async (el: HTMLElement) => {
      await vi.waitFor(() =>
        expect(el.querySelector('app-update-stream ol.ups > li')).not.toBeNull(),
      );
      await vi.waitFor(() =>
        expect(el.querySelector('app-activity-section li[id^="comment-"]')).not.toBeNull(),
      );
    };

    it('(a) gives a person off the board no menu on the comments, as on the updates', async () => {
      const { el } = await render(3, {
        me: EWA,
        project: IDEA_PROJECT_READER,
        updates: [update()],
        comments: [comment()],
      });
      await settled(el);
      expect([
        el.querySelectorAll('app-update-stream button.more').length,
        el.querySelectorAll('app-activity-section button.more').length,
      ]).toEqual([0, 0]);
    });

    it('(a) keeps the comments’ menu for a person on the board', async () => {
      const { el } = await render(3, { updates: [update()], comments: [comment()] });
      await settled(el);
      expect([
        el.querySelectorAll('app-update-stream button.more').length,
        el.querySelectorAll('app-activity-section button.more').length,
      ]).toEqual([1, 1]);
    });

    it('(c) on an archived board a member reads the archived banner, not the not-on-board line, and the page offers nothing to change', async () => {
      const { el, text } = await render(3, {
        project: { ...IDEA_PROJECT, archivedAt: '2026-11-26T09:00:00.000Z' },
        updates: [update()],
        comments: [comment()],
      });
      await settled(el);
      expect([
        text('app-banner.archived'),
        el.querySelector('app-idea-head .reader'),
        el.querySelector('app-idea-head button.post'),
        el.querySelector('app-idea-health button'),
        el.querySelector('app-update-composer'),
        el.querySelectorAll('app-update-stream button.more').length,
        el.querySelectorAll('app-activity-section button.more').length,
      ]).toEqual(['Ideas is archived. It is read-only.', null, null, null, null, 0, 0]);
    });

    it('(c) a deleted idea read by an Admin is read-only under its banner, with no not-on-board line', async () => {
      const { el, text } = await render(3, {
        project: { ...IDEA_PROJECT, role: 'Admin' },
        deleted: true,
      });
      await vi.waitFor(() => expect(el.querySelector('app-idea-head.shown')).not.toBeNull());
      expect([
        text('app-banner.deleted').startsWith('IDEA-3 was deleted by Anna K.'),
        el.querySelector('app-idea-head .reader'),
        el.querySelector('app-idea-head button.post'),
        el.querySelector('app-idea-health button'),
        el.querySelector('app-idea-body'),
      ]).toEqual([true, null, null, null, null]);
    });

    it('(f) leaves Status updates out on a Not doing idea nobody posted on; Delivered by stays', async () => {
      const { el } = await render(11);
      await vi.waitFor(() => expect(el.querySelector('app-delivered-by')).not.toBeNull());
      expect([
        el.querySelector('#idea-updates-heading'),
        el.querySelector('app-update-stream'),
        !!el.querySelector('app-idea-head .reason'),
      ]).toEqual([null, null, true]);
    });

    it('(f) keeps Status updates on a done idea with updates, and on an open idea with none', async () => {
      const shipped = await render(5);
      await vi.waitFor(() => expect(shipped.el.querySelector('app-delivered-by')).not.toBeNull());
      const shippedHeading = shipped.text('#idea-updates-heading');
      TestBed.resetTestingModule();
      const open = await render(21);
      await vi.waitFor(() => expect(open.el.querySelector('app-delivered-by')).not.toBeNull());
      expect([shippedHeading, open.text('#idea-updates-heading')]).toEqual([
        'Status updates',
        'Status updates',
      ]);
    });

    // Review of integration 4, point 1, as the owner ruled it: one change, at the answer. While the move is on its way only the pill changes; at the answer the page takes the done form at once, the composer gone with no room kept, the section's heading and stream staying for the visit.
    for (const [stage, attach] of [
      ['Not doing', false],
      ['Shipped', true],
    ] as const)
      it(`(f) moves an idea with no updates to ${stage} on its page in one change at the answer: only the pill before it, the done form at it with no room kept for the composer`, async () => {
        const note = 'Drivers already scan returns at the depot.';
        const { el, fixture, server, text } = await render(21, {
          routes: {
            'POST /issues/IDEA-21/transition': ok({
              ...ideaIssue(21),
              status: stage === 'Shipped' ? STAGES.done : STAGES.closed,
              version: 3,
              transitions: [],
            }),
            'GET /ideas/IDEA-21': [
              ok(ideaState(21)),
              ok(
                ideaState(21, {
                  doneWords: { note, by: IDEA_PEOPLE.olek, at: '2026-11-27T09:30:00.000Z' },
                }),
              ),
            ],
          },
        });
        await vi.waitFor(() => expect(el.querySelector('app-update-composer')).not.toBeNull());
        await vi.waitFor(() =>
          expect(el.querySelector('app-delivered-by .attach-button')).not.toBeNull(),
        );
        const parts = () => [
          el.querySelector('app-idea-head .not-yet'),
          el.querySelector('app-idea-head .now'),
          el.querySelector('app-idea-health button'),
          el.querySelector('app-update-stream .compose'),
          el.querySelector('app-delivered-by .attach-button'),
        ];
        const was = parts();
        const headWas = text('app-idea-head');
        el.querySelector<HTMLButtonElement>('#status-button')!.click();
        await fixture.whenStable();
        [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
          .find((item) => tidy(item.textContent).includes(stage))!
          .click();
        await fixture.whenStable();
        const field = el.querySelector<HTMLTextAreaElement>('app-move-panel textarea')!;
        field.value = note;
        field.dispatchEvent(new Event('input'));
        await fixture.whenStable();
        let release!: () => void;
        const held = new Promise<void>((done) => (release = done));
        let read!: () => void;
        const reading = new Promise<void>((done) => (read = done));
        let reads = 0;
        vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
          if (String(input).endsWith('/issues/IDEA-21/transition')) await held;
          if (String(input).endsWith('/ideas/IDEA-21')) {
            reads++;
            await reading;
          }
          return server.fetch(input, init);
        });
        el.querySelector<HTMLButtonElement>('app-move-panel [data-move]')!.click();
        // On its way: the pill shows the new stage; the header's text, Health's control, the composer and the Attach foot are the very same nodes, unchanged.
        await vi.waitFor(() => expect(text('app-issue-header .keyline')).toContain(stage));
        expect(parts()).toEqual(was);
        expect(was.every((part) => part !== null && part.isConnected)).toBe(true);
        expect(text('app-idea-head')).toBe(headWas);
        expect(text('app-idea-head .now')).toContain('No update yet.');
        // The move answered and the idea's state read again: until that read is in, the panel stays open and the open form stands, so the panel's close and the done form are one change.
        release();
        await vi.waitFor(() => expect(reads).toBe(1));
        expect([parts(), !!el.querySelector('app-move-panel')]).toEqual([was, true]);
        read();
        // At the answer, in the same turn: the signed note, no composer and nothing in its place, the Attach foot as the design says for the stage, the section's heading kept.
        await vi.waitFor(() => expect(text('app-idea-head')).toContain(note));
        const stream = el.querySelector<HTMLElement>('app-update-stream')!;
        expect([
          text(stage === 'Shipped' ? 'app-idea-head .now' : 'app-idea-head .reason'),
          !!el.querySelector('app-idea-head .not-yet') ||
            text('app-idea-head').includes('No update yet.'),
          !!el.querySelector('app-idea-health button'),
          el.querySelector('app-update-composer, app-update-stream .compose'),
          stream.firstElementChild?.matches('ol.ups'),
          text('app-update-stream li.none'),
          !!el.querySelector('app-delivered-by .attach-button'),
          text('#idea-updates-heading'),
          !!el.querySelector('app-move-panel'),
          reads,
        ]).toEqual([
          expect.stringContaining(note),
          false,
          false,
          null,
          true,
          'Nobody has posted an update.',
          attach,
          'Status updates',
          false,
          1,
        ]);
      });

    it('(f) gives a Not doing idea nobody posted on its Status updates when it is moved back to an open stage on its page, so "Post the first update" has its composer', async () => {
      const { el, fixture, server } = await render(11, {
        routes: {
          'POST /issues/IDEA-11/transition': ok({
            ...ideaIssue(11),
            status: STAGES.discovery,
            version: 3,
          }),
          'GET /ideas/IDEA-11': [ok(ideaState(11)), ok(ideaState(11, { doneWords: null }))],
        },
      });
      await vi.waitFor(() => expect(el.querySelector('app-delivered-by')).not.toBeNull());
      expect(el.querySelector('#idea-updates-heading')).toBeNull();
      el.querySelector<HTMLButtonElement>('#status-button')!.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
        .find((item) => tidy(item.textContent).includes('Being worked out'))!
        .click();
      await fixture.whenStable();
      let release!: () => void;
      const held = new Promise<void>((done) => (release = done));
      vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
        if (String(input).endsWith('/issues/IDEA-11/transition')) await held;
        return server.fetch(input, init);
      });
      el.querySelector<HTMLButtonElement>('app-move-panel [data-move]')?.click();
      // On its way: no composer and no Attach foot yet (the done form stands); at the answer both arrive together.
      await vi.waitFor(() =>
        expect(el.querySelector('app-issue-header .keyline')?.textContent).toContain(
          'Being worked out',
        ),
      );
      expect([
        !!el.querySelector('app-update-composer'),
        !!el.querySelector('app-delivered-by .attach-button'),
        !!el.querySelector('app-idea-head .reason'),
      ]).toEqual([false, false, true]);
      release();
      await vi.waitFor(() => expect(el.querySelector('app-update-composer')).not.toBeNull());
      expect([
        !!el.querySelector('app-delivered-by .attach-button'),
        !!el.querySelector('app-idea-head .reason'),
        !!el.querySelector('#idea-updates-heading'),
      ]).toEqual([true, false, true]);
    });
  });
});
