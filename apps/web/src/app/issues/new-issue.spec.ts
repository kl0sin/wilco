import { Dialog } from '@angular/cdk/dialog';
import { ToastService } from '../toasts/toast.service';
import { By } from '@angular/platform-browser';
import { Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Editor } from '@tiptap/core';
import type { ProjectDetail } from '@wilco/contracts';
import { DescriptionEditor } from './description-editor';
import { DESCRIPTION_EDITOR } from './description-field';
import { provideRouter } from '@angular/router';
import type { ApiResult } from '../api/api-client';
import { fakeServer, type Reply } from '../api/testing';
import { setMenuLoading } from '../commands/menu-loading';
import { SessionClient } from '../session/session.client';
import { SessionStore } from '../session/session.store';
import { ANNA } from '../session/testing';
import { runningTransition } from '../ui/atoms/testing';
import { FakeXhr, provideFakeXhr, stored } from '../attachments/testing';
import {
  NewIssueButton,
  createdSaid,
  earlyNewIssue,
  opensOnKey,
  parseLabels,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';
import {
  EPICS,
  FLEET,
  OFFLINE,
  PEOPLE,
  SPRINTS,
  createInDialog,
  dialogClosed,
  fleetIssue,
  newIssueDialog,
} from './testing';

describe('parseLabels', () => {
  it('splits on commas, trims, drops blanks and repeats, and refuses too many or too long', () => {
    expect(parseLabels(' auth, tablet,,auth ,')).toEqual(['auth', 'tablet']);
    expect(parseLabels('')).toEqual([]);
    expect(parseLabels(Array.from({ length: 21 }, (_, i) => `l${i}`).join(','))).toBeNull();
    expect(parseLabels('x'.repeat(51))).toBeNull();
  });
});

describe('createdSaid', () => {
  it('says after what was made how many files were not added, one in a word (no “DSP-12. 1 file”), and nothing more when all were', () => {
    expect([0, 1, 2].map((notAdded) => createdSaid('Created DSP-12.', notAdded))).toEqual([
      'Created DSP-12.',
      'Created DSP-12. One file was not added.',
      'Created DSP-12. 2 files were not added.',
    ]);
  });

  it('names the one file refused or failed after Create, with the words its own toast says (review I2)', () => {
    expect([
      createdSaid('Created DSP-12.', {
        name: 'walkthrough.mp4',
        said: 'Too large: 25 MB at most.',
      }),
      createdSaid('Created DSP-12.', { name: 'handover.pdf', said: '' }),
    ]).toEqual([
      'Created DSP-12. walkthrough.mp4 was not added. Too large: 25 MB at most.',
      'Created DSP-12. handover.pdf was not added.',
    ]);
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
    [project]="project()"
    [sprint]="sprint()"
    [submit]="submit"
    [refused]="refused"
    (created)="made.push($event)"
  />`,
})
class Host {
  readonly project = signal<ProjectDetail>(FLEET);
  readonly sprint = signal<number | null>(null);
  readonly made: NewIssueCreated[] = [];
  readonly refusals: string[] = [];
  readonly sent: Parameters<NewIssueSubmit>[0][] = [];
  answers: ApiResult<{ key: string }>[] = [];
  /** Holds the create's answer until it settles, where a spec sets it. */
  gate: Promise<void> | null = null;
  readonly submit: NewIssueSubmit = async (body) => {
    this.sent.push(body);
    await this.gate;
    return (
      this.answers.shift() ?? { ok: true, status: 201, data: { key: `FLT-${this.sent.length}` } }
    );
  };
  readonly refused = (message: string) => this.refusals.push(message);
}

/** A page whose New issue waits for its project's read, as Issues, Backlog and Board draw it (`@if (project && may())`), with the page's early C (`earlyNewIssue`). */
@Component({
  imports: [NewIssueButton],
  host: { '(document:keydown)': 'early($event)' },
  template: `@if (known() && may()) {
    <app-new-issue-button [project]="project" [submit]="submit" [refused]="refused" />
  }`,
})
class EarlyHost {
  readonly project = FLEET;
  readonly known = signal(false);
  /** The project read's state, as the pages' stores say it. */
  readonly state = signal<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  /** The page's key, from its address. */
  readonly key = signal('FLT');
  readonly may = signal(true);
  readonly submit: NewIssueSubmit = () =>
    Promise.resolve({ ok: true, status: 201, data: { key: 'FLT-1' } });
  readonly refused = () => undefined;
  private readonly button = viewChild(NewIssueButton);
  protected readonly early = earlyNewIssue(
    this.button,
    { project: () => (this.known() ? this.project : null), state: this.state },
    this.key,
    this.may,
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
  );
}

const ok = (body: unknown): Reply => ({ status: 200, body });
/** The editor's last load, which `editorIn` waits for. */
let editorLoad: Promise<unknown> = Promise.resolve();
/** The editor's chunk without its stylesheet, which jsdom never loads; loaded with the spec, as imported inside a test it took longer than a test waits on a busy machine. */
const REAL_DESCRIPTION = {
  provide: DESCRIPTION_EDITOR,
  useValue: () => (editorLoad = Promise.resolve(DescriptionEditor)),
};

async function render(
  routes: Record<string, Reply | readonly Reply[]> = {},
  { editor = false } = {},
) {
  const server = fakeServer({
    'GET /projects/FLT/people': ok([PEOPLE.piotr]),
    'GET /projects/FLT/sprints': ok(SPRINTS),
    'GET /projects/FLT/epics?limit=100': ok(EPICS),
    ...routes,
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.fetch);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      // The real editor's chunk only where a spec asks for it (test-providers.ts): the rest type into the plain text area it starts as.
      ...(editor ? [REAL_DESCRIPTION] : []),
      provideFakeXhr(),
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
  /** Activates the Labels pill, which turns into its field, and types into it. */
  const typeLabels = async (dialog: HTMLElement, value: string) => {
    labelsPill(dialog)!.click();
    await fixture.whenStable();
    type(dialog, '.labels input', value);
  };
  return { fixture, host, server, button, open, type, typeLabels };
}

/** The text a screen reader takes from an element: aria-hidden subtrees left out. */
const spoken = (node: Node | null | undefined): string => {
  if (!node) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if ((node as Element).getAttribute?.('aria-hidden') === 'true') return '';
  return [...node.childNodes].map(spoken).join('');
};
const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
/** A pill's accessible name: its aria-label, or the text of what aria-labelledby names (read even where that element is hidden itself). */
const named = (button: Element | null | undefined) =>
  button?.getAttribute('aria-label') ??
  (button?.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => squeeze([...(document.getElementById(id)?.childNodes ?? [])].map(spoken).join('')))
    .join(' ');
/** What a pill shows: its text without the words only screen readers get. */
const shown = (button: Element | null | undefined) => {
  const copy = button?.cloneNode(true) as Element | undefined;
  copy?.querySelectorAll('.tw\\:sr-only').forEach((each) => each.remove());
  return squeeze(copy?.textContent ?? '');
};
const pills = (dialog: HTMLElement) => [
  ...dialog.querySelectorAll<HTMLButtonElement>('.pills button'),
];
const labelsPill = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLButtonElement>('.labels button');
const labelsField = (dialog: HTMLElement) =>
  dialog.querySelector<HTMLInputElement>('.labels input');

const escape = (dialog: HTMLElement) =>
  dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('NewIssueButton and its dialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.querySelectorAll('.cdk-overlay-container').forEach((each) => each.replaceChildren());
  });

  it('ends a page’s view transition still running as it opens (openDialog)', async () => {
    const { open } = await render();
    const transition = runningTransition();
    try {
      await open();
      expect(transition.skipTransition).toHaveBeenCalledTimes(1);
    } finally {
      transition.end();
    }
  });

  it('opens with focus in Title, the project as a chip and the properties as a row of pills, and creates with every field', async () => {
    const { host, button, open, type, typeLabels, fixture } = await render();
    button().focus();
    const dialog = await open();
    expect([
      document.activeElement === dialog.querySelector('textarea.title'),
      dialog.querySelector('.chip .name')?.textContent?.trim(),
      dialog.closest('[role="dialog"]')?.getAttribute('aria-modal'),
      dialog.querySelector('.pills')?.getAttribute('aria-label'),
      dialog.querySelector('dl, dt'),
    ]).toEqual([true, 'Fleet', 'true', 'Properties', null]);
    // Variant B: Type, Priority, Assignee, Size, Labels, Sprint; a value on a fill, an unset property as its name on an outline. Parent after Type in a project with an epic-level type (epics design).
    expect(
      pills(dialog).map((pill) => [named(pill), shown(pill), pill.classList.contains('unset')]),
    ).toEqual([
      ['Type: Task', 'Task', false],
      ['Parent: No epic', 'Parent', true],
      ['Priority: Medium', 'Medium', false],
      ['Assignee: Unassigned', 'Assignee', true],
      ['Size: None', 'Size', true],
      ['Labels: none', 'Labels', true],
      ['Sprint: Backlog', 'Sprint Backlog', false],
    ]);
    type(dialog, 'textarea[aria-label="Description"]', 'Steps: open the map.');
    await typeLabels(dialog, 'maps, ui');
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
    expect(host.made).toEqual([
      { key: 'FLT-1', sprint: null, sprintFailed: null, another: false, notAdded: 0 },
    ]);
    expect(document.activeElement).toBe(button());
  });

  it('offers you right after Unassigned as “Anna K. (you)”, drawn and named; the pill names you as anyone', async () => {
    const { open, fixture } = await render({
      'GET /projects/FLT/people': ok([PEOPLE.anna, PEOPLE.piotr]),
    });
    const dialog = await open();
    const pill = () => pills(dialog).find((each) => named(each).startsWith('Assignee:'));
    pill()?.click();
    await fixture.whenStable();
    const options = [
      ...document.querySelectorAll<HTMLElement>('.cdk-overlay-container [role="option"]'),
    ];
    expect(options.map((option) => squeeze(spoken(option)))).toEqual([
      'Unassigned',
      'Anna K. (you)',
      'Piotr',
    ]);
    expect(squeeze(options[1]?.querySelector('.drawn')?.textContent ?? '')).toBe('Anna K. (you)');
    options[1]?.click();
    await fixture.whenStable();
    expect(named(pill())).toBe('Assignee: Anna K.');
    // Drawn so too (review m5).
    expect(squeeze(pill()?.querySelector('.drawn')?.textContent ?? '')).toBe('Anna K.');
  });

  describe('the Parent pill (epics design, "The web: New issue and the command menu")', () => {
    const choose = async (
      dialog: HTMLElement,
      fixture: { whenStable(): Promise<unknown> },
      pill: string,
      label: string,
    ) => {
      pills(dialog)
        .find((each) => named(each).startsWith(pill))
        ?.click();
      await fixture.whenStable();
      [...document.querySelectorAll<HTMLElement>('.cdk-overlay-container [role="option"]')]
        .find((option) => squeeze(spoken(option)).startsWith(label))
        ?.click();
      await fixture.whenStable();
    };

    it('offers No epic and the epics with the hint, and sends the epic chosen as parentId', async () => {
      const { host, open, fixture } = await render({
        'GET /issues/FLT-180': ok(
          fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000180', key: 'FLT-180' }),
        ),
      });
      const dialog = await open();
      pills(dialog)
        .find((each) => named(each).startsWith('Parent:'))
        ?.click();
      await fixture.whenStable();
      const panel = document.querySelector('.cdk-overlay-container .panel');
      const offered = [...(panel?.querySelectorAll('[role="option"]') ?? [])].map((option) =>
        squeeze(spoken(option)),
      );
      const hint = squeeze(panel?.querySelector('.wl-hint')?.textContent ?? '');
      [...(panel?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])][1]?.click();
      await fixture.whenStable();
      const pill = pills(dialog).find((each) => named(each).startsWith('Parent:'));
      // Drawn as the Sprint pill, the epic's mark before its key: the word, the tag's glyph alone (its name hidden, as the command menu's rows draw it), then the key and the name as text; never the whole tag, a pill inside the pill.
      const tag = pill?.querySelector('app-epic-tag');
      const said = [
        named(pill),
        pill?.querySelector('.quiet')?.textContent?.trim(),
        [tag?.getAttribute('data-name'), tag?.getAttribute('data-color'), tag?.textContent?.trim()],
        tag?.nextElementSibling?.className,
        pill?.querySelector('.epic-key')?.textContent,
        pill?.querySelector('.epic-name')?.textContent,
      ];
      createInDialog(dialog, 'Retry the queue after a tunnel');
      await dialogClosed();
      expect([offered, hint, said, host.sent[0]?.parentId]).toEqual([
        ['No epic', `FLT-180, ${OFFLINE.title}`, 'FLT-212, Depot handover'],
        'Only epics of Fleet can be parents.',
        [
          `Parent: FLT-180, ${OFFLINE.title}`,
          'Parent',
          ['hidden', OFFLINE.color, ''],
          'epic-key',
          'FLT-180',
          OFFLINE.title,
        ],
        '019aa0c0-0000-7000-8000-000000000180',
      ]);
    });

    it('hides Parent and drops its value when an epic-level type is chosen', async () => {
      const { host, open, fixture } = await render({
        'GET /issues/FLT-180': ok(fleetIssue({ key: 'FLT-180' })),
      });
      const dialog = await open();
      await choose(dialog, fixture, 'Parent:', 'FLT-180');
      await choose(dialog, fixture, 'Type:', 'Epic');
      const names = pills(dialog).map(named);
      createInDialog(dialog, 'Stop sheet redesign');
      await dialogClosed();
      expect([
        names.some((name) => name.startsWith('Parent')),
        'parentId' in (host.sent[0] ?? {}),
      ]).toEqual([false, false]);
    });
  });

  it('offers no Sprint in a project with sprints off, and reads no sprints (sprints switch design)', async () => {
    const { host, open, server, fixture } = await render();
    host.project.set({ ...FLEET, sprints: false });
    await fixture.whenStable();
    const dialog = await open();
    expect(pills(dialog).map((pill) => named(pill))).toEqual([
      'Type: Task',
      'Parent: No epic',
      'Priority: Medium',
      'Assignee: Unassigned',
      'Size: None',
      'Labels: none',
    ]);
    expect(server.calls.map((call) => call.path)).not.toContain('/projects/FLT/sprints');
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
    const { host, open, type, typeLabels, fixture } = await render();
    const dialog = await open();
    (dialog.querySelector('[role="switch"]') as HTMLElement).click();
    await fixture.whenStable();
    await typeLabels(dialog, 'maps');
    type(dialog, 'textarea[aria-label="Description"]', 'Body');
    createInDialog(dialog, 'First');
    await fixture.whenStable();
    await vi.waitFor(() => expect(host.made.length).toBe(1));
    await fixture.whenStable();
    expect([
      (dialog.querySelector('textarea.title') as HTMLTextAreaElement).value,
      (dialog.querySelector('textarea[aria-label="Description"]') as HTMLTextAreaElement).value,
      shown(labelsPill(dialog)),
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
      { key: 'FLT-1', sprint: 15, sprintFailed: null, another: false, notAdded: 0 },
      {
        key: 'FLT-2',
        sprint: null,
        sprintFailed:
          'Created FLT-2 in the backlog: it could not be added to Sprint 15, because the sprint no longer takes it.',
        another: false,
        notAdded: 0,
      },
    ]);
  });

  it("says the server's sentence, naming no sprint, when the project turned sprints off while the dialog was open (sprints switch review M3)", async () => {
    const said = 'Fleet does not use sprints. A project Admin turns them on in Settings.';
    const { host, open, fixture } = await render({
      'POST /projects/FLT/order': {
        status: 409,
        body: { statusCode: 409, code: 'sprints_off', message: said },
      },
    });
    host.sprint.set(15);
    fixture.detectChanges();
    const dialog = await open();
    createInDialog(dialog, 'First');
    await dialogClosed();
    expect(host.made).toEqual([
      {
        key: 'FLT-1',
        sprint: null,
        sprintFailed: `Created FLT-1. ${said}`,
        another: false,
        notAdded: 0,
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
    // The Labels pill turned into its field, which has focus, is invalid and says why under the row.
    await vi.waitFor(() => expect(document.activeElement).toBe(labelsField(dialog)));
    const error = dialog.querySelector('.under .wl-error');
    expect([
      labelsField(dialog)?.getAttribute('aria-invalid'),
      labelsField(dialog)
        ?.getAttribute('aria-describedby')
        ?.split(' ')
        .includes(error?.id ?? '-'),
      error?.textContent?.trim(),
    ]).toEqual(['true', true, 'Up to 20 labels, each at most 50 characters.']);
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

  it('after Create another, closes on Escape at once while nothing new was typed: the kept properties are not lost (flow scan 2026-12-18)', async () => {
    const { host, open, typeLabels, fixture } = await render();
    const dialog = await open();
    (dialog.querySelector('[role="switch"]') as HTMLElement).click();
    await fixture.whenStable();
    await typeLabels(dialog, 'maps');
    createInDialog(dialog, 'First');
    await vi.waitFor(() => expect(host.made.length).toBe(1));
    createInDialog(dialog, 'Second');
    await vi.waitFor(() => expect(host.made.length).toBe(2));
    await fixture.whenStable();
    escape(dialog);
    await dialogClosed();
    expect(document.querySelector('app-confirm-dialog')).toBeNull();
  });

  it('after Create another, still asks on Escape when a kept property was changed for the next one', async () => {
    const { host, open, typeLabels, fixture } = await render();
    const dialog = await open();
    (dialog.querySelector('[role="switch"]') as HTMLElement).click();
    await fixture.whenStable();
    createInDialog(dialog, 'First');
    await vi.waitFor(() => expect(host.made.length).toBe(1));
    await fixture.whenStable();
    await typeLabels(dialog, 'maps');
    escape(dialog);
    await vi.waitFor(() =>
      expect(document.querySelector('app-confirm-dialog')?.textContent).toContain(
        'Discard this issue?',
      ),
    );
  });

  it('Tab from the title puts the caret in the description, so nothing typed next is lost; Shift+Tab is left to the browser', async () => {
    const { open, fixture } = await render();
    const dialog = await open();
    const title = dialog.querySelector('textarea.title') as HTMLTextAreaElement;
    title.focus();
    const tab = (shiftKey: boolean) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      title.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(tab(true)).toBe(false);
    expect(tab(false)).toBe(true);
    await fixture.whenStable();
    expect(document.activeElement).toBe(
      dialog.querySelector('app-description-field textarea[aria-label="Description"]'),
    );
  });

  it('shows Labels as a pill that turns into the comma field in place, and back into its labels when focus leaves', async () => {
    const { open, type, fixture } = await render();
    const dialog = await open();
    expect(labelsField(dialog)).toBeNull();
    labelsPill(dialog)!.click();
    await fixture.whenStable();
    const field = labelsField(dialog)!;
    const hint = dialog.querySelector('.under .hint') as HTMLElement;
    expect([
      labelsPill(dialog),
      document.activeElement === field,
      field.getAttribute('aria-label'),
      field.getAttribute('aria-describedby'),
      hint.textContent?.trim(),
      hint.classList.contains('away'),
    ]).toEqual([null, true, 'Labels', hint.id, 'Separate labels with commas.', false]);
    type(dialog, '.labels input', 'auth, tablet, auth, mobile, sync, ui');
    (dialog.querySelector('textarea.title') as HTMLElement).focus();
    await fixture.whenStable();
    // Three labels as words, then "+ more" without a number; the name says them all.
    expect([
      labelsField(dialog),
      shown(labelsPill(dialog)),
      named(labelsPill(dialog)),
      labelsPill(dialog)?.classList.contains('unset'),
      hint.classList.contains('away'),
    ]).toEqual([
      null,
      'auth, tablet, mobile + more',
      'Labels: auth, tablet, mobile + more: sync, ui',
      false,
      true,
    ]);
    // Back in the field, with what was typed; emptied, the pill says its name again.
    labelsPill(dialog)!.click();
    await fixture.whenStable();
    expect(labelsField(dialog)?.value).toBe('auth, tablet, auth, mobile, sync, ui');
    type(dialog, '.labels input', ' , ');
    (dialog.querySelector('textarea.title') as HTMLElement).focus();
    await fixture.whenStable();
    expect([shown(labelsPill(dialog)), named(labelsPill(dialog))]).toEqual([
      'Labels',
      'Labels: none',
    ]);
  });

  it('asks first when only Labels were typed, so what was typed there is not lost', async () => {
    const { open, typeLabels } = await render();
    const dialog = await open();
    await typeLabels(dialog, 'mobile, sync');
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

  it('does not open while the command menu loads, nor when the menu started loading while its own chunk loaded (a C typed beside Mod+K)', async () => {
    const { fixture } = await render();
    const part = fixture.debugElement.query(By.directive(NewIssueButton))
      .componentInstance as unknown as { load: () => Promise<unknown> };
    const real = part.load;
    const c = () =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true }));
    try {
      setMenuLoading(true);
      c();
      setMenuLoading(false);
      let arrived!: () => void;
      part.load = () => new Promise<void>((done) => (arrived = done)).then(real);
      c();
      setMenuLoading(true);
      arrived();
      await new Promise((done) => setTimeout(done, 50));
      await fixture.whenStable();
      expect(document.querySelector('app-new-issue-dialog')).toBeNull();
    } finally {
      setMenuLoading(false);
    }
    part.load = real;
    c();
    await vi.waitFor(() => expect(document.querySelector('app-new-issue-dialog')).not.toBeNull());
    escape(document.querySelector('app-new-issue-dialog') as HTMLElement);
    await dialogClosed();
  });

  describe('opened from the command menu', () => {
    /** Opens the dialog as the menu does: the typed title, focus to go back to, `fromMenu`. */
    async function fromMenu(title: string | null = 'Dark map style', { gone = false } = {}) {
      const rendered = await render();
      const opener = document.createElement('button');
      if (!gone) document.body.appendChild(opener);
      const part = rendered.fixture.debugElement.query(By.directive(NewIssueButton))
        .componentInstance as NewIssueButton;
      await part.open({ title, returnTo: opener, fromMenu: true });
      const dialog = await rendered.open();
      const field = dialog.querySelector('textarea.title') as HTMLTextAreaElement;
      const press = (init: KeyboardEventInit, target: Element = field) =>
        target.dispatchEvent(
          new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
        );
      return { ...rendered, opener, dialog, field, press };
    }
    afterEach(() => document.body.querySelectorAll(':scope > button').forEach((b) => b.remove()));

    it('starts with the typed title, the caret at its end', async () => {
      const { field } = await fromMenu();
      expect([field.value, field.selectionStart, field.selectionEnd]).toEqual([
        'Dark map style',
        14,
        14,
      ]);
    });

    it('creates nothing on Enter, a second Enter or a held one: an Enter never arms it', async () => {
      const { host, dialog, press, fixture } = await fromMenu();
      press({ key: 'Enter' });
      press({ key: 'Enter' });
      press({ key: 'Enter', repeat: true });
      (dialog.querySelector('form') as HTMLFormElement).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
      expect([host.sent, document.querySelector('app-new-issue-dialog')]).toEqual([[], dialog]);
    });

    it('creates at once on Mod+Enter, and focus goes back where the menu was opened', async () => {
      const { host, opener, press } = await fromMenu();
      press({ key: 'Enter', ctrlKey: true });
      await dialogClosed();
      expect([host.sent.map((body) => body.title), document.activeElement]).toEqual([
        ['Dark map style'],
        opener,
      ]);
    });

    it('creates on Enter once another key was typed', async () => {
      const { host, field, press } = await fromMenu(null);
      press({ key: 'Enter' });
      press({ key: 'D' });
      field.value = 'Depot gate';
      field.dispatchEvent(new Event('input'));
      press({ key: 'Enter' });
      await dialogClosed();
      expect(host.sent.map((body) => body.title)).toEqual(['Depot gate']);
    });

    it('creates on Enter after a pointer press inside it', async () => {
      const { host, dialog, press } = await fromMenu();
      press({ key: 'Enter' });
      dialog.querySelector('.main')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      press({ key: 'Enter' });
      await dialogClosed();
      expect(host.sent.map((body) => body.title)).toEqual(['Dark map style']);
    });

    it('gives focus back to its own button when the element the menu named is gone', async () => {
      const { button, press } = await fromMenu('Dark map style', { gone: true });
      press({ key: 'Enter', ctrlKey: true });
      await dialogClosed();
      expect(document.activeElement).toBe(button());
    });
  });

  it("gives focus back to an empty page's own New issue on Escape, and to the header's after a create, as that one leaves with its stage", async () => {
    const { host, button, fixture } = await render();
    const part = fixture.debugElement.query(By.directive(NewIssueButton))
      .componentInstance as NewIssueButton;
    const stage = document.body.appendChild(document.createElement('button'));
    try {
      await part.open({ returnTo: stage });
      escape(await newIssueDialog(fixture));
      await dialogClosed();
      expect(document.activeElement).toBe(stage);
      await part.open({ returnTo: stage });
      createInDialog(await newIssueDialog(fixture), 'Dark map style');
      await dialogClosed();
      expect([host.sent.length, document.activeElement]).toEqual([1, button()]);
    } finally {
      stage.remove();
    }
  });

  it('opened by its button, Enter in Title creates at once, as before the command menu', async () => {
    const { host, open, fixture } = await render();
    const dialog = await open();
    createInDialog(dialog, 'Gate log');
    await fixture.whenStable();
    await dialogClosed();
    expect(host.sent.map((body) => body.title)).toEqual(['Gate log']);
  });

  it('leaves C to a preview’s frame: with focus inside one, New issue does not open (review 5, point 2)', async () => {
    const { fixture } = await render();
    const frame = document.body.appendChild(document.createElement('section'));
    frame.setAttribute('data-key-holder', '');
    const inside = frame.appendChild(document.createElement('button'));
    const event = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
    inside.dispatchEvent(event);
    await fixture.whenStable();
    frame.remove();
    expect([event.defaultPrevented, document.querySelector('app-new-issue-dialog')]).toEqual([
      false,
      null,
    ]);
  });

  // Files D review minor 6: C pressed as soon as the page's heading shows, while its project is still read, was lost until New issue was drawn.
  // Minors round 5 m1: a kept press never expired, so a project changed on the same page, a menu open when the button came, or Try again after a failed read opened New issue long after the press. M10: the rights' drop was unpinned (a press kept waiting looked the same as one dropped).
  it('keeps a C pressed before the page knows the project and opens New issue once it is drawn; drops it when the rights say no, when a field took focus, on the next key or pointer press, when the page moves to another project, or when the read ends without one', async () => {
    const opened = async (then: (host: EarlyHost, settled: () => Promise<void>) => unknown) => {
      TestBed.configureTestingModule({
        providers: [
          provideRouter([]),
          { provide: SessionClient, useValue: { me: () => Promise.resolve(ANNA) } },
        ],
      });
      await TestBed.inject(SessionStore).load();
      const open = vi.spyOn(NewIssueButton.prototype, 'open').mockResolvedValue();
      const fixture = TestBed.createComponent(EarlyHost);
      document.body.append(fixture.nativeElement as HTMLElement);
      await fixture.whenStable();
      const event = new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true });
      document.body.dispatchEvent(event);
      await fixture.whenStable();
      const kept = open.mock.calls.length;
      await then(fixture.componentInstance, () => fixture.whenStable());
      await fixture.whenStable();
      const said = [event.defaultPrevented, kept, open.mock.calls.length];
      (document.activeElement as HTMLElement | null)?.blur();
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
      TestBed.resetTestingModule();
      vi.restoreAllMocks();
      return said;
    };
    const field = document.body.appendChild(document.createElement('input'));
    const key = (init: KeyboardEventInit) =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
    expect([
      await opened((host) => host.known.set(true)),
      // The rights said no, then yes (a role given back): the press was dropped, not kept waiting.
      await opened(async (host, settled) => {
        host.may.set(false);
        host.known.set(true);
        await settled();
        host.may.set(true);
      }),
      await opened((host) => {
        field.focus();
        host.known.set(true);
      }),
      await opened((host) => {
        key({ key: 'Escape' });
        host.known.set(true);
      }),
      // A held C's repeats are the same press.
      await opened((host) => {
        key({ key: 'c', repeat: true });
        host.known.set(true);
      }),
      await opened((host) => {
        document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        host.known.set(true);
      }),
      await opened(async (host, settled) => {
        host.key.set('DPF');
        await settled();
        host.known.set(true);
      }),
      // The read failed; Try again read the project.
      await opened(async (host, settled) => {
        host.state.set('failed');
        await settled();
        host.state.set('loading');
        await settled();
        host.state.set('ready');
        host.known.set(true);
      }),
    ]).toEqual([
      [true, 0, 1],
      [true, 0, 0],
      [true, 0, 0],
      [true, 0, 0],
      [true, 0, 1],
      [true, 0, 0],
      [true, 0, 0],
      [true, 0, 0],
    ]);
    field.remove();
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
      .querySelector('textarea[aria-label="Description"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    await dialogClosed();
    expect(host.sent.map((body) => body.title)).toEqual(['From the keyboard']);
  });

  it('says a description over 50,000 characters is too long and sends nothing', async () => {
    const { host, open, type, fixture } = await render();
    const dialog = await open();
    type(dialog, 'textarea.title', 'Long');
    type(dialog, 'textarea[aria-label="Description"]', 'x'.repeat(50_001));
    createInDialog(dialog, 'Long');
    await fixture.whenStable();
    expect([host.sent.length, dialog.querySelector('.problem')?.textContent?.trim()]).toEqual([
      0,
      'A description has at most 50,000 characters. Shorten it to create the issue.',
    ]);
  });

  it('creates with Ctrl+Enter on a property pill too', async () => {
    const { host, open, type, fixture } = await render();
    const dialog = await open();
    type(dialog, 'textarea.title', 'From a pill');
    dialog.querySelector('app-select button')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await dialogClosed();
    await fixture.whenStable();
    expect(host.sent.map((body) => body.title)).toEqual(['From a pill']);
  });

  describe('with the description editor', () => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    /** The dialog's editor once its chunk has arrived and the field has drawn it: waits for the load, not for a time. */
    const editorIn = async (dialog: HTMLElement, fixture: { whenStable(): Promise<unknown> }) => {
      await editorLoad;
      await fixture.whenStable();
      expect(dialog.querySelector('.ProseMirror')).not.toBeNull();
      return (dialog.querySelector('.ProseMirror') as HTMLElement & { editor: Editor }).editor;
    };

    it('shows the same toolbar on top, creates once with Ctrl+Enter in the text, with the Markdown written', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      await fixture.whenStable();
      expect([
        dialog.querySelector('app-description-field textarea'),
        !!dialog.querySelector('app-description-field > .frame > app-description-editor'),
      ]).toEqual([null, true]);
      expect(
        dialog.querySelector('app-description-editor')?.firstElementChild?.getAttribute('role'),
      ).toBe('toolbar');
      type(dialog, 'textarea.title', 'Formatted');
      editor.commands.insertContent('<p>Steps: <strong>one</strong></p>');
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await dialogClosed();
      expect(host.sent.map((body) => [body.title, body.description])).toEqual([
        ['Formatted', 'Steps: **one**'],
      ]);
    });

    it('Tab from the title puts the caret in the editor’s text, past its toolbar (flow scan 2026-12-18)', async () => {
      const { open, fixture } = await render({}, { editor: true });
      const dialog = await open();
      await editorIn(dialog, fixture);
      const title = dialog.querySelector('textarea.title') as HTMLTextAreaElement;
      title.focus();
      title.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
      expect(document.activeElement).toBe(dialog.querySelector('.ProseMirror'));
    });

    it('after Create another with a description, closes on Escape at once: the emptied editor holds nothing typed', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      (dialog.querySelector('[role="switch"]') as HTMLElement).click();
      await fixture.whenStable();
      type(dialog, 'textarea.title', 'First');
      editor.commands.insertContent('<p>Steps to reproduce: open the pad</p>');
      (dialog.querySelector('button[type="submit"]') as HTMLButtonElement).click();
      await vi.waitFor(() => expect(host.made.length).toBe(1));
      await fixture.whenStable();
      expect(host.sent[0]!.description).toBe('Steps to reproduce: open the pad');
      escape(dialog);
      await dialogClosed();
      expect(document.querySelector('app-confirm-dialog')).toBeNull();
    });

    /** A file pasted into the editor, as the browser's paste hands it. */
    const paste = (editor: Editor, file: File) =>
      editor.view.someProp('handlePaste', (take) =>
        take(
          editor.view,
          {
            clipboardData: { files: [file], getData: () => '' },
            preventDefault: () => undefined,
          } as unknown as ClipboardEvent,
          editor.state.doc.slice(0),
        ),
      );
    const opened = () => FakeXhr.made.filter((xhr) => xhr.url);
    const createNow = (editor: Editor) =>
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );

    /** The rows under the description: each one's name, what its size says, and whether its bar stands. */
    const rowsIn = (dialog: HTMLElement) =>
      [...dialog.querySelectorAll('app-composer-files li')].map((row) => [
        row.querySelector('.name')?.textContent?.trim(),
        row.querySelector('.size')?.textContent?.trim(),
        !!row.querySelector('.bar'),
      ]);

    it('takes a pasted picture into the text and an attached PDF as a row under it, sends nothing till the issue exists, then sends the picture held and the PDF as Attach a file does, and closes once they landed', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      expect(paste(editor, new File(['x'], 'bay-7-photo.png'))).toBe(true);
      expect(
        dialog.querySelector('[role="toolbar"] button[aria-label="Attach a file"]'),
      ).not.toBeNull();
      const picker = dialog.querySelector<HTMLInputElement>(
        'app-description-editor input[type=file]',
      )!;
      Object.defineProperty(picker, 'files', { value: [new File(['%PDF'], 'handover.pdf')] });
      picker.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      const image = () => dialog.querySelector('.ProseMirror .wl-file-image');
      const shot = /img src="\/api\/v1\/attachments\/([^"]+)"/.exec(editor.getHTML())?.[1];
      // Drawn at full strength from the local file, with no bar: nothing is on its way yet. The PDF is a row with its size, never a link in the text.
      expect([
        opened().length,
        image()?.classList.contains('up'),
        rowsIn(dialog),
        editor.getText().includes('handover.pdf'),
        dialog.querySelector('app-composer-files button')?.getAttribute('aria-label'),
      ]).toEqual([0, false, [['handover.pdf', '1 KB', false]], false, 'Remove handover.pdf']);
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(2));
      const [picture, sheet] = opened();
      const description = host.sent[0]?.description ?? '';
      expect([
        description.includes(`![bay-7-photo.png](/api/v1/attachments/${shot})`),
        description.includes('handover.pdf'),
        [picture, sheet].map((xhr) => [xhr!.url.split('?')[0], xhr!.query()['held']]),
        picture!.query()['id'],
      ]).toEqual([
        true,
        false,
        [
          ['/api/v1/issues/FLT-1/attachments', 'true'],
          ['/api/v1/issues/FLT-1/attachments', undefined],
        ],
        shot,
      ]);
      // Create waits for them, the picture at 55 % with its bar meanwhile, the row "Uploading" with its bar growing.
      sheet!.progress(0.4);
      await fixture.whenStable();
      expect([
        document.querySelector('app-new-issue-dialog') !== null,
        host.made,
        image()?.classList.contains('up'),
        rowsIn(dialog),
        dialog.querySelector<HTMLElement>('app-composer-files .bar')?.style.getPropertyValue('--p'),
      ]).toEqual([true, [], true, [['handover.pdf', 'Uploading', true]], '0.4']);
      picture!.answer(201, stored(picture!, { held: false, inDescription: true }));
      sheet!.answer(500, {});
      await dialogClosed();
      // A failed file is said by a toast; the issue is created with the rest.
      expect([
        host.made.map((made) => made.key),
        TestBed.inject(ToastService).current()?.text,
      ]).toEqual([['FLT-1'], 'Not added: handover.pdf']);
    });

    it('a row that landed shows its size again while another file still goes up, with no “×”: the file is the new issue’s already', async () => {
      const { open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      paste(editor, new File(['x'], 'pad-sizes.csv'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(2));
      const [sheet, sizes] = opened();
      sheet!.answer(201, stored(sheet!, { size: 1_258_291 }));
      await fixture.whenStable();
      expect([
        rowsIn(dialog),
        [...dialog.querySelectorAll('app-composer-files li')].map((row) =>
          row.querySelector('button')?.getAttribute('aria-label'),
        ),
      ]).toEqual([
        [
          ['handover.pdf', '1.2 MB', false],
          ['pad-sizes.csv', 'Uploading', true],
        ],
        [undefined, 'Remove pad-sizes.csv'],
      ]);
      sizes!.answer(201, stored(sizes!));
      await dialogClosed();
    });

    // Files D review minor 8: with the Markdown source shown a PDF was refused ("The description cannot take a file now") though it never goes into the text.
    it('with the Markdown source shown, takes a file that is not a picture as a row, and still refuses a picture, alone or with others, with today’s words', async () => {
      const { open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      dialog
        .querySelector<HTMLButtonElement>('[role="toolbar"] button[aria-label="Markdown source"]')!
        .click();
      await fixture.whenStable();
      const pasteOnTitle = async (...files: File[]) => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'clipboardData', { value: { files, getData: () => '' } });
        dialog.querySelector('textarea.title')!.dispatchEvent(event);
        await fixture.whenStable();
        return [
          rowsIn(dialog).map(([name]) => name),
          dialog.querySelector('.said')?.textContent?.trim() || null,
        ];
      };
      expect([
        await pasteOnTitle(new File(['x'], 'bay-7-photo.png')),
        await pasteOnTitle(new File(['%PDF'], 'handover.pdf'), new File(['x'], 'bay-7-photo.png')),
        await pasteOnTitle(new File(['%PDF'], 'handover.pdf')),
      ]).toEqual([
        [[], 'The description cannot take a file now.'],
        [[], 'The description cannot take a file now.'],
        [['handover.pdf'], null],
      ]);
      expect(document.activeElement?.getAttribute('aria-label')).not.toBe('Description');
      expect(opened()).toEqual([]);
    });

    // Files D review minor 11: in-app Back while the create or its files were on their way took the page and the button with it, and the "Created …" its \`created\` output carried went nowhere.
    it('says “Created …” all the same when the page went while the create or its file was on its way', async () => {
      const left = async (hold: 'create' | 'file') => {
        const { host, open, type, fixture } = await render({}, { editor: true });
        const show = vi.spyOn(TestBed.inject(ToastService), 'show');
        let answer = () => undefined as void;
        if (hold === 'create') host.gate = new Promise((done) => (answer = done));
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['%PDF'], 'handover.pdf'));
        createNow(editor);
        if (hold === 'create') await vi.waitFor(() => expect(host.sent.length).toBe(1));
        else await vi.waitFor(() => expect(opened().length).toBe(1));
        fixture.destroy();
        answer();
        const [sheet] = await vi.waitFor(() => {
          expect(opened().length).toBe(1);
          return opened();
        });
        sheet!.answer(201, stored(sheet!));
        await vi.waitFor(() => expect(show).toHaveBeenCalled());
        const said = show.mock.calls.map(([words, tone, link]) => [words, tone, link]);
        await dialogClosed();
        TestBed.resetTestingModule();
        vi.restoreAllMocks();
        return said;
      };
      expect([await left('create'), await left('file')]).toEqual([
        [['Created FLT-1.', 'done', ['/issues', 'FLT-1']]],
        [['Created FLT-1.', 'done', ['/issues', 'FLT-1']]],
      ]);
    });

    it('a row whose bytes are all out loses its “×”, as Escape leaves such a file alone: it is stored all the same, so nothing counts it as not added (review B1)', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      paste(editor, new File(['x'], 'pad-sizes.csv'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(2));
      const [sheet, sizes] = opened();
      sheet!.progress(1);
      sizes!.progress(0.3);
      await fixture.whenStable();
      expect([
        rowsIn(dialog),
        [...dialog.querySelectorAll('app-composer-files li')].map((row) =>
          row.querySelector('button')?.getAttribute('aria-label'),
        ),
      ]).toEqual([
        [
          ['handover.pdf', 'Uploading', true],
          ['pad-sizes.csv', 'Uploading', true],
        ],
        [undefined, 'Remove pad-sizes.csv'],
      ]);
      sheet!.answer(201, stored(sheet!));
      sizes!.answer(201, stored(sizes!));
      await dialogClosed();
      expect([sheet!.aborted, host.made.map((made) => made.notAdded)]).toEqual([false, [0]]);
    });

    describe('focus after “×” (review minor 3): it never falls to the page', () => {
      const removeIn = (dialog: HTMLElement, name: string) =>
        dialog.querySelector<HTMLButtonElement>(
          `app-composer-files button[aria-label="Remove ${name}"]`,
        )!;

      it('a “×” that goes while it holds focus (its bytes all out) hands it to the next row’s “×” first', async () => {
        const { open, type, fixture } = await render({}, { editor: true });
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['%PDF'], 'handover.pdf'));
        paste(editor, new File(['x'], 'pad-sizes.csv'));
        createNow(editor);
        await vi.waitFor(() => expect(opened().length).toBe(2));
        const [sheet, sizes] = opened();
        await fixture.whenStable();
        removeIn(dialog, 'handover.pdf').focus();
        sheet!.progress(1);
        await fixture.whenStable();
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Remove pad-sizes.csv');
        sheet!.answer(201, stored(sheet!));
        sizes!.answer(201, stored(sizes!));
        await dialogClosed();
      });

      it('with the Markdown source shown, the last row’s “×” hands focus to the source, never the hidden editor or Title', async () => {
        const { open, type, fixture } = await render({}, { editor: true });
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['%PDF'], 'handover.pdf'));
        dialog
          .querySelector<HTMLButtonElement>(
            '[role="toolbar"] button[aria-label="Markdown source"]',
          )!
          .click();
        await fixture.whenStable();
        removeIn(dialog, 'handover.pdf').focus();
        removeIn(dialog, 'handover.pdf').click();
        await fixture.whenStable();
        expect([rowsIn(dialog), document.activeElement?.getAttribute('aria-label')]).toEqual([
          [],
          'Description, Markdown source',
        ]);
      });

      it('two quick “×” on two rows: the second skips the row already going and hands focus to the text', async () => {
        const { open, type, fixture } = await render({}, { editor: true });
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['%PDF'], 'handover.pdf'));
        paste(editor, new File(['x'], 'pad-sizes.csv'));
        await fixture.whenStable();
        removeIn(dialog, 'handover.pdf').focus();
        removeIn(dialog, 'handover.pdf').click();
        (document.activeElement as HTMLButtonElement).click();
        await fixture.whenStable();
        expect([rowsIn(dialog), document.activeElement]).toEqual([
          [],
          dialog.querySelector('.ProseMirror'),
        ]);
      });
    });

    it('“×” on a row before Create leaves the file out: nothing is sent for it, nothing counts it, and focus goes to the text', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      await fixture.whenStable();
      dialog.querySelector<HTMLButtonElement>('app-composer-files button')!.click();
      await fixture.whenStable();
      expect([rowsIn(dialog), document.activeElement]).toEqual([
        [],
        dialog.querySelector('.ProseMirror'),
      ]);
      createNow(editor);
      await dialogClosed();
      expect([opened(), host.made.map((made) => made.notAdded)]).toEqual([[], [0]]);
    });

    it('“×” on a row while it goes up stops it: the issue and the other files stay, the toast counts it', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      paste(editor, new File(['x'], 'pad-sizes.csv'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(2));
      const [sheet, sizes] = opened();
      sheet!.progress(0.3);
      await fixture.whenStable();
      dialog.querySelector<HTMLButtonElement>('app-composer-files button')!.click();
      await fixture.whenStable();
      expect([sheet!.aborted, rowsIn(dialog), TestBed.inject(ToastService).current()]).toEqual([
        true,
        [['pad-sizes.csv', 'Uploading', true]],
        null,
      ]);
      sizes!.answer(201, stored(sizes!));
      await dialogClosed();
      expect(host.made.map((made) => made.notAdded)).toEqual([1]);
    });

    it('Create another clears the rows with the text, and the next draft sends none of them again', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      (dialog.querySelector('[role="switch"]') as HTMLElement).click();
      await fixture.whenStable();
      type(dialog, 'textarea.title', 'First');
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(1));
      opened()[0]!.answer(201, stored(opened()[0]!));
      await vi.waitFor(() => expect(host.made.length).toBe(1));
      await fixture.whenStable();
      expect(rowsIn(dialog)).toEqual([]);
      createInDialog(dialog, 'Second');
      await vi.waitFor(() => expect(host.made.length).toBe(2));
      expect(opened().length).toBe(1);
    });

    it('asks before discarding a draft that holds only a row, saying what was added is lost; typed text keeps its words (review minor 5)', async () => {
      const { open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      editor.commands.focus('end');
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      await fixture.whenStable();
      const asked = async () => {
        escape(dialog);
        await vi.waitFor(() =>
          expect(document.querySelector('app-confirm-dialog')?.textContent).toContain(
            'Discard this issue?',
          ),
        );
        const confirm = document.querySelector('app-confirm-dialog')!;
        const words = confirm.textContent;
        [...confirm.querySelectorAll('button')]
          .find((b) => b.textContent?.trim() === 'Keep writing')!
          .click();
        await fixture.whenStable();
        await vi.waitFor(() => expect(document.querySelector('app-confirm-dialog')).toBeNull());
        return [
          words?.includes('Discard this issue?'),
          words?.includes('What you added is not saved.'),
          words?.includes('What you typed is not saved.'),
        ];
      };
      expect(await asked()).toEqual([true, true, false]);
      type(dialog, 'textarea.title', 'Pad off centre');
      expect(await asked()).toEqual([true, false, true]);
    });

    it('says a refused file in its foot line, as an open editor does, and sends nothing', async () => {
      const { open, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'run.bat'));
      await fixture.whenStable();
      expect([dialog.querySelector('.said')?.textContent?.trim(), opened()]).toEqual([
        'run.bat: This kind is not allowed.',
        [],
      ]);
    });

    /** Whether closing or reloading the tab would ask first now. */
    const leave = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it('asks before leaving the page while a create with kept files is on its way, and no more once it was refused', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      let answer!: () => void;
      host.gate = new Promise((done) => (answer = done));
      host.answers = [
        { ok: false, status: 0, error: { statusCode: 0, code: 'network', message: 'x' } },
      ];
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'bay-7-photo.png'));
      expect(leave()).toBe(false);
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await vi.waitFor(() => expect(host.sent.length).toBe(1));
      expect(leave()).toBe(true);
      answer();
      // The refusal ends the create: the question goes with it, and no file was sent.
      await vi.waitFor(() => expect(leave()).toBe(false));
      expect(opened()).toEqual([]);
    });

    it('still sends the kept files when the dialog is closed while the create is on its way (Back closes it)', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      let answer!: () => void;
      host.gate = new Promise((done) => (answer = done));
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'bay-7-photo.png'));
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
      await vi.waitFor(() => expect(host.sent.length).toBe(1));
      // From the moment Create is pressed with files kept, closing or reloading the tab asks first.
      expect(leave()).toBe(true);
      TestBed.inject(Dialog).closeAll();
      await dialogClosed();
      answer();
      await vi.waitFor(() => expect(opened().length).toBe(1));
      expect(opened()[0]!.url.split('?')[0]).toBe('/api/v1/issues/FLT-1/attachments');
      // Still on their way after the dialog went: closing or reloading the tab asks first, and no more once they landed.
      expect(leave()).toBe(true);
      opened()[0]!.answer(201, stored(opened()[0]!, { held: false, inDescription: true }));
      await vi.waitFor(() => expect(host.made.length).toBe(1));
      expect(leave()).toBe(false);
    });

    const stopBy = {
      Escape: (dialog: HTMLElement) => escape(dialog),
      Cancel: (dialog: HTMLElement) =>
        [...dialog.querySelectorAll('button')]
          .find((button) => button.textContent?.trim() === 'Cancel')!
          .click(),
      Close: (dialog: HTMLElement) =>
        dialog.querySelector<HTMLElement>('button[aria-label="Close"]')!.click(),
    };

    it.each(['Escape', 'Cancel', 'Close'] as const)(
      '%s while the files go up stops those still sending, leaves one whose bytes are all out to finish without waiting for it, keeps the issue and the files added, and tells the page how many were not added (review I1)',
      async (how) => {
        const { host, open, type, fixture } = await render({}, { editor: true });
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['x'], 'bay-7-photo.png'));
        paste(editor, new File(['x'], 'pad-sizes.csv'));
        paste(editor, new File(['%PDF'], 'handover.pdf'));
        createNow(editor);
        await vi.waitFor(() => expect(opened().length).toBe(3));
        const [photo, sizes, sheet] = opened();
        photo!.answer(201, stored(photo!, { held: false, inDescription: true }));
        // All its bytes are out, but no answer came: aborted now, the server would store it all the same, so it is left to finish; and the dialog does not wait for it, so a server that never answers cannot hold the dialog.
        sizes!.progress(1);
        sheet!.progress(0.4);
        stopBy[how](dialog);
        await dialogClosed();
        expect([
          [photo, sizes, sheet].map((xhr) => xhr!.aborted),
          document.querySelector('app-confirm-dialog'),
          host.made,
        ]).toEqual([
          [false, false, true],
          null,
          [{ key: 'FLT-1', sprint: null, sprintFailed: null, another: false, notAdded: 1 }],
        ]);
        // It lands later: nothing more is told.
        sizes!.answer(201, stored(sizes!));
        await fixture.whenStable();
        expect(host.made.length).toBe(1);
      },
    );

    it.each([
      [
        'refused',
        (xhr: FakeXhr) =>
          xhr.answer(413, {
            statusCode: 413,
            code: 'too_large',
            message: 'Too large: 25 MB at most.',
          }),
        { name: 'walkthrough.mp4', said: 'Too large: 25 MB at most.' },
      ],
      ['failed', (xhr: FakeXhr) => xhr.answer(500, {}), { name: 'walkthrough.mp4', said: '' }],
    ] as const)(
      'names the one file %s after Create, as its own toast is replaced by the page’s (review I2)',
      async (_, end, notAdded) => {
        const { host, open, type, fixture } = await render({}, { editor: true });
        const dialog = await open();
        const editor = await editorIn(dialog, fixture);
        type(dialog, 'textarea.title', 'Pad off centre');
        editor.commands.focus('end');
        paste(editor, new File(['x'], 'bay-7-photo.png'));
        paste(editor, new File(['x'], 'walkthrough.mp4'));
        createNow(editor);
        await vi.waitFor(() => expect(opened().length).toBe(2));
        const [photo, video] = opened();
        photo!.answer(201, stored(photo!, { held: false, inDescription: true }));
        end(video!);
        await dialogClosed();
        expect(host.made.map((made) => made.notAdded)).toEqual([notAdded]);
      },
    );

    it('counts two files refused after Create rather than naming one', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'walkthrough.mp4'));
      paste(editor, new File(['%PDF'], 'handover.pdf'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(2));
      for (const xhr of opened()) xhr.answer(500, {});
      await dialogClosed();
      expect(host.made.map((made) => made.notAdded)).toEqual([2]);
    });

    it('does nothing on a click beside the dialog while its files go up (review minor 1)', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'pad-sizes.csv'));
      createNow(editor);
      await vi.waitFor(() => expect(opened().length).toBe(1));
      document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
      await fixture.whenStable();
      expect([
        document.querySelector('app-new-issue-dialog') !== null,
        opened()[0]!.aborted,
        host.made,
      ]).toEqual([true, false, []]);
      opened()[0]!.answer(201, stored(opened()[0]!));
      await dialogClosed();
    });

    it('Escape while the issue is being created waits for its answer, sends no file, and closes even with Create another on', async () => {
      const { host, open, type, fixture } = await render({}, { editor: true });
      let answer!: () => void;
      host.gate = new Promise((done) => (answer = done));
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      (dialog.querySelector('[role="switch"]') as HTMLElement).click();
      await fixture.whenStable();
      type(dialog, 'textarea.title', 'Pad off centre');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'bay-7-photo.png'));
      paste(editor, new File(['x'], 'pad-sizes.csv'));
      createNow(editor);
      await vi.waitFor(() => expect(host.sent.length).toBe(1));
      escape(dialog);
      await fixture.whenStable();
      // The issue may exist already: the dialog waits for the answer and asks nothing.
      expect([
        document.querySelector('app-new-issue-dialog') !== null,
        document.querySelector('app-confirm-dialog'),
      ]).toEqual([true, null]);
      answer();
      await dialogClosed();
      expect([opened(), host.made]).toEqual([
        [],
        [{ key: 'FLT-1', sprint: null, sprintFailed: null, another: false, notAdded: 2 }],
      ]);
    });

    it('Escape while the chosen epic is read creates nothing (review minor 1)', async () => {
      let answer!: () => void;
      const gate = new Promise<void>((done) => (answer = done));
      const { host, open, server, fixture } = await render({
        'GET /issues/FLT-180': ok(
          fleetIssue({ id: '019aa0c0-0000-7000-8000-000000000180', key: 'FLT-180' }),
        ),
      });
      const dialog = await open();
      pills(dialog)
        .find((each) => named(each).startsWith('Parent:'))
        ?.click();
      await fixture.whenStable();
      document
        .querySelectorAll<HTMLElement>('.cdk-overlay-container .panel [role="option"]')[1]
        ?.click();
      await fixture.whenStable();
      let asked = false;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input).endsWith('/issues/FLT-180')) {
          asked = true;
          await gate;
        }
        return server.fetch(input, init);
      });
      createInDialog(dialog, 'Pad off centre');
      await vi.waitFor(() => expect(asked).toBe(true));
      escape(dialog);
      answer();
      await vi.waitFor(() =>
        expect(document.querySelector('app-confirm-dialog')?.textContent).toContain(
          'Discard this issue?',
        ),
      );
      expect([host.sent, host.made]).toEqual([[], []]);
    });

    it('Escape, then a refusal that closes the dialog at once under reduced motion: nothing asks over a page with no dialog (review minor 1)', async () => {
      vi.stubGlobal('matchMedia', () => ({ matches: true }) as MediaQueryList);
      try {
        const { host, open, fixture } = await render();
        let answer!: () => void;
        host.gate = new Promise((done) => (answer = done));
        host.answers = [
          { ok: false, status: 403, error: { statusCode: 403, code: 'forbidden', message: 'x' } },
        ];
        const dialog = await open();
        createInDialog(dialog, 'Half a thought');
        await vi.waitFor(() => expect(host.sent.length).toBe(1));
        escape(dialog);
        answer();
        await dialogClosed();
        await fixture.whenStable();
        expect([document.querySelector('app-confirm-dialog'), host.made]).toEqual([null, []]);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('Escape while a create is on its way that is then refused acts as on a draft: it asks before discarding what was typed', async () => {
      const { host, open, fixture } = await render();
      let answer!: () => void;
      host.gate = new Promise((done) => (answer = done));
      host.answers = [
        { ok: false, status: 0, error: { statusCode: 0, code: 'network', message: 'x' } },
      ];
      const dialog = await open();
      createInDialog(dialog, 'Half a thought');
      await vi.waitFor(() => expect(host.sent.length).toBe(1));
      escape(dialog);
      await fixture.whenStable();
      expect(document.querySelector('app-confirm-dialog')).toBeNull();
      answer();
      await vi.waitFor(() =>
        expect(document.querySelector('app-confirm-dialog')?.textContent).toContain(
          'Discard this issue?',
        ),
      );
      expect(host.made).toEqual([]);
    });

    it('says in its foot line when the description cannot take a file now, instead of losing it', async () => {
      const { open, fixture } = await render();
      const dialog = await open();
      // The editor has not loaded: the plain text area takes no file.
      const title = dialog.querySelector('textarea.title')!;
      const event = new Event('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'clipboardData', {
        value: { files: [new File(['x'], 'bay-7-photo.png')], getData: () => '' },
      });
      title.dispatchEvent(event);
      await fixture.whenStable();
      expect(dialog.querySelector('.said')?.textContent?.trim()).toBe(
        'The description cannot take a file now.',
      );
    });

    it('drops what was put in the text when it is discarded, sending nothing', async () => {
      const { open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Not this one');
      editor.commands.focus('end');
      paste(editor, new File(['x'], 'bay-7-photo.png'));
      await fixture.whenStable();
      escape(dialog);
      await vi.waitFor(() => expect(document.body.textContent).toContain('Discard this issue?'));
      [...document.querySelectorAll<HTMLButtonElement>('button')]
        .find((button) => button.textContent?.trim() === 'Discard')!
        .click();
      await dialogClosed();
      expect(opened()).toEqual([]);
    });

    it('closes the link popover on Escape first, then asks before leaving what was typed', async () => {
      const { open, type, fixture } = await render({}, { editor: true });
      const dialog = await open();
      const editor = await editorIn(dialog, fixture);
      type(dialog, 'textarea.title', 'Half');
      editor.commands.insertContent('Words');
      dialog
        .querySelector<HTMLButtonElement>('[role="toolbar"] button[aria-label="Link"]')
        ?.click();
      await fixture.whenStable();
      const address = () =>
        document.querySelector<HTMLInputElement>('[role="dialog"][aria-label="Link"] input');
      await vi.waitFor(() => expect(document.activeElement).toBe(address()));
      address()!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await fixture.whenStable();
      expect([address(), document.querySelector('app-new-issue-dialog') !== null]).toEqual([
        null,
        true,
      ]);
      expect(document.body.textContent).not.toContain('Discard this issue?');
      editor.view.dom.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() => expect(document.body.textContent).toContain('Discard this issue?'));
    });
  });
});
