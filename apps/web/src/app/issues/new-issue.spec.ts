import { ToastService } from '../toasts/toast.service';
import { By } from '@angular/platform-browser';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ApiResult } from '../api/api-client';
import { fakeServer, type Reply } from '../api/testing';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import {
  NewIssueButton,
  opensOnKey,
  parseLabels,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';
import { FLEET, PEOPLE, SPRINTS, createInDialog, dialogClosed, newIssueDialog } from './testing';

describe('parseLabels', () => {
  it('splits on commas, trims, drops blanks and repeats, and refuses too many or too long', () => {
    expect(parseLabels(' auth, tablet,,auth ,')).toEqual(['auth', 'tablet']);
    expect(parseLabels('')).toEqual([]);
    expect(parseLabels(Array.from({ length: 21 }, (_, i) => `l${i}`).join(','))).toBeNull();
    expect(parseLabels('x'.repeat(51))).toBeNull();
  });
});

describe('opensOnKey', () => {
  const press = (init: KeyboardEventInit, target: Element = document.body) => {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'target', { value: target });
    return event;
  };
  it('opens on a bare C outside fields, menus and dialogs, never with a modifier or a dialog open', () => {
    const input = document.createElement('input');
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    const inMenu = menu.appendChild(document.createElement('button'));
    const trigger = document.createElement('button');
    trigger.setAttribute('aria-haspopup', 'dialog');
    const taken = press({ key: 'c' });
    taken.preventDefault();
    expect([
      opensOnKey(press({ key: 'c' }), 0),
      opensOnKey(press({ key: 'C' }), 0),
      opensOnKey(press({ key: 'c', metaKey: true }), 0),
      opensOnKey(press({ key: 'c', ctrlKey: true }), 0),
      opensOnKey(press({ key: 'c' }, input), 0),
      opensOnKey(press({ key: 'c' }, inMenu), 0),
      opensOnKey(press({ key: 'c' }), 1),
      opensOnKey(press({ key: 'x' }), 0),
      opensOnKey(press({ key: 'c' }, trigger), 0),
      opensOnKey(taken, 0),
    ]).toEqual([true, true, false, false, false, false, false, false, false, false]);
  });
});

@Component({
  imports: [NewIssueButton],
  template: `<app-new-issue-button
    [project]="project"
    [sprint]="sprint()"
    [submit]="submit"
    [refused]="refused"
    (created)="made.push($event)"
  />`,
})
class Host {
  readonly project = FLEET;
  readonly sprint = signal<number | null>(null);
  readonly made: NewIssueCreated[] = [];
  readonly refusals: string[] = [];
  readonly sent: Parameters<NewIssueSubmit>[0][] = [];
  answers: ApiResult<{ key: string }>[] = [];
  readonly submit: NewIssueSubmit = (body) => {
    this.sent.push(body);
    return Promise.resolve(
      this.answers.shift() ?? { ok: true, status: 201, data: { key: `FLT-${this.sent.length}` } },
    );
  };
  readonly refused = (message: string) => this.refusals.push(message);
}

const ok = (body: unknown): Reply => ({ status: 200, body });

async function render(routes: Record<string, Reply | readonly Reply[]> = {}) {
  const server = fakeServer({
    'GET /projects/FLT/people': ok([PEOPLE.piotr]),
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
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const host = fixture.componentInstance;
  const button = () =>
    (fixture.nativeElement as HTMLElement).querySelector(
      'app-new-issue-button button',
    ) as HTMLElement;
  const open = async () => {
    const dialog = await newIssueDialog(fixture);
    await vi.waitFor(() => expect(dialog.querySelector('app-select')).not.toBeNull());
    await fixture.whenStable();
    return dialog;
  };
  const type = (dialog: HTMLElement, selector: string, value: string) => {
    const field = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  return { fixture, host, server, button, open, type };
}

const escape = (dialog: HTMLElement) =>
  dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('NewIssueButton and its dialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((each) => each.replaceChildren());
  });

  it('opens with focus in Title, the project as a chip and the properties, and creates with every field', async () => {
    const { host, button, open, type, fixture } = await render();
    button().focus();
    const dialog = await open();
    expect([
      document.activeElement === dialog.querySelector('textarea.title'),
      dialog.querySelector('.chip .name')?.textContent?.trim(),
      dialog.closest('[role="dialog"]')?.getAttribute('aria-modal'),
      [...dialog.querySelectorAll('dt')].map((dt) => dt.textContent?.trim()),
    ]).toEqual([
      true,
      'Fleet',
      'true',
      ['Type', 'Priority', 'Size', 'Assignee', 'Labels', 'Sprint'],
    ]);
    type(dialog, 'textarea.description', 'Steps: open the map.');
    type(dialog, '.labels input', 'maps, ui');
    createInDialog(dialog, '  Dark map style  ');
    await fixture.whenStable();
    await dialogClosed();
    expect(host.sent).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/),
        title: 'Dark map style',
        description: 'Steps: open the map.',
        typeId: FLEET.types[0]!.id,
        priority: 'medium',
        size: null,
        assigneeId: null,
        labels: ['maps', 'ui'],
      },
    ]);
    expect(host.made).toEqual([{ key: 'FLT-1', sprint: null, sprintFailed: null, another: false }]);
    expect(document.activeElement).toBe(button());
  });

  it('says a missing title on its field and sends nothing', async () => {
    const { host, open, fixture } = await render();
    const dialog = await open();
    createInDialog(dialog, '   ');
    await fixture.whenStable();
    expect([host.sent.length, dialog.textContent]).toEqual([
      0,
      expect.stringContaining('Give the issue a title.'),
    ]);
  });

  it('toggles Create another from its words as from the switch, once a click', async () => {
    const { open, fixture } = await render();
    const dialog = await open();
    const toggle = dialog.querySelector('[role="switch"]') as HTMLElement;
    const states = [toggle.getAttribute('aria-checked')];
    (dialog.querySelector('.another .words') as HTMLElement).click();
    await fixture.whenStable();
    states.push(toggle.getAttribute('aria-checked'));
    toggle.click();
    await fixture.whenStable();
    states.push(toggle.getAttribute('aria-checked'));
    expect(states).toEqual(['false', 'true', 'false']);
  });

  it('writes the title in a text area of one row that wraps (it grows in the browser), and keeps it one line of text', async () => {
    const { open, type, fixture } = await render();
    const dialog = await open();
    const title = dialog.querySelector('.title') as HTMLTextAreaElement;
    type(dialog, 'textarea.title', 'Fuel card report '.repeat(12) + 'one\nline');
    await fixture.whenStable();
    expect([title.tagName, title.rows, title.value.includes('\n')]).toEqual(['TEXTAREA', 1, false]);
  });

  it('with Create another stays open, clears title and description, keeps the properties and says what it made', async () => {
    const { host, open, type, fixture } = await render();
    const dialog = await open();
    (dialog.querySelector('[role="switch"]') as HTMLElement).click();
    await fixture.whenStable();
    type(dialog, '.labels input', 'maps');
    type(dialog, 'textarea.description', 'Body');
    createInDialog(dialog, 'First');
    await fixture.whenStable();
    await vi.waitFor(() => expect(host.made.length).toBe(1));
    await fixture.whenStable();
    expect([
      (dialog.querySelector('textarea.title') as HTMLTextAreaElement).value,
      (dialog.querySelector('textarea.description') as HTMLTextAreaElement).value,
      (dialog.querySelector('.labels input') as HTMLInputElement).value,
      dialog.querySelector('.said')?.textContent?.trim(),
      document.activeElement === dialog.querySelector('textarea.title'),
    ]).toEqual(['', '', 'maps', 'Created FLT-1. Write the next one.', true]);
    createInDialog(dialog, 'Second');
    await fixture.whenStable();
    await vi.waitFor(() => expect(host.sent.length).toBe(2));
    // A new draft, a new id; the same draft after a failure would send its id again.
    expect(host.sent[1]!.id).not.toBe(host.sent[0]!.id);
    expect(host.sent[1]!.labels).toEqual(['maps']);
  });

  it('places the issue in the chosen sprint (the page default), and says it stayed in the backlog when that failed', async () => {
    const { host, open, fixture, server } = await render({
      'POST /projects/FLT/order': [
        ok({ issues: [] }),
        { status: 409, body: { statusCode: 409, code: 'sprint_ended', message: 'x' } },
      ],
    });
    host.sprint.set(15);
    fixture.detectChanges();
    let dialog = await open();
    createInDialog(dialog, 'First');
    await dialogClosed();
    dialog = await open();
    createInDialog(dialog, 'Second');
    await dialogClosed();
    expect(server.calls.filter((call) => call.method === 'POST').map((call) => call.body)).toEqual([
      { keys: ['FLT-1'], sprint: 15, at: 'bottom' },
      { keys: ['FLT-2'], sprint: 15, at: 'bottom' },
    ]);
    expect(host.made).toEqual([
      { key: 'FLT-1', sprint: 15, sprintFailed: null, another: false },
      {
        key: 'FLT-2',
        sprint: null,
        sprintFailed:
          'Created FLT-2 in the backlog: it could not be added to Sprint 15, because the sprint no longer takes it.',
        another: false,
      },
    ]);
  });

  it('shows refusals on their field or the error line, and sends the same id again', async () => {
    const { host, open, fixture } = await render();
    const refused = (fields: Record<string, string>): ApiResult<{ key: string }> => ({
      ok: false,
      status: 422,
      error: { statusCode: 422, code: 'validation_failed', message: 'x', fields },
    });
    host.answers = [
      refused({ labels: 'too_big' }),
      { ok: false, status: 0, error: { statusCode: 0, code: 'network', message: 'x' } },
    ];
    const dialog = await open();
    createInDialog(dialog, 'Dark map style');
    await vi.waitFor(() =>
      expect(dialog.textContent).toContain('Up to 20 labels, each at most 50 characters.'),
    );
    createInDialog(dialog, 'Dark map style');
    await vi.waitFor(() =>
      expect(dialog.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
        'The issue was not created. Try again.',
      ),
    );
    expect(host.sent[1]!.id).toBe(host.sent[0]!.id);
    await fixture.whenStable();
  });

  it('closes on a lost right and tells the page', async () => {
    const { host, open } = await render();
    host.answers = [
      { ok: false, status: 403, error: { statusCode: 403, code: 'forbidden', message: 'x' } },
    ];
    createInDialog(await open(), 'Dark map style');
    await dialogClosed();
    expect(host.refusals).toEqual(['Only people with access can add issues here.']);
  });

  it('closes on Escape or Cancel at once when nothing was typed, and asks first when something was', async () => {
    const { open, type, fixture } = await render();
    escape(await open());
    await dialogClosed();
    const dialog = await open();
    type(dialog, 'textarea.title', 'Half a thought');
    escape(dialog);
    await vi.waitFor(() => expect(document.querySelector('app-confirm-dialog')).not.toBeNull());
    const confirm = document.querySelector('app-confirm-dialog') as HTMLElement;
    await vi.waitFor(() => expect(confirm.textContent).toContain('Discard this issue?'));
    [...confirm.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === 'Keep writing')!
      .click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.querySelector('app-confirm-dialog')).toBeNull());
    expect(document.querySelector('app-new-issue-dialog')).not.toBeNull();
    [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Cancel')!.click();
    const discard = () =>
      [...document.querySelectorAll<HTMLElement>('app-confirm-dialog button')].find(
        (b) => b.textContent?.trim() === 'Discard',
      );
    await vi.waitFor(() => expect(discard()).toBeDefined());
    discard()!.click();
    await dialogClosed();
  });

  it('asks first when only Labels were typed, so what was typed there is not lost', async () => {
    const { open, type } = await render();
    const dialog = await open();
    type(dialog, '.labels input', 'mobile, sync');
    escape(dialog);
    await vi.waitFor(() =>
      expect(document.querySelector('app-confirm-dialog')?.textContent).toContain(
        'Discard this issue?',
      ),
    );
    expect(document.querySelector('app-new-issue-dialog')).not.toBeNull();
    [...document.querySelectorAll<HTMLElement>('app-confirm-dialog button')]
      .find((b) => b.textContent?.trim() === 'Discard')!
      .click();
    await dialogClosed();
  });

  it('says to reload when the dialog cannot be loaded (a stale tab, offline), and stays usable', async () => {
    const { fixture, button } = await render();
    const part = fixture.debugElement.query(By.directive(NewIssueButton))
      .componentInstance as unknown as { load: () => Promise<unknown> };
    part.load = () => Promise.reject(new Error('Failed to fetch dynamically imported module'));
    button().click();
    await vi.waitFor(() =>
      expect(TestBed.inject(ToastService).message()).toBe(
        'The New issue form could not be loaded. Reload the page and try again.',
      ),
    );
    expect(document.querySelector('app-new-issue-dialog')).toBeNull();
    expect(button().getAttribute('aria-busy')).not.toBe('true');
  });

  it('opens on C outside fields, and Ctrl+Enter anywhere creates', async () => {
    const { host, fixture } = await render();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('app-new-issue-dialog')).not.toBeNull());
    await fixture.whenStable();
    const dialog = document.querySelector('app-new-issue-dialog') as HTMLElement;
    const title = dialog.querySelector('textarea.title') as HTMLTextAreaElement;
    title.value = 'From the keyboard';
    title.dispatchEvent(new Event('input'));
    dialog
      .querySelector('textarea.description')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    await dialogClosed();
    expect(host.sent.map((body) => body.title)).toEqual(['From the keyboard']);
  });
});
