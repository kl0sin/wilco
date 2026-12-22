import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { IssuePage } from './issue-page';
import { FLEET, SPRINTS, fleetIssue, status } from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const NOT_SAVED = 'Your change was not saved. Try again.';
const MORE_FAILED = 'Earlier comments and changes could not be loaded. Try again.';

describe('IssuePage, what a save says', () => {
  afterEach(() => vi.restoreAllMocks());

  it('maps each outcome to its sentence and dismisses only its own', async () => {
    const anna = { id: ANNA.user.id, name: ANNA.user.name, image: null };
    const server = fakeServer({
      'GET /issues/FLT-449': ok(fleetIssue()),
      'GET /projects/FLT': ok(FLEET),
      'GET /issues/FLT-449/activity': ok({ items: [], nextCursor: 'c1' }),
      'GET /issues/FLT-449/activity?cursor=c1': { status: 500, body: '' },
      'GET /issues/FLT-449/links': ok({ items: [] }),
      'GET /projects/FLT/people': ok([anna]),
      'PATCH /issues/FLT-449': [
        { status: 422, body: { statusCode: 422, code: 'invalid', message: 'Refused.' } },
        ok(fleetIssue({ version: 4, assignee: anna })),
        ok(fleetIssue({ version: 5, assignee: anna, priority: 'low' })),
      ],
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ],
    });
    await TestBed.inject(SessionStore).load();
    const fixture = TestBed.createComponent(IssuePage);
    setRoute('params', { key: 'FLT-449' });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const toast = () => TestBed.inject(ToastService).message();
    /** The Assignee trigger's name: its label and the value it shows (aria-labelledby). */
    const assignee = () => {
      const row = [...el.querySelectorAll('dt')].find(
        (dt) => dt.textContent?.trim() === 'Assignee',
      );
      const ids = row?.nextElementSibling?.querySelector('button')?.getAttribute('aria-labelledby');
      return (ids ?? '')
        .split(' ')
        .map((id) => document.getElementById(id))
        .map((part) =>
          [...(part?.childNodes ?? [])]
            .filter((node) => node.nodeType !== Node.COMMENT_NODE)
            .filter((node) => (node as Element).getAttribute?.('aria-hidden') !== 'true')
            .map((node) => node.textContent)
            .join(''),
        )
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    };
    const pick = async (term: string, item: string) => {
      const row = [...el.querySelectorAll('dt')].find((dt) => dt.textContent?.trim() === term);
      row?.nextElementSibling?.querySelector('button')?.click();
      await fixture.whenStable();
      // The rail's pickers are listboxes (wave C decision 4); an option is named by its label.
      [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')]
        .find((option) => option.querySelector('.tw\\:sr-only')?.textContent?.trim() === item)
        ?.click();
      await fixture.whenStable();
    };

    await pick('Assignee', 'Anna K. (you)'); // refused, the reader named as in the list
    expect([toast(), assignee()]).toEqual([NOT_SAVED, 'Assignee: Unassigned']);
    await pick('Assignee', 'Unassigned'); // the value it has: closed, nothing saved
    expect(toast()).toBe(NOT_SAVED);
    await pick('Assignee', 'Anna K. (you)'); // saved
    expect([toast(), assignee()]).toEqual([null, 'Assignee: Anna K.']);

    [...el.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Show earlier comments and changes')
      ?.click();
    await fixture.whenStable();
    expect(toast()).toBe(MORE_FAILED);
    await pick('Priority', 'Low'); // saved, but the toast is not a save's
    expect(toast()).toBe(MORE_FAILED);
    expect(server.calls.filter((call) => call.method === 'PATCH')).toHaveLength(3);
  });
});

const conflict = (code: string, statusCode = 409): Reply => ({
  status: statusCode,
  body: { statusCode, code, message: 'Refused.' },
});

/** The issue page with Anna, an Admin of Fleet, on FLT-449 (To do, assigned to nobody, in no sprint); `routes` add to the issue's own. */
async function page(routes: Record<string, Reply | readonly Reply[]> = {}) {
  const server = fakeServer({
    'GET /issues/FLT-449': ok(fleetIssue()),
    'GET /projects/FLT': ok(FLEET),
    'GET /issues/FLT-449/activity': ok({ items: [], nextCursor: null }),
    'GET /issues/FLT-449/links': ok({ items: [] }),
    'GET /projects/FLT/people': ok([{ id: ANNA.user.id, name: ANNA.user.name, image: null }]),
    'GET /projects/FLT/sprints': ok(SPRINTS),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key: 'FLT-449' });
  await fixture.whenStable();
  // The handlers are the template's; the command menu reaches them through the page's commands. They are the issue's container's (issue preview plan, task 1b.2).
  const handlers = fixture.debugElement.query(By.css('app-issue-work')).componentInstance as {
    move(target: unknown, extra: object): Promise<boolean>;
    pick(change: object): Promise<boolean>;
    plan(sprint: number | null): Promise<boolean>;
  };
  const sent = (method: string) => server.calls.filter((call) => call.method === method);
  return { fixture, handlers, sent };
}

describe('IssuePage, its handlers answer whether they saved', () => {
  afterEach(() => vi.restoreAllMocks());

  it('answers true for a move that saved', async () => {
    const { handlers } = await page({
      'POST /issues/FLT-449/transition': ok(fleetIssue({ status: status('In progress') })),
    });
    expect(await handlers.move(status('In progress'), {})).toBe(true);
  });

  it('answers false for a move refused for a conflict, a workflow that no longer allows it, or the role', async () => {
    const { handlers } = await page({
      'POST /issues/FLT-449/transition': [
        conflict('version_conflict'),
        conflict('transition_not_allowed', 422),
        conflict('forbidden', 403),
      ],
    });
    expect(await handlers.move(status('In progress'), {})).toBe(false);
    expect(await handlers.move(status('In progress'), {})).toBe(false);
    expect(await handlers.move(status('In progress'), {})).toBe(false);
  });

  it('answers false for the same move asked again while the first is on its way, and sends it once', async () => {
    const { handlers, sent } = await page({
      'POST /issues/FLT-449/transition': ok(fleetIssue({ status: status('In progress') })),
    });
    const first = handlers.move(status('In progress'), {});
    const again = handlers.move(status('In progress'), {});
    expect(await again).toBe(false);
    expect(await first).toBe(true);
    expect(sent('POST').filter((call) => call.path.endsWith('/transition'))).toHaveLength(1);
  });

  it('answers true for a new assignee, and false with nothing sent for the one the issue has', async () => {
    const anna = { id: ANNA.user.id, name: ANNA.user.name, image: null };
    const { handlers, sent } = await page({
      'PATCH /issues/FLT-449': [
        ok(fleetIssue({ assignee: anna, version: 4 })),
        conflict('forbidden', 403),
      ],
    });
    expect(await handlers.pick({ assigneeId: anna.id })).toBe(true);
    expect(await handlers.pick({ assigneeId: anna.id })).toBe(false);
    expect(sent('PATCH')).toHaveLength(1);
    expect(await handlers.pick({ assigneeId: null })).toBe(false);
    expect(sent('PATCH')).toHaveLength(2);
  });

  it('answers true for another sprint, false with nothing sent for the one the issue is in, and false when refused', async () => {
    const { handlers, sent } = await page({
      'POST /projects/FLT/order': [
        ok({
          issues: [{ key: 'FLT-449', sprint: { number: 14, name: 'Sprint 14' }, parent: null }],
        }),
        conflict('sprint_not_open'),
      ],
    });
    const order = () => sent('POST').filter((call) => call.path === '/projects/FLT/order');
    expect(await handlers.plan(14)).toBe(true);
    expect(await handlers.plan(14)).toBe(false);
    expect(order()).toHaveLength(1);
    expect(await handlers.plan(15)).toBe(false);
    expect(order()).toHaveLength(2);
  });
});
