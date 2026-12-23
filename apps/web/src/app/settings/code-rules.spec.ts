import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { CodeProject, CodeRules, Me } from '@wilco/contracts';
import { fakeServer, type Reply } from '../api/testing';
import {
  CODE_NOW,
  CODE_PROJECT,
  CODE_PROJECT_NONE,
  CODE_RULES,
  CODE_RULES_EMPTY,
} from '../code/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA, PIOTR } from '../session/testing';
import { ToastService } from '../toasts/toast.service';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { NOW } from '../ui/format/now';
import { CodeSettingsSection } from './code-section';
import { workflowWarning } from './rule-words';
import { SettingsStore } from './settings.store';
import { CODE_REVIEW, FLEET_SETTINGS, IN_PROGRESS, settingsAs } from './testing';

const ok = (body: unknown): Reply => ({ status: 200, body });
const NO_TRIALS = ok({ openNow: false, trials: [] });

async function render(
  rules: CodeRules,
  {
    code = CODE_PROJECT as CodeProject,
    me = ANNA as Me,
    settings = FLEET_SETTINGS as unknown,
    more = {} as Record<string, Reply | readonly Reply[]>,
  } = {},
) {
  const server = fakeServer({
    'GET /projects/FLT/settings': ok(settings),
    'GET /projects/FLT/code': ok(code),
    'GET /projects/FLT/code/rules': ok(rules),
    'POST /projects/FLT/code/rules/preview': NO_TRIALS,
    ...more,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      SettingsStore,
      { provide: SessionClient, useValue: { me: () => Promise.resolve(me) } },
      { provide: NOW, useValue: () => CODE_NOW },
      { provide: ConfirmDialog, useValue: { confirm: vi.fn(() => Promise.resolve(true)) } },
    ],
  });
  await TestBed.inject(SessionStore).load();
  await TestBed.inject(SettingsStore).load('FLT');
  const toast = vi.spyOn(TestBed.inject(ToastService), 'show');
  const fixture = TestBed.createComponent(CodeSettingsSection);
  document.body.append(fixture.nativeElement as HTMLElement);
  await fixture.whenStable();
  const el = () => (fixture.nativeElement as HTMLElement).querySelector('app-code-rules')!;
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const button = (name: string) =>
    [...el().querySelectorAll('button')].find((b) => text(b) === name)!;
  return { el, text, button, fixture, calls: server.calls, toast };
}

describe('Settings › Code and environments: the rules', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document
      .querySelectorAll('app-code-settings, .cdk-overlay-container')
      .forEach((node) => node.remove());
  });

  it('offers the suggested set unticked, and turns on the ticked ones in one command', async () => {
    const { el, text, button, fixture, calls, toast } = await render(CODE_RULES_EMPTY, {
      more: { 'POST /projects/FLT/code/rules': ok(CODE_RULES) },
    });
    expect(text(el().querySelector('h3'))).toBe('Rules');
    expect(text(el().querySelector('.lead'))).toContain('Off until you turn one on.');
    expect(text(el().querySelector('.suggested h4'))).toBe('Suggested for Fleet’s statuses');
    expect([...el().querySelectorAll('.ticks li')].map((li) => text(li))).toEqual([
      'When a branch named with the key is pushed, move it to In progress Only forward',
      'When a pull request is ready for review, move it to Code review Only forward',
      'When a pull request is merged into main, move it to Ready for QA Only forward',
      'When a pull request is closed without merging, move it to In progress Forward or back, never out of Done',
    ]);
    const turnOn = button('Turn on the ticked rules');
    expect(turnOn.getAttribute('aria-disabled')).toBe('true');
    const boxes = el().querySelectorAll<HTMLInputElement>('.ticks input');
    for (const box of [boxes[1]!, boxes[2]!]) box.click();
    await fixture.whenStable();
    turnOn.click();
    await fixture.whenStable();
    const sent = calls.find(
      (call) => call.method === 'POST' && call.path === '/projects/FLT/code/rules',
    );
    expect(sent?.body).toEqual({
      version: 7,
      rules: [CODE_RULES_EMPTY.suggested[1], CODE_RULES_EMPTY.suggested[2]],
    });
    expect(toast).toHaveBeenCalledWith('The ticked rules are on.', 'done');
    expect(el().querySelectorAll('.rules > li')).toHaveLength(3);
  });

  it('lists each rule as its sentence with its direction, its switch and Recent folded; a switched-off rule says Off', async () => {
    // A run wilco gave up on after its tries says so as a plain line.
    const read = structuredClone(CODE_RULES);
    read.rules[1]!.recent.push({
      ...read.rules[1]!.recent[1]!,
      issue: { key: 'FLT-224', title: 'Depot scale reads zero' },
      reason: 'failed',
    });
    const { el, text, fixture } = await render(read);
    const rows = [...el().querySelectorAll('.rules > li')];
    expect(rows.map((row) => text(row.querySelector('.words')))).toEqual([
      'When a pull request is ready for review, move it to Code review Only forward',
      'When a pull request is merged into main, move it to Ready for QA Only forward',
      'When a pull request is closed without merging, move it to In progress Forward or back, never out of Done · Off',
    ]);
    expect(
      rows.map((row) => row.querySelector('[role="switch"]')?.getAttribute('aria-checked')),
    ).toEqual(['true', 'true', 'false']);
    // The switch is named by the rule's sentence.
    expect(rows[0]!.querySelector('[role="switch"]')?.getAttribute('aria-labelledby')).toBe(
      `rule-${CODE_RULES.rules[0]!.id}`,
    );
    expect(text(rows[0]!.querySelector('.nothing'))).toBe('Nothing yet.');
    rows[1]!.querySelector<HTMLButtonElement>('app-disclosure button')!.click();
    await fixture.whenStable();
    expect([...rows[1]!.querySelectorAll('.lines li')].map((li) => text(li))).toEqual([
      'Moved FLT-215 from Code review to Ready for QA #1128 · Tue 1 Dec',
      'FLT-221 stayed: another pull request for it is still open #1131 · Tue 1 Dec',
      'FLT-224 stayed: the rule kept failing on it #1131 · Tue 1 Dec',
    ]);
    // No counts anywhere.
    expect(text(el())).not.toMatch(/\d+ (issues|moves|times)/);
  });

  it('switches a rule off at once with the version shown', async () => {
    const off = structuredClone(CODE_RULES);
    off.rules[0]!.enabled = false;
    const { el, fixture, calls } = await render(CODE_RULES, {
      more: { [`PATCH /projects/FLT/code/rules/${CODE_RULES.rules[0]!.id}`]: ok(off) },
    });
    el().querySelector<HTMLButtonElement>('.rules > li [role="switch"]')!.click();
    await fixture.whenStable();
    expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({
      version: 7,
      enabled: false,
    });
    expect(el().querySelector('.rules > li [role="switch"]')?.getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('saves an edit of a rule a person switched off and leaves it off', async () => {
    const off = structuredClone(CODE_RULES);
    off.rules[0]!.enabled = false;
    const { el, text, fixture, calls, toast } = await render(off, {
      more: { [`PATCH /projects/FLT/code/rules/${off.rules[0]!.id}`]: ok(off) },
    });
    el().querySelector<HTMLButtonElement>('.rules > li .more')!.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('.cdk-overlay-container button')]
      .find((b) => text(b) === 'Edit')!
      .click();
    await fixture.whenStable();
    el().querySelector<HTMLButtonElement>('.rule-form button[type="submit"]')!.click();
    await fixture.whenStable();
    const sent = calls.find((call) => call.method === 'PATCH')?.body as Record<string, unknown>;
    expect(sent).toHaveProperty('rule');
    expect(sent).not.toHaveProperty('enabled');
    expect(toast).toHaveBeenCalledWith(
      `Rule ${off.rules[0]!.name} is saved and stays off.`,
      'done',
    );
  });

  it('adds a rule through the form: Into for a merge, Environment for reached, the dry run, Save', async () => {
    const trials = ok({
      openNow: false,
      trials: [
        {
          cause: {
            trigger: 'pr_merged',
            repository: 'dispatch-team/dispatch-web',
            number: 1127,
            title: null,
            url: null,
            login: 'jan-s',
            branch: 'main',
            environment: null,
            sha: null,
          },
          at: CODE_NOW.toISOString(),
          issue: { key: 'FLT-226', title: 'Pallet labels' },
          outcome: 'move',
          reason: null,
          from: 'Code review',
          to: 'Ready for QA',
        },
      ],
    });
    const { el, text, button, fixture, calls, toast } = await render(CODE_RULES, {
      more: {
        'POST /projects/FLT/code/rules/preview': trials,
        'POST /projects/FLT/code/rules': ok(CODE_RULES),
      },
    });
    button('Add a rule').click();
    await fixture.whenStable();
    const form = () => el().querySelector('.rule-form')!;
    expect(text(form().querySelector('h4'))).toBe('Add a rule');
    // A pull request trigger asks Into (optional); the move asks a status.
    expect(form().querySelector('input[name="into"]')).not.toBeNull();
    const into = form().querySelector<HTMLInputElement>('input[name="into"]')!;
    into.value = 'main';
    into.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect([...form().querySelectorAll('.tried li')].map((li) => text(li))).toEqual([
      '#1127 merged into main · just now FLT-226 would move from Code review to Ready for QA',
    ]);
    expect([...form().querySelectorAll('.radio')].map((r) => text(r))).toEqual([
      'Only forward Moves only to a later status. Recommended.',
      'Forward or back, never out of Done May move back too, but never an issue that is Done.',
      'Also out of Done This rule may reopen issues that are Done.',
    ]);
    form().querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    const sent = calls.find((c) => c.method === 'POST' && c.path === '/projects/FLT/code/rules');
    expect(sent?.body).toEqual({
      version: 7,
      rules: [
        {
          trigger: 'pr_ready',
          basePattern: 'main',
          environmentId: null,
          toStatusId: IN_PROGRESS.id,
          resolution: null,
          direction: 'forward',
        },
      ],
    });
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/is on\.$/), 'done');
  });

  it('says “Branch deleted” in the list, in Recent and in the form, which asks no branch and says when it moves', async () => {
    const read = structuredClone(CODE_RULES);
    read.rules[2] = {
      ...read.rules[2]!,
      name: 'Branch deleted',
      trigger: 'branch_deleted',
      enabled: true,
      recent: [
        {
          issue: { key: 'FLT-230', title: 'Depot scales read twice' },
          state: 'skipped',
          reason: 'has_pull_request',
          from: 'In progress',
          to: null,
          cause: {
            trigger: 'branch_deleted',
            repository: 'dispatch-team/dispatch-web',
            number: null,
            title: null,
            url: null,
            login: 'jan-s',
            branch: 'feature/flt-230-scales',
            environment: null,
            sha: null,
          },
          at: CODE_NOW.toISOString(),
        },
      ],
    };
    const { el, text, button, fixture } = await render(read);
    const row = el().querySelectorAll('.rules > li')[2]!;
    expect(text(row.querySelector('.words'))).toBe(
      'When a branch named with the key is deleted, move it to In progress Forward or back, never out of Done',
    );
    row.querySelector<HTMLButtonElement>('app-disclosure button')!.click();
    await fixture.whenStable();
    expect([...row.querySelectorAll('.lines li')].map((li) => text(li))).toEqual([
      'FLT-230 stayed: a pull request from its branch is open or merged feature/flt-230-scales · just now',
    ]);
    button('Add a rule').click();
    await fixture.whenStable();
    const form = () => el().querySelector('.rule-form')!;
    form().querySelector<HTMLButtonElement>('app-select button')!.click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(options.map((o) => text(o))).toEqual([
      'A branch named with the key is pushed',
      'A branch named with the key is deleted',
      'A pull request is opened as a draft',
      'A pull request is ready for review',
      'Someone is asked to review a pull request',
      'A pull request is merged into …',
      'A pull request is closed without merging',
      'The code reaches …',
    ]);
    options[1]!.click();
    await fixture.whenStable();
    expect(form().querySelector('input[name="into"]')).toBeNull();
    expect(text(form().querySelector('app-form-field .wl-hint'))).toBe(
      'Only when no pull request for the issue is open or merged.',
    );
  });

  it('turns the direction to “Forward or back” for “Branch deleted” until a person chooses one', async () => {
    const { el, fixture, button } = await render(CODE_RULES);
    button('Add a rule').click();
    await fixture.whenStable();
    const form = () => el().querySelector('.rule-form')!;
    const chosen = () =>
      [...form().querySelectorAll<HTMLInputElement>('input[name="direction"]')].find(
        (r) => r.checked,
      )?.value;
    const when = async (index: number) => {
      form().querySelector<HTMLButtonElement>('app-select button')!.click();
      await fixture.whenStable();
      document.querySelectorAll<HTMLElement>('[role="option"]')[index]!.click();
      await fixture.whenStable();
    };
    expect(chosen()).toBe('forward');
    // A deleted branch moves an issue back, so a rule to To do moves something.
    await when(1);
    expect(chosen()).toBe('back');
    // Another trigger again: back to the recommended "Only forward".
    await when(0);
    expect(chosen()).toBe('forward');
    // A direction the person chose stays.
    const reopen = form().querySelector<HTMLInputElement>(
      'input[name="direction"][value="reopen"]',
    )!;
    reopen.click();
    await fixture.whenStable();
    await when(1);
    expect(chosen()).toBe('reopen');
    await when(0);
    expect(chosen()).toBe('reopen');
  });

  it('keeps an edited rule’s own direction when its trigger turns to “Branch deleted”', async () => {
    const { el, text, fixture } = await render(CODE_RULES);
    el().querySelector<HTMLButtonElement>('.rules > li .more')!.click();
    await fixture.whenStable();
    [...document.querySelectorAll<HTMLButtonElement>('.cdk-overlay-container button')]
      .find((b) => text(b) === 'Edit')!
      .click();
    await fixture.whenStable();
    const form = () => el().querySelector('.rule-form')!;
    const chosen = () =>
      [...form().querySelectorAll<HTMLInputElement>('input[name="direction"]')].find(
        (r) => r.checked,
      )?.value;
    const was = chosen();
    form().querySelector<HTMLButtonElement>('app-select button')!.click();
    await fixture.whenStable();
    document.querySelectorAll<HTMLElement>('[role="option"]')[1]!.click();
    await fixture.whenStable();
    expect(chosen()).toBe(was);
  });

  it('lifts the toast above the open form’s Save and Cancel while they sit at the window’s bottom, where the toast is drawn (night look 2026-12-12)', async () => {
    // The shell's toast, one line, shown across the window's middle.
    const host = document.createElement('app-toasts');
    const toast = document.createElement('div');
    toast.className = 'toast';
    vi.spyOn(toast, 'getBoundingClientRect').mockReturnValue({
      left: 67,
      right: 323,
      height: 48,
    } as DOMRect);
    host.append(toast);
    document.body.append(host);
    const { el, button, fixture } = await render(CODE_RULES);
    button('Add a rule').click();
    await fixture.whenStable();
    const actions = el().querySelector<HTMLElement>('.rule-form .actions')!;
    const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');
    vi.spyOn(actions, 'getBoundingClientRect').mockReturnValue({
      top: innerHeight - 60,
    } as DOMRect);
    // Save, as wide as the form at 390.
    const save = vi.spyOn(button('Save'), 'getBoundingClientRect');
    save.mockReturnValue({
      left: 40,
      right: 350,
      top: innerHeight - 60,
      bottom: innerHeight - 20,
    } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('60px');
    // Higher up the window, the toast stays where it is.
    save.mockReturnValue({
      left: 40,
      right: 350,
      top: innerHeight - 400,
      bottom: innerHeight - 360,
    } as DOMRect);
    window.dispatchEvent(new Event('scroll'));
    expect(lift()).toBe('0px');
    button('Cancel').click();
    await fixture.whenStable();
    expect(lift()).toBe('');
    host.remove();
  });

  it('warns when the workflow leads to the status from only some statuses', () => {
    const statuses = FLEET_SETTINGS.project.statuses;
    expect(
      workflowWarning(
        CODE_REVIEW,
        statuses,
        [{ id: 't1', name: '', fromStatusId: IN_PROGRESS.id, toStatusId: CODE_REVIEW.id }],
        'en-US',
      ),
    ).toBe(
      'The workflow leads to Code review only from In progress. From anywhere else, this rule moves nothing.',
    );
    expect(
      workflowWarning(
        CODE_REVIEW,
        statuses,
        [{ id: 't1', name: '', fromStatusId: null, toStatusId: CODE_REVIEW.id }],
        'en-US',
      ),
    ).toBeNull();
    expect(workflowWarning(CODE_REVIEW, statuses, [], 'en-US')).toBe(
      'The workflow leads to Code review from no status. This rule moves nothing.',
    );
  });

  it('shows a Member the rules to read, nothing to change; before GitHub is connected says so', async () => {
    const member = await render(CODE_RULES, { me: PIOTR, settings: settingsAs('Member') });
    expect(member.el().querySelectorAll('.rules > li')).toHaveLength(3);
    expect(member.el().querySelector('.more, .add-rule')).toBeNull();
    expect(member.el().querySelector('[role="switch"]')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    // Rules left from before (a project with nothing else set up shows the steps instead).
    const none = await render(CODE_RULES, { code: CODE_PROJECT_NONE });
    expect(none.text(none.el().querySelector('.lead'))).toBe(
      'Rules hear GitHub; connect it first.',
    );
    expect(none.el().querySelector('.suggested, .more')).toBeNull();
  });

  it('waits for a ticked repository: no suggested set, one quiet line; rules that are on say they hear nothing yet', async () => {
    const unticked = {
      ...CODE_PROJECT,
      repositories: CODE_PROJECT.repositories.map((repo) => ({ ...repo, used: false })),
    };
    // An environment is left, so the page is as built.
    const empty = await render(CODE_RULES_EMPTY, { code: unticked });
    expect(empty.el().querySelector('.suggested, app-empty-state')).toBeNull();
    expect(empty.text(empty.el().querySelector('.none'))).toBe(
      'None. wilco moves no issue by itself.',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const on = await render(CODE_RULES, { code: unticked });
    expect(on.text(on.el().querySelector('.lead + .none'))).toBe(
      'They hear nothing until Fleet has a repository.',
    );
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    const heard = await render(CODE_RULES);
    expect(heard.el().querySelector('.none')).toBeNull();
  });
});
