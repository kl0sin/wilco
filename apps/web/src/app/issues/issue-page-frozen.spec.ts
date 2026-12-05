import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ActivityItem, DeletedIssue, Issue, Me, ProjectDetail } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import { IDEA_PEOPLE, IDEA_PROJECT, ideaIssue, ideaState, pageBoard } from '../ideas/page-testing';
import { keepDraft } from '../session/drafts';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { NOW } from '../ui/format/now';
import { IssuePage } from './issue-page';
import { FLEET, SPRINTS, fleetIssue, issueLink } from './testing';
import { setRoute } from '../../route-testing';

/**
 * The issue page, frozen (issue preview plan, call 3 and task 1b.1): the page's DOM in every state, as a person's browser gets it (tags, every attribute but Angular's own, classes in order of name, text), against a file snapshot taken before the page's container was split out. A change to the page on purpose regenerates the snapshot in the same diff and says why.
 *
 * Two things are not the page's look and are left out: Angular's generated attributes and comment nodes, and the host of the page's container (`app-issue-work`, drawn with `display: contents`), whose children are read in its place. Ids made by a counter (menus, fields, the overlay) are numbered in the order they appear, and every attribute naming them follows, as are the counters at the end of a radio group's name and a menu trigger's stack, so the snapshot does not depend on which specs ran before; the page's own fixed ids and a comment's id stay as they are.
 */

const ok = (body: unknown): Reply => ({ status: 200, body });
const NOT_FOUND: Reply = {
  status: 404,
  body: { statusCode: 404, code: 'issue_not_found', message: 'Issue not found' },
};
/** Friday 27 November 2026, 10:00 (plan call 10). */
const CLOCK = new Date('2026-11-27T10:00:00');
const FIXED_IDS = new Set([
  'status-button',
  'description-edit',
  'details-heading',
  'title-input',
  'title-button',
  'move-heading',
  'idea-delivery-heading',
  'idea-updates-heading',
]);
const KEPT_ID = /^comment-[0-9a-f-]{36}$/;
/** Attributes whose value is a list of ids. */
const ID_REFS = new Set([
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'aria-owns',
  'aria-activedescendant',
  'aria-details',
  'aria-errormessage',
  'aria-flowto',
  'for',
  'list',
]);
const TRANSPARENT = new Set(['app-issue-work']);
/** Attributes whose value ends in a counter. */
const COUNTED = new Set(['name', 'data-cdk-menu-stack-id']);

/** The page's DOM as text, one element a line, indented by depth. */
function serialise(root: Element): string {
  const ids = new Map<string, string>();
  const idOf = (value: string) => {
    if (FIXED_IDS.has(value) || KEPT_ID.test(value)) return value;
    if (!ids.has(value)) ids.set(value, `id${ids.size + 1}`);
    return ids.get(value)!;
  };
  // A radio group's name and a menu trigger's stack end in a counter too: renumbered from 1, per attribute, in the order they appear.
  const counters = new Map<string, Map<string, number>>();
  const counted = (attribute: string, value: string) =>
    value.replace(/\d+$/, (n) => {
      const seen = counters.get(attribute) ?? new Map<string, number>();
      counters.set(attribute, seen);
      if (!seen.has(n)) seen.set(n, seen.size + 1);
      return String(seen.get(n));
    });
  // Numbered in document order, ids first, so a reference before its target reads the same.
  for (const element of root.querySelectorAll('[id]')) idOf(element.id);
  const lines: string[] = [];
  const walk = (node: Node, depth: number) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (text) lines.push(`${'  '.repeat(depth)}"${text}"`);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (TRANSPARENT.has(tag)) {
      for (const child of element.childNodes) walk(child, depth);
      return;
    }
    const attributes = [...element.attributes]
      .filter(
        ({ name }) =>
          !name.startsWith('_ngcontent') &&
          !name.startsWith('_nghost') &&
          !name.startsWith('ng-reflect') &&
          name !== 'ng-version',
      )
      .map(({ name, value }) => {
        if (name === 'class') value = value.split(/\s+/).filter(Boolean).sort().join(' ');
        else if (name === 'id') value = idOf(value);
        else if (COUNTED.has(name)) value = counted(name, value);
        else if (ID_REFS.has(name)) value = value.split(/\s+/).filter(Boolean).map(idOf).join(' ');
        return `${name}="${value}"`;
      })
      .sort();
    lines.push(`${'  '.repeat(depth)}<${[tag, ...attributes].join(' ')}>`);
    for (const child of element.childNodes) walk(child, depth + 1);
  };
  for (const child of root.childNodes) walk(child, 0);
  return `${lines.join('\n')}\n`;
}

type CommentItem = Extract<ActivityItem, { type: 'comment' }>;
type ChangeItem = Extract<ActivityItem, { type: 'change' }>;
const ANNA_REF = { id: ANNA.user.id, name: 'Anna K.', image: null };
const PIOTR_REF = { id: PIOTR.user.id, name: 'Piotr', image: null };
const MINE_ID = '019aa0c0-0000-7000-8000-000000000911';
const mine: CommentItem = {
  type: 'comment',
  id: MINE_ID,
  issueKey: 'FLT-449',
  author: ANNA_REF,
  occurredAt: '2026-11-26T09:00:00.000Z',
  via: 'web',
  clientName: null,
  body: 'Seen on the depot tablets too.',
  version: 1,
  editedAt: null,
  deleted: null,
  health: null,
};
const theirs: CommentItem = {
  ...mine,
  id: '019aa0c0-0000-7000-8000-000000000912',
  author: PIOTR_REF,
  occurredAt: '2026-11-25T09:00:00.000Z',
  body: 'It comes back after a restart.',
};
const created: ChangeItem = {
  type: 'change',
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:00:00.000Z',
  actor: ANNA_REF,
  via: 'web',
  clientName: null,
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};
const standard = fleetIssue({
  description: '# Steps\n\n1. Sign in on a tablet\n2. Wait for the loop',
  assignee: PIOTR_REF,
  priority: 'high',
  size: 'M',
  labels: ['auth', 'tablet'],
});
const epic = fleetIssue({
  title: 'Driver app works offline in tunnels and car parks',
  type: FLEET.types[2]!,
  epicColor: 'violet',
  children: { todo: 1, inProgress: 0, done: 1 },
});

/** The routes every delivery issue's page reads, for FLT-449 as `issue`. */
const fleetRoutes = (
  issue: Issue,
  project: ProjectDetail = FLEET,
): Record<string, Reply | readonly Reply[]> => ({
  'GET /issues/FLT-449': ok(issue),
  'GET /projects/FLT': ok(project),
  'GET /issues/FLT-449/activity': ok({ items: [mine, theirs, created], nextCursor: 'c1' }),
  'GET /issues/FLT-449/links': ok({
    items: [issueLink('FLT-451', 'blocks'), issueLink('FLT-452', 'relates', { done: true })],
  }),
  'GET /projects/FLT/people': ok([ANNA_REF, PIOTR_REF]),
  // The follow line (For you plan task 3.2): the page's one addition since the snapshot was taken.
  'GET /issues/FLT-449/follow': ok({ following: true, why: 'reported', hand: null, waiting: null }),
  'GET /projects/FLT/sprints': ok(SPRINTS),
  'GET /projects/FLT/epics?limit=100': ok({ items: [], complete: true }),
  'GET /projects/FLT/issues?epic=FLT-449&limit=100': ok({ items: [], nextCursor: null }),
});

/** Olek B. on the Ideas board; Ewa N. off it. */
const OLEK: Me = {
  ...PIOTR,
  user: { ...PIOTR.user, id: IDEA_PEOPLE.olek.id, name: 'Olek B.', email: 'olek@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: true, archived: false },
};
const EWA: Me = {
  ...OLEK,
  user: { ...OLEK.user, id: IDEA_PEOPLE.ewa.id, name: 'Ewa N.', email: 'ewa@example.com' },
  ideasBoard: { key: 'IDEA', onBoard: false, archived: false },
};
const ideaRoutes = (onBoard: boolean): Record<string, Reply> => ({
  'GET /issues/IDEA-3': ok(ideaIssue(3)),
  'GET /projects/IDEA': ok(onBoard ? IDEA_PROJECT : { ...IDEA_PROJECT, role: 'Viewer' }),
  'GET /issues/IDEA-3/activity': ok({ items: [], nextCursor: null }),
  'GET /issues/IDEA-3/activity?show=comments': ok({ items: [], nextCursor: null }),
  'GET /issues/IDEA-3/updates?limit=20': ok({ items: [], nextCursor: null }),
  'GET /projects/IDEA/people': ok({ items: Object.values(IDEA_PEOPLE) }),
  'GET /issues/IDEA-3/links': ok({ items: [] }),
  'GET /issues/IDEA-3/follow': ok({ following: false, why: null, hand: null, waiting: null }),
  'GET /ideas': ok(pageBoard({ you: { onBoard, admin: false } })),
  'GET /ideas/IDEA-3': ok(ideaState(3)),
});

/** Renders the page on `key` with `routes`, waits until `ready` holds (or only renders once, for the loading state), and answers its DOM as text. */
async function frozen(
  key: string,
  routes: Record<string, Reply | readonly Reply[]>,
  {
    me = ANNA,
    ready = () => true,
    hold = false,
  }: { me?: Me; ready?: (el: HTMLElement) => boolean; hold?: boolean } = {},
): Promise<string> {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    hold && String(input).endsWith(`/issues/${key}`)
      ? new Promise<Response>(() => undefined)
      : server.fetch(input, init),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } },
      { provide: NOW, useValue: () => CLOCK },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key: key });
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  if (hold) {
    fixture.detectChanges();
    return serialise(el);
  }
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(ready(el)).toBe(true);
  });
  await fixture.whenStable();
  return serialise(el);
}

const snapshot = (name: string) => `./issue-page-frozen/${name}.snap`;

describe('the issue page, frozen (issue preview plan, task 1b.1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    document.body.replaceChildren();
  });

  it('loading', async () => {
    const dom = await frozen('FLT-449', fleetRoutes(standard), { hold: true });
    await expect(dom).toMatchFileSnapshot(snapshot('loading'));
  });

  it('missing', async () => {
    const dom = await frozen(
      'FLT-404',
      { 'GET /issues/FLT-404': NOT_FOUND },
      {
        me: PIOTR,
        ready: (el) => !!el.querySelector('app-page-state[kind="missing"]'),
      },
    );
    await expect(dom).toMatchFileSnapshot(snapshot('missing'));
  });

  it('failed', async () => {
    const dom = await frozen(
      'FLT-449',
      { 'GET /issues/FLT-449': { status: 500, body: '' } },
      {
        ready: (el) => !!el.querySelector('app-page-state[kind="failed"]'),
      },
    );
    await expect(dom).toMatchFileSnapshot(snapshot('failed'));
  });

  it('ready: a standard issue with links and comments', async () => {
    const dom = await frozen('FLT-449', fleetRoutes(standard), {
      ready: (el) => el.querySelectorAll('li[applinkrow]').length === 2,
    });
    await expect(dom).toMatchFileSnapshot(snapshot('standard'));
  });

  it('ready: an epic with its section', async () => {
    const dom = await frozen('FLT-449', fleetRoutes(epic), {
      ready: (el) => !!el.querySelector('app-epic-section h2'),
    });
    await expect(dom).toMatchFileSnapshot(snapshot('epic'));
  });

  it('ready: an idea, for a person on the board', async () => {
    const dom = await frozen('IDEA-3', ideaRoutes(true), {
      me: OLEK,
      ready: (el) => !!el.querySelector('app-idea-body') && !el.querySelector('.idea-waiting'),
    });
    await expect(dom).toMatchFileSnapshot(snapshot('idea-on-board'));
  });

  it('ready: an idea, for a person off the board', async () => {
    const dom = await frozen('IDEA-3', ideaRoutes(false), {
      me: EWA,
      ready: (el) => !!el.querySelector('app-idea-body') && !el.querySelector('.idea-waiting'),
    });
    await expect(dom).toMatchFileSnapshot(snapshot('idea-off-board'));
  });

  it('ready: a Viewer', async () => {
    const dom = await frozen('FLT-449', fleetRoutes(standard, { ...FLEET, role: 'Viewer' }), {
      ready: (el) => el.querySelectorAll('li[applinkrow]').length === 2,
    });
    await expect(dom).toMatchFileSnapshot(snapshot('viewer'));
  });

  it('ready: an archived project', async () => {
    const archived = { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' };
    const dom = await frozen('FLT-449', fleetRoutes(standard, archived), {
      ready: (el) => !!el.querySelector('app-banner.archived'),
    });
    await expect(dom).toMatchFileSnapshot(snapshot('archived'));
  });

  it('deleted, for an Admin', async () => {
    const deleted: DeletedIssue = {
      ...standard,
      deleted: { at: '2026-11-27T08:00:00.000Z', by: ANNA_REF },
      restorable: true,
    };
    const dom = await frozen(
      'FLT-449',
      {
        ...fleetRoutes(standard),
        'GET /issues/FLT-449': NOT_FOUND,
        'GET /issues/FLT-449/deleted': ok(deleted),
      },
      { ready: (el) => !!el.querySelector('app-banner.deleted') },
    );
    await expect(dom).toMatchFileSnapshot(snapshot('deleted'));
  });

  it('ready: drafts Escape kept (the description, the composer and an edit)', async () => {
    keepDraft(
      ANNA.user.id,
      'FLT-449',
      JSON.stringify({ markdown: 'Half a thought', baseline: '', version: 3, closed: true }),
    );
    keepDraft(
      ANNA.user.id,
      'FLT-449#comment',
      JSON.stringify({
        markdown: 'Half a comment',
        id: '019aa0c0-0000-7000-8000-000000000990',
        closed: true,
      }),
    );
    keepDraft(
      ANNA.user.id,
      'FLT-449#comment-kept',
      JSON.stringify({ [MINE_ID]: { markdown: 'Checked twice.', version: 1 } }),
    );
    const dom = await frozen('FLT-449', fleetRoutes(standard), {
      ready: (el) => el.querySelectorAll('.kept').length === 3,
    });
    await expect(dom).toMatchFileSnapshot(snapshot('drafts-kept'));
  });
});
