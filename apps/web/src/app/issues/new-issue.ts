import { Dialog, type DialogRef } from '@angular/cdk/dialog';
import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { CreateIssue, ProjectDetail } from '@wilco/contracts';
import type { ApiResult } from '../api/api-client';
import { newIssueWords, type CommandVerb } from '../commands/command-registry';
import { menuLoading } from '../commands/menu-loading';
import { opensOnKey } from '../commands/page-keys';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';

// Where the page shortcut's rule lives, for the pages that already import it from here.
export { opensOnKey };

/** What the page creates: the dialog sends one id per draft, the same again after a failed try (spec section 6). */
export type NewIssueSubmit = (
  body: CreateIssue & { id: string },
) => Promise<ApiResult<{ key: string }>>;

/** One issue the dialog made: its key, the sprint it was placed in (null: the backlog), and when the sprint was asked for but could not be placed, the sentence that says so. `another`: the dialog stays open for the next one. `notAdded`: the files its description linked that did not reach it, said by the page's toast (`createdSaid`). */
export interface NewIssueCreated {
  key: string;
  sprint: number | null;
  sprintFailed: string | null;
  another: boolean;
  notAdded: NotAdded;
}

/** The files a New issue did not add: how many (stopped by Escape, Cancel or Close, refused or failed), or the one refused or failed after Create, by its name and the words its own toast said after the name (empty for "Not added:"), since the page's toast replaces that one. */
export type NotAdded = number | { readonly name: string; readonly said: string };

/** The page's toast for an issue the dialog made: what it made, then the files not added, so none is lost without a word ("Created DSP-12. 2 files were not added.", "Created DSP-12. walkthrough.mp4 was not added. Too large: 25 MB at most."). */
export function createdSaid(made: string, notAdded: NotAdded | undefined): string {
  if (!notAdded) return made;
  if (typeof notAdded === 'object')
    return notAdded.said
      ? $localize`${made}:made: ${notAdded.name}:name: was not added. ${notAdded.said}:reason:`
      : $localize`${made}:made: ${notAdded.name}:name: was not added.`;
  return notAdded === 1
    ? $localize`${made}:made: One file was not added.`
    : $localize`${made}:made: ${notAdded}:count: files were not added.`;
}

export interface NewIssueData {
  project: ProjectDetail;
  /** The sprint chosen at first, when the project has it open (the board's Sprint scope: the active sprint); null is the backlog. */
  sprint: number | null;
  submit: NewIssueSubmit;
  created: (outcome: NewIssueCreated) => void;
  /** A lost right or an archived project: the dialog closed, the page shows its read-only state and says why. */
  refused: (message: string) => void;
  /** The title to start with (the command menu's typed words), the caret at its end. */
  title?: string;
  /** Opened from the command menu: the dialog ignores a plain Enter until it has seen another key or a pointer press (`holdMenuEnter`). */
  fromMenu?: true;
  /** A line under the dialog's head saying what the new issue will be linked to (a request's "Link a new issue"). */
  preset?: string;
}

/** Labels as typed: split on commas, trimmed, blanks and repeats dropped (as the issue's Details save them), whatever their number and length. */
export function splitLabels(typed: string): string[] {
  return [
    ...new Set(
      typed
        .replaceAll('\u0000', '')
        .split(',')
        .map((label) => label.trim())
        .filter((label) => label !== ''),
    ),
  ];
}

/** The labels to send: `splitLabels`, or null when too many or too long. */
export function parseLabels(typed: string): string[] | null {
  const labels = splitLabels(typed);
  return labels.length > 20 || labels.some((label) => label.length > 50) ? null : labels;
}

/** The command menu's New issue on a page that shows the button (Issues, Backlog, Board), where C works too: it opens this page's dialog with the menu's typed title, its focus to go back to, and the menu's Enter held. */
export function newIssueVerb(button: () => NewIssueButton | undefined): CommandVerb {
  return {
    id: 'new-issue',
    ...newIssueWords(),
    icon: 'plus',
    keys: 'C',
    open: ({ title, returnTo }) => void button()?.open({ title, returnTo, fromMenu: true }),
  };
}

/** C pressed on Issues, Backlog or Board while the page still reads its project, before its New issue is drawn (files-d review minor 6): the page keeps the press and New issue opens as soon as its button is drawn. Dropped by the next key or pointer press, when focus went into a field, when the page's key changes, when the read ends without a project (a later Try again opens nothing) or when the project's rights say the person may not create (minors round 5, m1). Call it in the page's injection context with its button, its store (the project, null until read, and the read's state), the page's key, whether the person may create there and its host; hand the answer every key of the page's `document:keydown`. Once the button is drawn its own listener takes C. */
export function earlyNewIssue(
  button: () => NewIssueButton | undefined,
  read: { project: () => unknown; state: () => string },
  key: () => string,
  may: () => boolean,
  host: Element,
): (event: KeyboardEvent) => void {
  const dialog = inject(Dialog);
  const doc = inject(DOCUMENT);
  /** The page's key when C was pressed, null with no press kept. */
  const pressed = signal<string | null>(null);
  const drop = () => pressed.set(null);
  doc.addEventListener('pointerdown', drop, true);
  inject(DestroyRef).onDestroy(() => doc.removeEventListener('pointerdown', drop, true));
  effect(() => {
    const at = pressed();
    if (at === null) return;
    const shown = button();
    const known = !!read.project();
    if (at !== key() || (!known && read.state() !== 'loading')) return drop();
    if (!shown && (!known || may())) return;
    drop();
    const typing = doc.activeElement?.closest('input, textarea, select, [contenteditable]');
    if (shown && !typing) untracked(() => void shown.open());
  });
  return (event) => {
    // A held C's repeats are the same press.
    if (event.repeat) return;
    const early =
      !button() &&
      !read.project() &&
      read.state() === 'loading' &&
      opensOnKey(event, dialog.openDialogs.length, 'c', host);
    pressed.set(early ? key() : null);
    if (early) event.preventDefault();
  };
}

export const LOAD_FAILED = $localize`The New issue form could not be loaded. Reload the page and try again.`;

/** The page header's primary action on Issues, Backlog and Board (design 2026-11-23, "New issue"): the orange button with its key cap, and the C key anywhere on the page outside a field, menu or dialog. The dialog is loaded on first open (its own chunk); focus returns to this button when it closes. The page shows it only to people who may create issues in a project that is not archived. */
@Component({
  selector: 'app-new-issue-button',
  imports: [ButtonDirective, Icon, KeyCap],
  host: { '(document:keydown)': 'key($event)' },
  template: `
    <button
      #button
      type="button"
      appButton="accent"
      size="md"
      [attr.aria-keyshortcuts]="'C'"
      [busy]="opening()"
      (click)="open()"
    >
      <app-icon name="plus" /><ng-container i18n>New issue</ng-container
      ><app-key-cap bare [key]="'C'" />
    </button>
  `,
  styles: `
    button {
      gap: var(--space-8);
    }
  `,
})
export class NewIssueButton {
  readonly project = input.required<ProjectDetail>();
  readonly sprint = input<number | null>(null);
  readonly submit = input.required<NewIssueSubmit>();
  readonly created = output<NewIssueCreated>();
  /** Told after a refusal closed the dialog, when the button itself may be gone with the rights: a function, not an output. */
  readonly refused = input.required<(message: string) => void>();
  private readonly dialog = inject(Dialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  protected readonly opening = signal(false);
  private readonly toasts = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  /** The dialog's lazy chunk; it fails in a stale tab after a redeploy or offline. */
  protected load = () => import('./new-issue-dialog');
  private ref: Pick<DialogRef, 'close'> | null = null;
  private opened = '';

  constructor() {
    // The dialog belongs to the project it was opened for: another project, or the page going away, closes it unsent.
    const key = computed(() => this.project().key);
    effect(() => {
      const now = key();
      untracked(() => {
        if (this.opened && now !== this.opened) this.ref?.close();
      });
    });
    this.destroyRef.onDestroy(() => this.ref?.close());
  }

  protected key(event: KeyboardEvent): void {
    // A preview's frame has no C (issue preview design, "Keyboard"): asked as a part outside every frame.
    if (!opensOnKey(event, this.dialog.openDialogs.length, 'c', this.host)) return;
    event.preventDefault();
    void this.open();
  }

  /** Another dialog is open, or the command menu is on its way: New issue never opens under or over it, also when one came while its chunk loaded (a C typed right after Mod+K, or just before it). */
  private blocked(): boolean {
    return this.dialog.openDialogs.length > 0 || menuLoading();
  }

  /** Opens the dialog. The command menu passes the typed title, the element focus goes back to (when it is still in the document; else this button) and `fromMenu`, so the dialog ignores the menu's Enter; an empty page's own New issue passes itself. Once an issue was created from the page focus comes back to this button. */
  async open(
    how: { title?: string | null; returnTo?: HTMLElement | null; fromMenu?: true } = {},
  ): Promise<void> {
    if (this.opening() || this.blocked()) return;
    this.opening.set(true);
    try {
      let openNewIssue: Awaited<ReturnType<typeof this.load>>['openNewIssue'];
      try {
        ({ openNewIssue } = await this.load());
      } catch {
        this.toasts.show(LOAD_FAILED);
        return;
      }
      if (this.blocked()) return;
      this.opened = this.project().key;
      const button = this.button().nativeElement;
      const returnTo = how.returnTo?.isConnected ? how.returnTo : button;
      const ref = openNewIssue(this.dialog, returnTo, {
        project: this.project(),
        sprint: this.sprint(),
        submit: this.submit(),
        created: (outcome) => {
          // The page went while the create or its files were on their way (in-app Back): nothing hears the output, so the toast is said here, plainly (files-d review minor 11).
          if (this.destroyRef.destroyed) {
            const { key, sprintFailed, notAdded } = outcome;
            this.toasts.show(
              createdSaid(sprintFailed ?? $localize`Created ${key}:key:.`, notAdded),
              sprintFailed ? 'failure' : 'done',
              ['/issues', key],
            );
            return;
          }
          // After a create from the page focus comes back here, not to `returnTo`: an empty page's New issue leaves with its stage once the issue is there, and focus would fall to the page's body. The menu's opener keeps it.
          if (!how.fromMenu) ref.config.restoreFocus = button;
          this.created.emit(outcome);
        },
        refused: this.refused(),
        ...(how.title ? { title: how.title } : {}),
        ...(how.fromMenu ? { fromMenu: how.fromMenu } : {}),
      });
      this.ref = ref;
    } finally {
      this.opening.set(false);
    }
  }
}
