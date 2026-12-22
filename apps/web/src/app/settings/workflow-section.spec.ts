import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Me, ProjectSettings, Status, Transition } from '@wilco/contracts';
import { fakeServer, holdWrites, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog, type ConfirmRequest } from '../ui/molecules/confirm-dialog';
import { SettingsStore } from './settings.store';
import {
  CLOSED,
  CODE_REVIEW,
  DONE,
  FLEET_DETAIL,
  FLEET_SETTINGS,
  IN_PROGRESS,
  IN_QA,
  READY_FOR_QA,
  REOPENED,
  TO_DO,
  answered,
  refused,
  settingsAs,
} from './testing';
import { WorkflowSection } from './workflow-section';

const ok = (body: unknown): Reply => ({ status: 200, body });
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const CONFLICT =
  'Somebody else changed these settings. Your change was not saved; check it and save again.';
const ALL = [TO_DO, REOPENED, IN_PROGRESS, CODE_REVIEW, READY_FOR_QA, IN_QA, DONE, CLOSED];
let rowId = 700;
const any = (to: Status): Transition => ({
  id: `019aa0c0-0000-7000-8000-000000000${++rowId}`,
  name: to.name,
  fromStatusId: null,
  toStatusId: to.id,
});
const from = (source: Status, to: Status): Transition => ({ ...any(to), fromStatusId: source.id });
/** The settings with these transitions (and statuses). */
const withRows = (transitions: Transition[], statuses: Status[] = ALL): ProjectSettings =>
  answered(FLEET_SETTINGS, { statuses, transitions });

async function render(
  routes: Record<string, Reply | readonly Reply[]>,
  options: { me?: Me; confirm?: boolean } = {},
) {
  const server = fakeServer(routes);
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  const asked: ConfirmRequest[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(options.me ?? ANNA) } },
      {
        provide: ConfirmDialog,
        useValue: {
          confirm: (request: ConfirmRequest) => {
            asked.push(request);
            return Promise.resolve(options.confirm ?? true);
          },
        },
      },
    ],
  });
  await TestBed.inject(SessionStore).load();
  const store = TestBed.inject(SettingsStore);
  await store.load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(WorkflowSection);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const settle = () => fixture.whenStable();
  const button = (name: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((node) => text(node) === name);
  const open = async (name: string) => {
    button(`Can reach ${name} from`)?.click();
    await settle();
    return [...el.querySelectorAll('fieldset')].find(
      (node) => text(node.querySelector('legend')) === `Can reach ${name} from`,
    );
  };
  const box = async (scope: Element | undefined, name: string) => {
    [...(scope?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]') ?? [])]
      .find((node) => text(node.closest('label')) === name)
      ?.click();
    await settle();
  };
  const summary = (name: string) =>
    text(
      el.querySelector(
        `[id="${button(`Can reach ${name} from`)?.getAttribute('aria-describedby')}"]`,
      ),
    );
  const bar = () => el.querySelector('app-save-bar [role="region"]');
  const puts = () => server.calls.filter((call) => call.method === 'PUT');
  return {
    fixture,
    el,
    store,
    toast,
    asked,
    settle,
    button,
    open,
    box,
    summary,
    bar,
    puts,
    section: fixture.componentInstance,
  };
}

const loaded = (settings: ProjectSettings = FLEET_SETTINGS) => ({
  'GET /projects/FLT/settings': ok(settings),
});

describe('WorkflowSection', () => {
  afterEach(() => vi.restoreAllMocks());

  it('starts from the stored workflow, with the statuses in order on top', async () => {
    const { el, summary, bar } = await render(
      loaded(
        withRows([
          ...ALL.filter((s) => s !== IN_QA).map(any),
          from(IN_PROGRESS, IN_QA),
          from(CODE_REVIEW, IN_QA),
        ]),
      ),
    );
    expect(text(el.querySelector('h2'))).toBe('Workflow');
    expect(text(el.querySelector('.lead'))).toBe(
      'Each status says where issues may come from. Moves not listed here are not offered.',
    );
    expect([...el.querySelectorAll('app-status-flow [role="listitem"]')].map(text)).toEqual(
      ALL.map((status) => status.name),
    );
    expect(summary('To do')).toBe('From any status');
    expect(summary('In QA')).toBe('From In progress, Code review');
    expect(bar()).toBeNull();
  });

  it('draws the statuses in the board’s order: a status added after Closed stands among the open ones, before Done', async () => {
    const waiting: Status = {
      ...IN_QA,
      id: '019aa0c0-0000-7000-8000-000000000409',
      name: 'Waiting for customer',
    };
    const statuses = [...ALL, waiting];
    const { el } = await render(loaded(withRows(statuses.map(any), statuses)));
    const board = [
      TO_DO,
      REOPENED,
      IN_PROGRESS,
      CODE_REVIEW,
      READY_FOR_QA,
      IN_QA,
      waiting,
      DONE,
      CLOSED,
    ];
    expect([...el.querySelectorAll('app-status-flow [role="listitem"]')].map(text)).toEqual(
      board.map((status) => status.name),
    );
    expect(
      [...el.querySelectorAll('button')].map(text).filter((name) => name?.startsWith('Can reach')),
    ).toEqual(board.map((status) => `Can reach ${status.name} from`));
  });

  it('shows the save bar once changed and sends every target once, then says Saved', async () => {
    const narrowed = withRows([
      ...ALL.filter((s) => s !== IN_QA).map(any),
      from(READY_FOR_QA, IN_QA),
    ]);
    const { open, box, bar, button, settle, puts, section, el } = await render({
      ...loaded(),
      'PUT /projects/FLT/workflow': ok(narrowed),
    });
    const fieldset = await open('In QA');
    await box(fieldset, 'Any status');
    expect(bar()).not.toBeNull();
    expect(section.dirty()).toBe(true);
    for (const name of ['To do', 'Reopened', 'In progress', 'Code review', 'Done', 'Closed'])
      await box(fieldset, name);
    button('Save')?.click();
    await settle();
    expect(puts().map((call) => call.body)).toEqual([
      {
        targets: ALL.map((status) => ({
          toStatusId: status.id,
          from: status === IN_QA ? [READY_FOR_QA.id] : 'any',
        })),
        version: 7,
      },
    ]);
    expect(section.dirty()).toBe(false);
    expect(text(el.querySelector('app-save-bar'))).toContain('Saved');
  });

  it('restores every move after its confirm, in the draft only', async () => {
    const { button, settle, asked, summary, puts, section } = await render(
      loaded(withRows([...ALL.filter((s) => s !== DONE).map(any), from(IN_QA, DONE)])),
    );
    button('Allow every move')?.click();
    await settle();
    expect(asked).toEqual([
      {
        heading: 'Allow every move?',
        body: 'Every status can then be reached from every other.',
        action: 'Allow every move',
        tone: 'default',
      },
    ]);
    expect(summary('Done')).toBe('From any status');
    expect(section.dirty()).toBe(true);
    expect(puts()).toEqual([]);
  });

  it('keeps the targets the person changed after a conflict and takes every other target from the reload', async () => {
    // Another Admin narrowed Done meanwhile; this person narrows In QA.
    const theirs = withRows([...ALL.filter((s) => s !== DONE).map(any), from(IN_QA, DONE)]);
    const { open, box, button, settle, toast, summary, section } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      'PUT /projects/FLT/workflow': refused(409, 'version_conflict', { version: 8 }),
    });
    const fieldset = await open('In QA');
    await box(fieldset, 'Any status');
    await box(fieldset, 'To do');
    button('Save')?.click();
    await settle();
    expect(toast).toHaveBeenCalledWith(CONFLICT);
    expect(summary('Done')).toBe('From In QA');
    expect(section.dirty()).toBe(true);
    // In QA keeps the person's sources: every other status but To do.
    button('Can reach In QA from')?.click();
    await settle();
    expect(summary('In QA')).toBe(
      'From Reopened, In progress, Code review, Ready for QA, Done, Closed',
    );
  });

  it('drops a status that is gone from the sources it kept, after a reload', async () => {
    const theirs = answered(FLEET_SETTINGS, {
      statuses: ALL.filter((s) => s !== REOPENED),
      transitions: ALL.filter((s) => s !== REOPENED).map(any),
    });
    const { open, box, button, settle, summary } = await render({
      'GET /projects/FLT/settings': [ok(FLEET_SETTINGS), ok(theirs)],
      'PUT /projects/FLT/workflow': refused(409, 'version_conflict', { version: 8 }),
    });
    const fieldset = await open('Done');
    await box(fieldset, 'Any status');
    for (const name of ['To do', 'In progress', 'Code review', 'Ready for QA', 'Closed'])
      await box(fieldset, name);
    button('Save')?.click();
    await settle();
    button('Can reach Done from')?.click();
    await settle();
    expect(summary('Done')).toBe('From In QA');
    expect(button('Can reach Reopened from')).toBeUndefined();
  });

  it('discards back to the stored workflow, with focus on Allow every move', async () => {
    const { open, box, button, settle, section, summary } = await render(loaded());
    const fieldset = await open('Done');
    await box(fieldset, 'Any status');
    button('Discard')?.click();
    await settle();
    expect(section.dirty()).toBe(false);
    button('Can reach Done from')?.click();
    await settle();
    expect(summary('Done')).toBe('From any status');
    expect(document.activeElement).toBe(button('Allow every move'));
  });

  it('asks before leaving with changes, and lets a clean page go', async () => {
    const { open, box, section, asked } = await render(loaded(), { confirm: false });
    expect(await section.canLeave()).toBe(true);
    expect(asked).toEqual([]);
    await box(await open('Done'), 'Any status');
    expect(await section.canLeave()).toBe(false);
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
  });

  // Review I3: only the workflow's own Save lets the person go without the question; another command on its way does not.
  it('lets the person leave while its Save is on its way, and still asks while another command is', async () => {
    const { open, box, section, asked, store, settle } = await render(
      { ...loaded(), 'PUT /projects/FLT/workflow': ok(FLEET_SETTINGS) },
      { confirm: false },
    );
    await box(await open('Done'), 'Any status');
    const release = holdWrites();
    const other = store.send('types-order', 'put', '/types/order', {});
    expect(await section.canLeave()).toBe(false);
    expect(asked.map((request) => request.heading)).toEqual(['Leave without saving?']);
    release();
    await other;
    await settle();
    const again = holdWrites();
    const saved = (section as unknown as { save(): Promise<void> }).save();
    expect(await section.canLeave()).toBe(true);
    expect(asked).toHaveLength(1);
    again();
    await saved;
  });

  it('is read-only for a Member: each status with its sources as text', async () => {
    const { el } = await render(
      loaded({
        ...settingsAs('Member'),
        project: {
          ...FLEET_DETAIL,
          role: 'Member',
          transitions: [...ALL.filter((s) => s !== READY_FOR_QA).map(any)],
        },
      }),
      { me: PIOTR },
    );
    expect(el.querySelectorAll('button, input').length).toBe(0);
    expect(el.querySelector('app-save-bar [role="region"]')).toBeNull();
    expect(text(el.querySelectorAll('app-transition-list li')[4])).toBe(
      'Ready for QA From nothing Nothing moves into Ready for QA.',
    );
  });
});
