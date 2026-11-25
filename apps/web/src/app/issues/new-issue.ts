import { Dialog, type DialogRef } from '@angular/cdk/dialog';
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
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';

/** What the page creates: the dialog sends one id per draft, the same again after a failed try (spec section 6). */
export type NewIssueSubmit = (
  body: CreateIssue & { id: string },
) => Promise<ApiResult<{ key: string }>>;

/** One issue the dialog made: its key, the sprint it was placed in (null: the backlog), and when the sprint was asked for but could not be placed, the sentence that says so. `another`: the dialog stays open for the next one. */
export interface NewIssueCreated {
  key: string;
  sprint: number | null;
  sprintFailed: string | null;
  another: boolean;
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

/** Whether a key press is a page's single-key shortcut (C opens New issue, E edits the description): the bare letter, outside every field, menu, list and dialog (WCAG 2.2 SC 2.1.4: a single-key shortcut that a field never takes). */
export function opensOnKey(event: KeyboardEvent, openDialogs: number, letter = 'c'): boolean {
  const target = event.target as Element | null;
  return (
    event.key.toLowerCase() === letter &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.repeat &&
    !event.defaultPrevented &&
    openDialogs === 0 &&
    !target?.closest?.(
      // A trigger that opens on a typed letter (the project switcher, a select) keeps its letters.
      'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], .cdk-overlay-container',
    )
  );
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

const LOAD_FAILED = $localize`The New issue form could not be loaded. Reload the page and try again.`;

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
      <app-icon name="plus" /><ng-container i18n>New issue</ng-container><app-key-cap [key]="'C'" />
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
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  protected readonly opening = signal(false);
  private readonly toasts = inject(ToastService);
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
    inject(DestroyRef).onDestroy(() => this.ref?.close());
  }

  protected key(event: KeyboardEvent): void {
    if (!opensOnKey(event, this.dialog.openDialogs.length)) return;
    event.preventDefault();
    void this.open();
  }

  /** Another dialog is open, or the command menu is on its way: New issue never opens under or over it, also when one came while its chunk loaded (a C typed right after Mod+K, or just before it). */
  private blocked(): boolean {
    return this.dialog.openDialogs.length > 0 || menuLoading();
  }

  /** Opens the dialog. The command menu passes the typed title, the element focus goes back to (when it is still in the document; else this button) and `fromMenu`, so the dialog ignores the menu's Enter. */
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
      const returnTo = how.returnTo?.isConnected ? how.returnTo : this.button().nativeElement;
      this.ref = openNewIssue(this.dialog, returnTo, {
        project: this.project(),
        sprint: this.sprint(),
        submit: this.submit(),
        created: (outcome) => this.created.emit(outcome),
        refused: this.refused(),
        ...(how.title ? { title: how.title } : {}),
        ...(how.fromMenu ? { fromMenu: how.fromMenu } : {}),
      });
    } finally {
      this.opening.set(false);
    }
  }
}
