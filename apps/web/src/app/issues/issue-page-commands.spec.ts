import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import type { Issue, ProjectDetail } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CommandRegistry,
  type CommandOption,
  type CommandStep,
  type CommandVerb,
  type PageCommands,
} from '../commands/command-registry';
import { DeletedIssues } from '../api/deleted-issues';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { readRecentIssues, rememberIssue } from '../commands/recent-issues';
import { rank } from '../shell/command-rank';
import { rootRows } from '../shell/command-rows';
import { IssuePage } from './issue-page';
import { IssueEditor } from './issue-editor';
import { IssueStore } from './issue.store';
import { CODE_PROJECT, DSP_260_WHERE } from '../code/testing';
import {
  EPICS,
  FLEET,
  HANDOVER,
  OFFLINE,
  PEOPLE,
  SPRINTS,
  fleetIssue,
  status,
  type,
} from './testing';
import { setRoute } from '../../route-testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
/** FLT-449 in Code review, assigned to Piotr, in the running Sprint 14: Fleet lets it go anywhere (its transitions are from any status). */
const REVIEW = fleetIssue({
  status: status('Code review'),
  assignee: PEOPLE.piotr,
  sprint: { number: 14, name: 'Sprint 14' },
});

/** The issue page on FLT-449 for Anna (an Admin of Fleet unless `project` says otherwise), with the people and the sprints read. */
async function render(
  issue: Issue = REVIEW,
  {
    project = FLEET,
    routes = {},
    copied,
    settle = true,
    hold,
  }: {
    project?: ProjectDetail;
    routes?: Record<string, Reply | readonly Reply[]>;
    copied?: boolean;
    settle?: boolean;
    /** Holds the issue's first answer until it settles. */
    hold?: Promise<void>;
  } = {},
) {
  const server = fakeServer({
    'GET /issues/FLT-449': ok(issue),
    'GET /projects/FLT': ok(project),
    'GET /issues/FLT-449/activity': ok({ items: [], nextCursor: null }),
    'GET /issues/FLT-449/links': ok({ items: [] }),
    'GET /projects/FLT/people': ok([PEOPLE.anna, PEOPLE.piotr, PEOPLE.jan]),
    'GET /projects/FLT/sprints': ok(SPRINTS),
    'GET /projects/FLT/epics?limit=100': ok(EPICS),
    ...routes,
  });
  let held = hold;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (held && String(input).endsWith('/issues/FLT-449')) {
      const wait = held;
      held = undefined;
      await wait;
    }
    return server.fetch(input, init);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'projects/:key/issues', children: [] }]),
      { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
      ...(copied === undefined ? [] : [{ provide: Clipboard, useValue: { copy: () => copied } }]),
    ],
  });
  await TestBed.inject(SessionStore).load();
  const fixture = TestBed.createComponent(IssuePage);
  setRoute('params', { key: 'FLT-449' });
  if (settle) await fixture.whenStable();
  else fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const commands = (): PageCommands | null => TestBed.inject(CommandRegistry).page()?.() ?? null;
  const verb = (id: string) => commands()?.verbs.find((each) => each.id === id);
  const step = (id: string): CommandStep => {
    const found = verb(id)?.step?.();
    if (!found) throw new Error(`No step for ${id}`);
    return found;
  };
  return { fixture, el, server, commands, verb, step };
}

/** A step's groups as labels and the option rows under them: label, sub, meta or days, a lock's reason. */
const shape = (step: CommandStep) =>
  step.groups.map((group) => ({
    label: group.label,
    options: group.options.map((option) =>
      [
        option.label,
        option.sub,
        option.meta ?? (option.daysLeft === undefined ? undefined : `${option.daysLeft} days`),
        option.locked,
        option.next ? '›' : undefined,
      ]
        .filter((part) => part !== undefined)
        .join(' | '),
    ),
  }));
const option = (step: CommandStep, label: string): CommandOption => {
  const found = step.groups.flatMap((group) => group.options).find((each) => each.label === label);
  if (!found) throw new Error(`No option ${label}`);
  return found;
};

describe('IssuePage, its commands for the command menu', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('Add to a release (release planning design, "The command menu")', () => {
    const where = (release: string | null, byFact = false) => ({
      'GET /projects/FLT/code': ok({ ...CODE_PROJECT, environments: [] }),
      'GET /issues/FLT-449/environments': ok({
        ...DSP_260_WHERE,
        release:
          release === null
            ? null
            : { name: release, state: 'planned', next: byFact, target: '2026-12-18', byFact },
      }),
    });

    it('offers the other planned releases, the next one marked, then No release; sets through the page with a toast and Undo', async () => {
      const MOVE = '019aa0c0-0000-7000-8000-0000000000aa';
      const { verb, step, server } = await render(REVIEW, {
        routes: {
          ...where('2.6'),
          'PUT /projects/FLT/release-issues': ok({ moved: ['FLT-449'], stayed: [], move: MOVE }),
        },
      });
      expect([verb('add-to-release')?.label, verb('add-to-release')?.value]).toEqual([
        'Add FLT-449 to a release…',
        { kind: 'text', text: '2.6' },
      ]);
      const picked = step('add-to-release');
      expect([picked.crumb, picked.placeholder, picked.scope]).toEqual([
        'Add FLT-449 to a release',
        'Pick a release',
        'Now in 2.6',
      ]);
      expect(shape(picked)).toEqual([
        {
          label: 'Releases in Fleet',
          options: [
            '2.5 | next · target Fri 11 Dec',
            '2.7 | no target yet',
            'No release | stays out until someone plans it',
          ],
        },
      ]);
      const two = option(picked, '2.5');
      expect(two.said).toBe('Added FLT-449 to 2.5.');
      expect(await two.commit?.()).toBe(true);
      expect(server.calls.find((call) => call.method === 'PUT')?.body).toEqual({
        release: '2.5',
        keys: ['FLT-449'],
      });
    });

    it('offers the next release itself to an issue in it by fact, which plans it there (release planning design: a change too)', async () => {
      const { verb, step } = await render(REVIEW, { routes: where('2.5', true) });
      expect(verb('add-to-release')?.value).toEqual({ kind: 'text', text: '2.5' });
      expect(shape(step('add-to-release'))[0]!.options).toEqual([
        '2.5 | next · target Fri 11 Dec',
        '2.6 | target Fri 18 Dec',
        '2.7 | no target yet',
        'No release | stays out until someone plans it',
      ]);
    });

    it('reads where the issue is again when a move takes it into Done and out, so the release that holds it by fact is named at once (flow fix review I1)', async () => {
      const joined = {
        ...DSP_260_WHERE,
        release: { name: '2.5', state: 'planned', next: true, target: null, byFact: true },
      };
      const done = {
        ...REVIEW,
        version: 4,
        status: status('Done'),
        resolvedAt: '2026-12-19T09:00:00.000Z',
      };
      const { step, server, fixture, verb } = await render(REVIEW, {
        routes: {
          'GET /projects/FLT/code': ok({ ...CODE_PROJECT, environments: [] }),
          'GET /issues/FLT-449/environments': [ok(DSP_260_WHERE), ok(joined), ok(DSP_260_WHERE)],
          'POST /issues/FLT-449/transition': [
            ok(done),
            ok({ ...REVIEW, version: 5, status: status('To do'), resolvedAt: null }),
          ],
        },
      });
      const reads = () =>
        server.calls.filter((call) => call.path === '/issues/FLT-449/environments').length;
      expect([reads(), verb('add-to-release')?.value]).toEqual([1, { kind: 'text', text: 'None' }]);
      expect(await option(step('move'), 'Done').commit?.()).toBe(true);
      await fixture.whenStable();
      expect([reads(), verb('add-to-release')?.value]).toEqual([2, { kind: 'text', text: '2.5' }]);
      expect(await option(step('move'), 'To do').commit?.()).toBe(true);
      await fixture.whenStable();
      expect([reads(), verb('add-to-release')?.value]).toEqual([3, { kind: 'text', text: 'None' }]);
    });

    it('says None as its value for an issue in no release, and offers no No release', async () => {
      const { verb, step } = await render(REVIEW, { routes: where(null) });
      expect(verb('add-to-release')?.value).toEqual({ kind: 'text', text: 'None' });
      expect(shape(step('add-to-release'))[0]!.options.at(-1)).toBe('2.7 | no target yet');
    });
  });

  it('offers the issue as the subject, loading, and no verb while the issue is on its way', async () => {
    let release = () => undefined as void;
    const hold = new Promise<void>((resolve) => (release = resolve));
    const { commands, fixture } = await render(REVIEW, { settle: false, hold });
    expect(commands()).toEqual({
      subject: { key: 'FLT-449', title: null },
      loading: true,
      verbs: [],
    });
    release();
    await fixture.whenStable();
    expect(commands()?.loading).toBeUndefined();
    expect(commands()?.verbs.length).toBe(9);
  });

  it('offers neither loading nor a verb for an issue that is not there', async () => {
    const { commands } = await render(REVIEW, {
      routes: {
        'GET /issues/FLT-449': {
          status: 404,
          body: { statusCode: 404, code: 'not_found', message: 'No.' },
        },
      },
    });
    expect(commands()).toEqual({ subject: { key: 'FLT-449', title: null }, verbs: [] });
  });

  it('offers Move, Assign, Add to a sprint, Parent, Copy, Edit, Comment, Link and Delete with their values, in that order', async () => {
    const { commands } = await render();
    expect(commands()?.subject).toEqual({
      key: 'FLT-449',
      title: 'Sign-in loop with single sign-on',
    });
    expect(
      commands()?.verbs.map((verb) => [verb.id, verb.label, verb.value, verb.keys ?? null]),
    ).toEqual([
      [
        'move',
        'Move FLT-449 to…',
        { kind: 'status', name: 'Code review', color: 'st-review' },
        null,
      ],
      ['assign', 'Assign FLT-449 to…', { kind: 'person', person: PEOPLE.piotr }, null],
      ['sprint', 'Add FLT-449 to a sprint…', { kind: 'text', text: 'Sprint 14' }, null],
      ['parent', 'Parent…', { kind: 'text', text: 'None' }, null],
      ['copy', 'Copy the line for your assistant', undefined, null],
      ['edit', 'Edit the description', undefined, 'E'],
      ['comment', 'Comment on FLT-449', undefined, null],
      ['link', 'Link FLT-449 to an issue…', undefined, 'L'],
      ['delete', 'Delete FLT-449…', undefined, null],
    ]);
    // Data changes only through a step: Copy, Edit, Comment and Link only open.
    const verbs = commands()?.verbs ?? [];
    expect(verbs.map((verb) => [verb.id, !!verb.step, !!verb.open])).toEqual([
      ['move', true, false],
      ['assign', true, false],
      ['sprint', true, false],
      ['parent', true, false],
      ['copy', false, true],
      ['edit', false, true],
      ['comment', false, true],
      ['link', false, true],
      ['delete', false, true],
    ]);
    expect(verbs.find((verb) => verb.id === 'move')?.synonyms).toContain('done');
    expect(verbs.find((verb) => verb.id === 'comment')?.synonyms).toContain('reply');
    expect(verbs.find((verb) => verb.id === 'link')?.synonyms).toEqual([
      'blocks',
      'blocked',
      'duplicate',
      'relates',
      'dependency',
    ]);
  });

  it('offers no verb to a Viewer, nor in an archived project', async () => {
    const viewer = await render(REVIEW, { project: { ...FLEET, role: 'Viewer' } });
    expect(viewer.commands()?.verbs).toEqual([]);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const archived = await render(REVIEW, {
      project: { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
    });
    expect(archived.commands()?.verbs).toEqual([]);
  });

  it('offers no Move for an issue with no move left, nor while the page’s own move panel is open', async () => {
    const stuck = await render({ ...REVIEW, transitions: [] });
    expect(stuck.verb('move')).toBeUndefined();
    expect(stuck.verb('assign')).toBeDefined();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const { fixture, verb } = await render();
    fixture.debugElement
      .query(By.css('app-issue-work'))
      .injector.get(IssueEditor)
      .startMove(status('Done'));
    await fixture.whenStable();
    expect(verb('move')).toBeUndefined();
  });

  it('offers no Copy for a done issue, and no Add to a sprint for a resolved one', async () => {
    const { verb, commands } = await render(
      fleetIssue({
        status: status('Done'),
        resolvedAt: '2026-11-20T09:00:00.000Z',
      }),
    );
    expect(commands()?.verbs.map((each) => each.id)).toEqual([
      'move',
      'assign',
      'parent',
      'edit',
      'comment',
      'link',
      'delete',
    ]);
    expect(verb('copy')).toBeUndefined();
  });

  it('offers no Edit while the description is being written', async () => {
    const { fixture, verb } = await render();
    expect(verb('edit')).toBeDefined();
    verb('edit')?.open?.({ title: null, returnTo: null });
    // The caret is in the text in the verb's own task, as after E: nothing awaited.
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('app-description-card textarea'),
    );
    await fixture.whenStable();
    expect(
      fixture.debugElement
        .query(By.css('app-issue-work'))
        .injector.get(IssueEditor)
        .editingDescription(),
    ).toBe(true);
    expect(verb('edit')).toBeUndefined();
  });

  it('copies the line and says so with the board’s toast, or says where to copy it from', async () => {
    const copied = await render(REVIEW, { copied: true });
    copied.verb('copy')?.open?.({ title: null, returnTo: null });
    expect([
      TestBed.inject(ToastService).message(),
      TestBed.inject(ToastService).current()?.tone,
    ]).toEqual(['Line for FLT-449 copied. Paste it to your assistant.', 'done']);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const failed = await render(REVIEW, { copied: false });
    failed.verb('copy')?.open?.({ title: null, returnTo: null });
    expect([
      TestBed.inject(ToastService).message(),
      TestBed.inject(ToastService).current()?.tone,
    ]).toEqual(["The line could not be copied. Copy it from the issue's header.", 'failure']);
  });

  describe('Move', () => {
    it('lists the allowed statuses forward first, then done, then back, the rest locked, and preselects the forward one', async () => {
      const issue: Issue = {
        ...REVIEW,
        transitions: [
          {
            id: '019aa0c0-0000-7000-8000-000000000901',
            name: 'Send to QA',
            fromStatusId: status('Code review').id,
            toStatusId: status('Ready for QA').id,
          },
          {
            id: '019aa0c0-0000-7000-8000-000000000902',
            name: 'Closed',
            fromStatusId: null,
            toStatusId: status('Closed').id,
          },
          {
            id: '019aa0c0-0000-7000-8000-000000000903',
            name: 'In progress',
            fromStatusId: null,
            toStatusId: status('In progress').id,
          },
        ],
      };
      const { step } = await render(issue);
      const move = step('move');
      expect([move.crumb, move.placeholder, move.scope, move.nothingSelected]).toEqual([
        'Move FLT-449 to',
        'Pick a status',
        'Now Code review',
        'Pick a status.',
      ]);
      expect(shape(move)).toEqual([
        {
          label: 'From Code review, the workflow allows',
          options: [
            'Ready for QA | Send to QA',
            'Closed | Asks for a resolution | ›',
            'In progress | Back a step',
          ],
        },
        {
          label: 'Not from Code review',
          options: [
            'To do | not allowed from Code review',
            'Reopened | not allowed from Code review',
            'In QA | not allowed from Code review',
            'Done | not allowed from Code review',
          ],
        },
      ]);
      expect(move.preselect).toBe(status('Ready for QA').id);
      // A locked status can never be committed.
      expect(option(move, 'To do').commit).toBeUndefined();
    });

    it('preselects nothing on a done issue, so ⌘K ↵ ↵ changes nothing there', async () => {
      const { step } = await render(fleetIssue({ status: status('Done') }));
      expect(step('move').preselect).toBeNull();
    });

    it('moves through the page’s handler, says the sentence only for a save, and puts focus on the heading when the status pill went', async () => {
      const { step, server, fixture, el } = await render(REVIEW, {
        routes: {
          'POST /issues/FLT-449/transition': ok({
            ...REVIEW,
            version: 4,
            status: status('Ready for QA'),
            transitions: [],
          }),
        },
      });
      const pill = el.querySelector<HTMLElement>('#status-button');
      pill?.focus();
      const move = option(step('move'), 'Ready for QA');
      expect(move.said).toBe('Moved FLT-449 to Ready for QA.');
      expect(await move.commit?.()).toBe(true);
      await fixture.whenStable();
      expect(server.calls.find((call) => call.path.endsWith('/transition'))?.body).toEqual({
        version: 3,
        toStatusId: status('Ready for QA').id,
      });
      expect([el.querySelector('#status-button'), document.activeElement]).toEqual([
        null,
        el.querySelector('h1'),
      ]);
    });

    it('answers false and lets the page say a conflict in its banner', async () => {
      const { step, fixture, el } = await render(REVIEW, {
        routes: {
          'POST /issues/FLT-449/transition': {
            status: 409,
            body: { statusCode: 409, code: 'version_conflict', message: 'Conflict.' },
          },
        },
      });
      expect(await option(step('move'), 'Ready for QA').commit?.()).toBe(false);
      await fixture.whenStable();
      expect(el.querySelector('app-conflict-banner')).not.toBeNull();
    });

    it('asks for a resolution in a step of its own with nothing preselected, and sends the one chosen', async () => {
      const { step, server } = await render(REVIEW, {
        routes: {
          'POST /issues/FLT-449/transition': ok({
            ...REVIEW,
            version: 4,
            status: status('Closed'),
            resolution: "Won't do",
          }),
        },
      });
      const resolution = option(step('move'), 'Closed').next?.();
      if (!resolution) throw new Error('No resolution step');
      expect([
        resolution.crumb,
        resolution.placeholder,
        resolution.scope,
        resolution.preselect,
        resolution.nothingSelected,
      ]).toEqual([
        'Closed',
        'Pick a resolution',
        'Closed asks how it ended',
        null,
        'Choose a resolution.',
      ]);
      expect(shape(resolution)).toEqual([
        { label: 'Resolutions of Closed', options: ['Duplicate', "Won't do", 'No repro'] },
      ]);
      const wont = option(resolution, "Won't do");
      expect(wont.said).toBe("Moved FLT-449 to Closed, Won't do.");
      expect(await wont.commit?.()).toBe(true);
      expect(server.calls.find((call) => call.path.endsWith('/transition'))?.body).toEqual({
        version: 3,
        toStatusId: status('Closed').id,
        resolution: "Won't do",
      });
    });
  });

  describe('Assign', () => {
    it('offers Unassigned, you, then the others, leaves the assignee out, and preselects you', async () => {
      const { step } = await render();
      const assign = step('assign');
      expect([assign.crumb, assign.placeholder, assign.scope, assign.nothingSelected]).toEqual([
        'Assign FLT-449 to',
        'Find a person',
        'Now Piotr',
        'Pick a person.',
      ]);
      expect(shape(assign)).toEqual([
        { label: 'People who can read Fleet', options: ['Unassigned', 'Anna K. (you)', 'Jan S.'] },
      ]);
      expect(assign.preselect).toBe(PEOPLE.anna.id);
      expect(assign.groups[0]?.options.map((each) => [each.said, each.glyph])).toEqual([
        ['FLT-449 is unassigned.', { kind: 'person', person: null }],
        ['Assigned FLT-449 to you.', { kind: 'person', person: PEOPLE.anna }],
        ['Assigned FLT-449 to Jan S.', { kind: 'person', person: PEOPLE.jan }],
      ]);
    });

    it('preselects nobody and offers no Unassigned when you are the assignee and nobody else is', async () => {
      const { step } = await render(fleetIssue({ assignee: PEOPLE.anna }));
      const assign = step('assign');
      expect([assign.scope, assign.preselect]).toEqual(['Now Anna K.', null]);
      expect(shape(assign)[0]?.options).toEqual(['Unassigned', 'Piotr', 'Jan S.']);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const nobody = await render(fleetIssue());
      expect(nobody.step('assign').scope).toBe('Now unassigned');
      expect(shape(nobody.step('assign'))[0]?.options).toEqual([
        'Anna K. (you)',
        'Piotr',
        'Jan S.',
      ]);
    });

    it('assigns through the rail’s handler with the version', async () => {
      const { step, server } = await render(REVIEW, {
        routes: { 'PATCH /issues/FLT-449': ok({ ...REVIEW, version: 4, assignee: PEOPLE.anna }) },
      });
      expect(await option(step('assign'), 'Anna K. (you)').commit?.()).toBe(true);
      expect(server.calls.find((call) => call.method === 'PATCH')?.body).toEqual({
        version: 3,
        assigneeId: PEOPLE.anna.id,
      });
    });
  });

  describe('Add to a sprint', () => {
    it('offers the backlog first and the open sprints but its own, each with its days, and preselects nothing', async () => {
      const { step } = await render(fleetIssue({ sprint: null }));
      const sprint = step('sprint');
      expect([
        sprint.crumb,
        sprint.placeholder,
        sprint.scope,
        sprint.preselect,
        sprint.nothingSelected,
      ]).toEqual([
        'Add FLT-449 to a sprint',
        'Pick a sprint',
        'Now in the backlog',
        null,
        'Pick a sprint.',
      ]);
      // Saturday 21 Nov: Sprint 14 runs to Thursday 26 Nov (4 working days); Sprint 15 begins on Friday 27 Nov. A sprint named by its number has no sub: "Sprint 15 | Sprint 15" said it twice.
      expect(shape(sprint)).toEqual([
        {
          label: 'Sprints in Fleet',
          options: ['Sprint 14 · active | 4 days', 'Sprint 15 | Begins on Fri 27 Nov'],
        },
      ]);
    });

    it('names a sprint with a name of its own by its number in the sub', async () => {
      const named = {
        ...SPRINTS,
        sprints: SPRINTS.sprints.map((each) =>
          each.number === 15 ? { ...each, name: 'Route stability' } : each,
        ),
      };
      const { step } = await render(fleetIssue({ sprint: null }), {
        routes: { 'GET /projects/FLT/sprints': ok(named) },
      });
      expect(shape(step('sprint'))[0]?.options[1]).toBe(
        'Route stability | Sprint 15 | Begins on Fri 27 Nov',
      );
    });

    it('is not offered for an issue in the backlog when no sprint is open, as its step would be empty, and is for one in a sprint', async () => {
      const none = { 'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [] }) };
      const backlog = await render(fleetIssue({ sprint: null }), { routes: none });
      expect(backlog.commands()?.verbs.map((verb) => verb.id)).not.toContain('sprint');
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const planned = await render(REVIEW, { routes: none });
      expect(shape(planned.step('sprint'))[0]?.options).toEqual(['Backlog']);
    });

    it('is not offered in a project with sprints off, whose issues carry no sprint, nor are its sprints read', async () => {
      const hidden: Issue = fleetIssue({});
      delete hidden.sprint;
      delete hidden.endedSprint;
      const { commands, server } = await render(hidden, {
        project: { ...FLEET, sprints: false },
        routes: {
          'GET /projects/FLT/sprints': ok({ ...SPRINTS, sprints: [], lastEnded: null, ended: [] }),
        },
      });
      expect(commands()?.verbs.map((verb) => verb.id)).not.toContain('sprint');
      expect(server.calls.map((call) => call.path)).not.toContain('/projects/FLT/sprints');
    });

    it('offers Backlog first for an issue in a sprint, leaves its own out, and says Last day on a sprint’s last day', async () => {
      const { step } = await render(REVIEW, {
        routes: { 'GET /projects/FLT/sprints': ok({ ...SPRINTS, today: '2026-11-26' }) },
      });
      const sprint = step('sprint');
      expect(sprint.scope).toBe('Now in Sprint 14');
      expect(shape(sprint)[0]?.options).toEqual(['Backlog', 'Sprint 15 | Begins on Fri 27 Nov']);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const last = await render(fleetIssue({ sprint: null }), {
        routes: { 'GET /projects/FLT/sprints': ok({ ...SPRINTS, today: '2026-11-26' }) },
      });
      expect(shape(last.step('sprint'))[0]?.options[0]).toBe('Sprint 14 · active | Last day');
    });

    it('plans through the rail’s handler and says where the issue went', async () => {
      const { step, server } = await render(REVIEW, {
        routes: {
          'POST /projects/FLT/order': ok({
            issues: [{ key: 'FLT-449', sprint: null, parent: null }],
          }),
        },
      });
      const backlog = option(step('sprint'), 'Backlog');
      expect(backlog.said).toBe('Moved FLT-449 to the backlog.');
      expect(await backlog.commit?.()).toBe(true);
      expect(server.calls.find((call) => call.path === '/projects/FLT/order')?.body).toEqual({
        keys: ['FLT-449'],
        sprint: null,
      });
    });
  });

  describe('Parent… (epics design, "The web: New issue and the command menu")', () => {
    it('offers No epic first and the epics but its own, each its tag, with the hint as their heading', async () => {
      const { step, verb } = await render({ ...REVIEW, parent: OFFLINE });
      // The verb's value is the epic's tag and name, as Move's is the status glyph and name.
      expect(verb('parent')?.value).toEqual({ kind: 'epic', epic: OFFLINE });
      const parent = step('parent');
      expect([
        parent.crumb,
        parent.placeholder,
        parent.scope,
        parent.preselect,
        shape(parent),
        parent.groups[0]?.options.map((each) => each.glyph),
      ]).toEqual([
        'Parent of FLT-449',
        'Find an epic',
        `Now in ${OFFLINE.title}`,
        null,
        [
          {
            label: 'Only epics of Fleet can be parents.',
            options: ['No epic', 'Depot handover | FLT-212'],
          },
        ],
        [
          { kind: 'icon', name: 'close' },
          { kind: 'epic', epic: HANDOVER },
        ],
      ]);
    });

    it('writes as the Parent row does, toast and Undo included', async () => {
      const { step, server } = await render(REVIEW, {
        routes: {
          'POST /projects/FLT/order': ok({
            issues: [{ key: 'FLT-449', sprint: REVIEW.sprint, parent: HANDOVER }],
            move: '019aa0c0-0000-7000-8000-000000000640',
          }),
        },
      });
      const toasts = TestBed.inject(ToastService);
      expect(await option(step('parent'), 'Depot handover').commit?.()).toBe(true);
      expect([
        server.calls.find((call) => call.path === '/projects/FLT/order')?.body,
        toasts.message(),
        toasts.current()?.action?.label,
      ]).toEqual([
        { keys: ['FLT-449'], parent: 'FLT-212' },
        'FLT-449 is now in Depot handover.',
        'Undo',
      ]);
    });

    it('is offered on a standard issue only, once the epics are read', async () => {
      const epic = await render(fleetIssue({ type: type('Epic') }));
      const onEpic = epic.verb('parent');
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const unread = await render(REVIEW, {
        routes: { 'GET /projects/FLT/epics?limit=100': { status: 500, body: '' } },
      });
      expect([onEpic, unread.verb('parent')]).toEqual([undefined, undefined]);
    });

    it('is taken away when the issue becomes an epic, its epics still read', async () => {
      const { fixture, verb } = await render();
      const before = verb('parent')?.label;
      fixture.debugElement
        .query(By.css('app-issue-work'))
        .injector.get(IssueStore)
        .issue.update((issue) => issue && { ...issue, type: type('Epic') });
      await fixture.whenStable();
      expect([before, verb('parent')]).toEqual(['Parent…', undefined]);
    });
  });

  describe('Colour… (epics design, "The web: New issue and the command menu")', () => {
    /** FLT-449 as a violet epic with one open issue, in Sprint 14. */
    const EPIC = {
      ...REVIEW,
      type: type('Epic'),
      epicColor: 'violet' as const,
      children: { todo: 1, inProgress: 0, done: 0 },
    };

    it('is offered on an epic to a project Admin in Parent’s place, its value the colour’s glyph and name', async () => {
      const { commands, verb } = await render(EPIC);
      expect([
        commands()?.verbs.map((each) => each.id),
        verb('colour')?.label,
        verb('colour')?.value,
        !!verb('colour')?.step,
      ]).toEqual([
        ['move', 'assign', 'sprint', 'colour', 'copy', 'edit', 'comment', 'link', 'delete'],
        'Colour…',
        { kind: 'epic', epic: { key: 'FLT-449', title: 'Violet', color: 'violet' } },
        true,
      ]);
    });

    it('offers the four other colours, each its glyph, nothing preselected', async () => {
      const { step } = await render(EPIC);
      const colour = step('colour');
      expect([
        colour.crumb,
        colour.placeholder,
        colour.scope,
        colour.preselect,
        shape(colour),
        colour.groups[0]?.options.map((each) => each.glyph),
      ]).toEqual([
        'Colour of FLT-449',
        'Pick a colour',
        'Now Violet',
        null,
        [{ label: 'Colours', options: ['Indigo', 'Plum', 'Olive', 'Moss'] }],
        (['indigo', 'plum', 'olive', 'moss'] as const).map((color) => ({
          kind: 'epic',
          epic: {
            key: 'FLT-449',
            title: color[0]?.toUpperCase() + color.slice(1),
            color,
          },
        })),
      ]);
    });

    it('saves by PATCH with epicColor and the version, shown at once', async () => {
      const { step, server, fixture, verb } = await render(EPIC, {
        routes: {
          'PATCH /issues/FLT-449': ok({ ...EPIC, epicColor: 'moss', version: EPIC.version + 1 }),
        },
      });
      const moss = option(step('colour'), 'Moss');
      const saving = moss.commit?.();
      const shown = fixture.debugElement
        .query(By.css('app-issue-work'))
        .injector.get(IssueStore)
        .issue()?.epicColor;
      expect([await saving, shown, moss.said]).toEqual([
        true,
        'moss',
        'Changed the colour of FLT-449 to Moss.',
      ]);
      await fixture.whenStable();
      expect([
        server.calls.find((call) => call.method === 'PATCH')?.body,
        verb('colour')?.value,
      ]).toEqual([
        { version: EPIC.version, epicColor: 'moss' },
        { kind: 'epic', epic: { key: 'FLT-449', title: 'Moss', color: 'moss' } },
      ]);
    });

    it('is offered neither to a Member, nor on a standard issue', async () => {
      const member = await render(EPIC, { project: { ...FLEET, role: 'Member' } });
      const memberIds = member.commands()?.verbs.map((each) => each.id);
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      const standard = await render();
      expect([memberIds, standard.verb('colour')]).toEqual([
        ['move', 'assign', 'sprint', 'copy', 'edit', 'comment', 'link'],
        undefined,
      ]);
    });
  });

  it('opens the composer from Comment, the caret in it, and offers no Comment while it is open', async () => {
    const { fixture, verb } = await render();
    expect(verb('comment')).toBeDefined();
    verb('comment')?.open?.({ title: null, returnTo: null });
    // The caret is in the plain text area in the verb's own task (the editor's chunk is not there yet), as after "Write a comment": nothing awaited, so a key typed next is never the page's E.
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('app-comment-composer textarea'),
    );
    await fixture.whenStable();
    expect([
      fixture.debugElement.query(By.css('app-issue-work')).injector.get(IssueEditor).composerOpen(),
      verb('comment'),
    ]).toEqual([true, undefined]);
  });

  it('opens the link picker from Link, the caret in its field, and offers no Link while it is open', async () => {
    const { fixture, verb } = await render();
    verb('link')?.open?.({ title: null, returnTo: null });
    // As L: the field is drawn and focused in the verb's own task, so a key typed next goes into it.
    expect(document.activeElement).toBe(
      fixture.nativeElement.querySelector('app-links-section input[role="combobox"]'),
    );
    await fixture.whenStable();
    expect(verb('link')).toBeUndefined();
  });

  it('follows the issue shown when the page moves from FLT-449 to FLT-450', async () => {
    const other = fleetIssue({
      id: '019aa0c0-0000-7000-8000-000000000501',
      key: 'FLT-450',
      title: 'Token expiry on a cold start',
      status: status('Done'),
      resolvedAt: '2026-11-20T09:00:00.000Z',
    });
    const { fixture, commands } = await render(REVIEW, {
      routes: {
        'GET /issues/FLT-450': ok(other),
        'GET /issues/FLT-450/activity': ok({ items: [], nextCursor: null }),
        'GET /issues/FLT-450/links': ok({ items: [] }),
      },
    });
    setRoute('params', { key: 'FLT-450' });
    await fixture.whenStable();
    expect(commands()?.subject).toEqual({ key: 'FLT-450', title: 'Token expiry on a cold start' });
    expect(commands()?.verbs.map((verb) => verb.label)).toEqual([
      'Move FLT-450 to…',
      'Assign FLT-450 to…',
      'Parent…',
      'Edit the description',
      'Comment on FLT-450',
      'Link FLT-450 to an issue…',
      'Delete FLT-450…',
    ]);
  });

  describe('Delete', () => {
    const dialogButton = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (button) => button.textContent?.trim() === name,
      );
    const toast = () => [
      TestBed.inject(ToastService).message(),
      TestBed.inject(ToastService).current()?.tone,
    ];
    /** Opens the verb and waits for the confirm dialog. */
    async function ask(verb: (id: string) => CommandVerb | undefined) {
      verb('delete')?.open?.({ title: null, returnTo: null });
      await vi.waitFor(() => expect(dialogButton('Delete issue')).toBeDefined());
    }

    afterEach(() =>
      document.querySelectorAll('.cdk-overlay-container').forEach((each) => each.remove()),
    );

    it('is offered to an Admin, typed only by its phrases, and only opens', async () => {
      const { verb } = await render();
      const found = verb('delete');
      expect(found?.typedOnly?.phrases).toEqual([
        'Delete FLT-449',
        'delete issue',
        'delete the issue',
        'remove issue',
      ]);
      expect([!!found?.open, !!found?.step]).toEqual([true, false]);
    });

    it('is found by typing "del" or "remove" in the issue’s group, never in the empty list', async () => {
      const { commands } = await render();
      const rows = rootRows({
        url: '/issues/FLT-449',
        projectKey: 'FLT',
        projects: null,
        projectsFailed: false,
        recentProjects: [],
        page: commands(),
        can: { defineFields: false, createProject: false },
        theme: { resolved: 'light', choice: 'light' },
        click: 'preview',
        recentIssues: [],
      });
      const found = (query: string) =>
        rank(query, rows).flatMap((group) =>
          group.rows.filter(({ row }) => row.id === 'verb-delete').map(() => group.group),
        );
      expect([found(''), found('del'), found('remove'), found('flt')]).toEqual([
        [],
        ['subject'],
        ['subject'],
        [],
      ]);
    });

    it('is not offered to a Member, a Viewer, nor in an archived project', async () => {
      for (const project of [
        { ...FLEET, role: 'Member' as const },
        { ...FLEET, role: 'Viewer' as const },
        { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
      ]) {
        const { verb } = await render(REVIEW, { project });
        expect(verb('delete')).toBeUndefined();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      }
    });

    it('asks in the confirm dialog with Cancel focused, and Cancel deletes nothing', async () => {
      const { verb, server } = await render();
      await ask(verb);
      expect(document.querySelector('[role="dialog"] h2')?.textContent?.trim()).toBe(
        'Delete FLT-449?',
      );
      expect(document.querySelector('[role="dialog"] p')?.textContent?.trim()).toBe(
        'FLT-449 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues.',
      );
      await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton('Cancel')));
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      expect(server.calls.some((call) => call.method === 'DELETE')).toBe(false);
      expect(TestBed.inject(Router).url).not.toBe('/projects/FLT/issues');
    });

    it('deletes, goes to the issue list, says so in a toast and leaves Recent', async () => {
      const { verb, server, fixture } = await render(REVIEW, {
        routes: { 'DELETE /issues/FLT-449': { status: 204 } },
      });
      rememberIssue(ANNA.user.id, {
        key: 'FLT-449',
        title: REVIEW.title,
        status: { name: 'Code review', color: 'st-review', category: 'in_progress' },
      });
      await ask(verb);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/projects/FLT/issues'));
      await fixture.whenStable();
      expect(
        server.calls.filter((call) => call.method === 'DELETE').map((call) => call.path),
      ).toEqual(['/issues/FLT-449']);
      expect(toast()).toEqual(['FLT-449 deleted.', 'done']);
      expect(readRecentIssues(ANNA.user.id).map((each) => each.key)).not.toContain('FLT-449');
    });

    it('stays when the issue is no longer there, and says so', async () => {
      const { verb, fixture } = await render(REVIEW, {
        routes: {
          'DELETE /issues/FLT-449': {
            status: 404,
            body: { statusCode: 404, code: 'issue_not_found', message: 'No.' },
          },
        },
      });
      await ask(verb);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      await fixture.whenStable();
      expect(toast()).toEqual(['FLT-449 is no longer there.', 'failure']);
      expect(TestBed.inject(Router).url).not.toBe('/projects/FLT/issues');
    });

    it('stays when refused for the role, says so, and reads the project again so the verb goes', async () => {
      const { verb, fixture } = await render(REVIEW, {
        routes: {
          'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, role: 'Member' })],
          'DELETE /issues/FLT-449': {
            status: 403,
            body: { statusCode: 403, code: 'forbidden', message: 'No.' },
          },
        },
      });
      await ask(verb);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      await fixture.whenStable();
      expect(toast()).toEqual(['You can no longer change issues in this project.', 'failure']);
      expect(TestBed.inject(Router).url).not.toBe('/projects/FLT/issues');
      expect(verb('delete')).toBeUndefined();
    });

    it('stays when it failed, says so, and puts focus on the heading', async () => {
      const { verb, fixture, el } = await render(REVIEW, {
        routes: { 'DELETE /issues/FLT-449': 'offline' },
      });
      await ask(verb);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
      await fixture.whenStable();
      expect(toast()).toEqual(['FLT-449 was not deleted. Try again.', 'failure']);
      await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
      expect(verb('delete')).toBeDefined();
    });
  });

  // Deleted issues plan tasks 3.1 to 3.3: "More for FLT-449" on the key line, the confirm's new body and its focus on every way out, and the delete toast's Undo.
  describe('Delete from “More for the issue”', () => {
    const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
    const dialogButton = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(
        (button) => button.textContent?.trim() === name,
      );
    const more = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('app-issue-header .keyline button.more');
    const press = (target: Element, key: string, keyCode: number) =>
      target.dispatchEvent(
        new KeyboardEvent('keydown', { key, keyCode, bubbles: true, cancelable: true }),
      );
    /** "⋯", then Delete issue…, then the confirm with Cancel focused. */
    async function ask(el: HTMLElement) {
      more(el)!.click();
      await vi.waitFor(() => expect(document.querySelector('[role="menuitem"]')).not.toBeNull());
      document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(dialogButton('Cancel')));
    }
    /** Deletes through the confirm and waits for it to close. */
    async function deleteIt(el: HTMLElement, fixture: { whenStable(): Promise<unknown> }) {
      await ask(el);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
    }
    const toast = () => {
      const current = TestBed.inject(ToastService).current();
      return current && [current.text, current.tone, current.action?.label];
    };

    afterEach(() =>
      document.querySelectorAll('.cdk-overlay-container').forEach((each) => each.remove()),
    );

    it('is drawn for an Admin (as organisation Owners and Admins read the project), named for the issue', async () => {
      const { el } = await render();
      expect(more(el)?.getAttribute('aria-label')).toBe('More for FLT-449');
    });

    it('is not drawn for a Member, a Viewer, nor in an archived project', async () => {
      for (const project of [
        { ...FLEET, role: 'Member' as const },
        { ...FLEET, role: 'Viewer' as const },
        { ...FLEET, archivedAt: '2026-11-20T09:00:00.000Z' },
      ]) {
        const { el } = await render(REVIEW, { project });
        expect(more(el)).toBeNull();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
      }
    });

    it('asks the same confirm as the command menu, naming where it can be restored', async () => {
      const { el, fixture, server } = await render();
      document.body.append(el);
      await ask(el);
      expect([
        dialog()?.querySelector('h2')?.textContent?.trim(),
        dialog()?.querySelector('p')?.textContent?.trim(),
      ]).toEqual([
        'Delete FLT-449?',
        'FLT-449 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues.',
      ]);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      expect(server.calls.some((call) => call.method === 'DELETE')).toBe(false);
    });

    it('adds the epic sentence for an epic, from the "⋯" and from the command menu alike', async () => {
      const epic = fleetIssue({
        type: FLEET.types[2]!,
        epicColor: 'violet',
        children: { todo: 1, inProgress: 0, done: 0 },
      });
      const { el, fixture, verb } = await render(epic);
      document.body.append(el);
      const body =
        'FLT-449 leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues. Its issues show no epic until it is restored.';
      await ask(el);
      expect(dialog()?.querySelector('p')?.textContent?.trim()).toBe(body);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      verb('delete')?.open?.({ title: null, returnTo: null });
      await vi.waitFor(() => expect(dialogButton('Delete issue')).toBeDefined());
      expect(dialog()?.querySelector('p')?.textContent?.trim()).toBe(body);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
    });

    it('puts focus back on the "⋯" after Cancel and after Escape', async () => {
      const { el, fixture } = await render();
      document.body.append(el);
      await ask(el);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(more(el)));
      await ask(el);
      press(document.activeElement!, 'Escape', 27);
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(more(el)));
    });

    it('hands focus straight to the "⋯" as the confirm closes with Cancel or Escape, never to the body for a frame', async () => {
      const { el, fixture } = await render();
      document.body.append(el);
      const confirm = TestBed.inject(ConfirmDialog);
      const ask_ = confirm.confirm.bind(confirm);
      const seen: (Element | null)[] = [];
      // Where focus is the moment the dialog has answered: before any render the page asks for after it.
      vi.spyOn(confirm, 'confirm').mockImplementation(async (request) => {
        const answer = await ask_(request);
        seen.push(document.activeElement);
        return answer;
      });
      await ask(el);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(seen).toHaveLength(1));
      await fixture.whenStable();
      await ask(el);
      press(document.activeElement!, 'Escape', 27);
      await vi.waitFor(() => expect(seen).toHaveLength(2));
      expect(seen).toEqual([more(el), more(el)]);
    });

    it('holds the "⋯" while the delete is on its way, as a comment’s, and lets it go when the delete is refused', async () => {
      let answer: (outcome: Awaited<ReturnType<IssueStore['deleteIssue']>>) => void = () =>
        undefined;
      vi.spyOn(IssueStore.prototype, 'deleteIssue').mockImplementation(
        () => new Promise((resolve) => (answer = resolve)),
      );
      const { el, fixture } = await render();
      document.body.append(el);
      expect(more(el)!.getAttribute('aria-disabled')).toBeNull();
      await ask(el);
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(more(el)!.getAttribute('aria-disabled')).toBe('true'));
      answer({ ok: false, reason: 'not_saved' });
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      expect(more(el)!.getAttribute('aria-disabled')).toBeNull();
    });

    it('leaves focus where the person put it after a Cancel, before the page rendered again (the menu opened anew)', async () => {
      const { el, fixture } = await render();
      document.body.append(el);
      const confirm = TestBed.inject(ConfirmDialog);
      const ask_ = confirm.confirm.bind(confirm);
      const elsewhere = el.querySelector<HTMLElement>('h1')!;
      elsewhere.tabIndex = -1;
      vi.spyOn(confirm, 'confirm').mockImplementation(async (request) => {
        const answer = await ask_(request);
        elsewhere.focus();
        return answer;
      });
      await ask(el);
      dialogButton('Cancel')!.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(elsewhere));
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(elsewhere);
    });

    it.each([
      [
        'gone (404)',
        {
          status: 404,
          body: { statusCode: 404, code: 'issue_not_found', message: 'No.' },
        } as Reply,
        'FLT-449 is no longer there.',
      ],
      ['failed', 'offline' as const, 'FLT-449 was not deleted. Try again.'],
    ])('refused as %s, the "⋯" still shown: says why, focus back on it', async (_, reply, said) => {
      const { el, fixture } = await render(REVIEW, { routes: { 'DELETE /issues/FLT-449': reply } });
      document.body.append(el);
      await deleteIt(el, fixture);
      expect(toast()).toEqual([said, 'failure', undefined]);
      await vi.waitFor(() => expect(document.activeElement).toBe(more(el)));
    });

    it.each([
      ['the role (403)', 403, 'forbidden', { role: 'Member' as const }],
      ['an archive', 409, 'project_archived', { archivedAt: '2026-11-27T09:00:00.000Z' }],
    ])(
      'refused for %s: the project read again takes the "⋯" away, focus on the heading',
      async (_, status, code, after) => {
        const { el, fixture } = await render(REVIEW, {
          routes: {
            'GET /projects/FLT': [ok(FLEET), ok({ ...FLEET, ...after })],
            'DELETE /issues/FLT-449': {
              status,
              body: { statusCode: status, code, message: 'No.' },
            },
          },
        });
        document.body.append(el);
        await deleteIt(el, fixture);
        expect(more(el)).toBeNull();
        await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
      },
    );

    it('from the command menu, a refusal puts focus on the heading, never the "⋯"', async () => {
      const { el, fixture, verb } = await render(REVIEW, {
        routes: { 'DELETE /issues/FLT-449': 'offline' },
      });
      document.body.append(el);
      verb('delete')?.open?.({ title: null, returnTo: null });
      await vi.waitFor(() => expect(dialogButton('Delete issue')).toBeDefined());
      dialogButton('Delete issue')!.click();
      await vi.waitFor(() => expect(dialog()).toBeNull());
      await fixture.whenStable();
      await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('h1')));
    });

    it('deleted: the issue list, "FLT-449 deleted." with Undo, which hands the restore to the root service with the list’s address', async () => {
      const { el, fixture } = await render(REVIEW, {
        routes: { 'DELETE /issues/FLT-449': { status: 204 } },
      });
      document.body.append(el);
      const undo = vi
        .spyOn(TestBed.inject(DeletedIssues), 'undoDelete')
        .mockResolvedValue(undefined);
      await deleteIt(el, fixture);
      await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/projects/FLT/issues'));
      expect(toast()).toEqual(['FLT-449 deleted.', 'done', 'Undo']);
      TestBed.inject(ToastService).current()?.action?.run();
      expect(undo.mock.calls).toEqual([['FLT-449', '/projects/FLT/issues']]);
    });
  });
});

// Ideas plan task 4.1: the command menu on an idea is the issue page's minus what the idea's page hides (ideas design, "The issue page's own parts on an idea").
describe('IssuePage commands, on an idea', () => {
  afterEach(() => vi.restoreAllMocks());
  it('offers no sprint and no parent, whatever has been read, and keeps the rest', async () => {
    const { commands } = await render(
      { ...REVIEW, projectKind: 'ideas' },
      {
        routes: {
          'GET /ideas': {
            status: 404,
            body: { statusCode: 404, code: 'ideas_board_not_found', message: '' },
          },
          'GET /ideas/FLT-449': {
            status: 404,
            body: { statusCode: 404, code: 'issue_not_found', message: '' },
          },
        },
      },
    );
    const ids = commands()?.verbs.map((each) => each.id) ?? [];
    expect(ids).not.toContain('sprint');
    expect(ids).not.toContain('parent');
    expect(ids).toEqual(expect.arrayContaining(['move', 'assign', 'edit', 'comment', 'link']));
  });

  // The idea's header has no "Copy line for assistant": that line starts a card (start_issue and its brief), and an idea is not started from one (ideas design, MCP). The menu agrees with the header; a delivery issue keeps both (the next test).
  it('offers no "Copy the line for your assistant" on an idea, as its header draws none', async () => {
    const { commands, el } = await render(
      { ...REVIEW, projectKind: 'ideas' },
      {
        routes: {
          'GET /ideas': {
            status: 404,
            body: { statusCode: 404, code: 'ideas_board_not_found', message: '' },
          },
          'GET /ideas/FLT-449': {
            status: 404,
            body: { statusCode: 404, code: 'issue_not_found', message: '' },
          },
        },
      },
    );
    const ids = commands()?.verbs.map((each) => each.id) ?? [];
    expect([ids.includes('copy'), el.querySelector('app-issue-header .copies')]).toEqual([
      false,
      null,
    ]);
  });

  it('keeps "Copy the line for your assistant" and the header’s button on the same open issue of a delivery project', async () => {
    const { commands, el } = await render(REVIEW);
    const ids = commands()?.verbs.map((each) => each.id) ?? [];
    const copies = [...el.querySelectorAll('app-issue-header .copies button')];
    expect([ids.includes('copy'), copies.map((b) => b.textContent?.trim())]).toEqual([
      true,
      ['Copy line for assistant', 'Copy branch name'],
    ]);
  });
});
