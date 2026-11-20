import { CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Priority, Size, Status, UpdateIssue } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ToastService } from '../toasts/toast.service';
import { TypeIcon } from '../ui/atoms/type-icon';
import { Face } from '../ui/atoms/face';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { PageState } from '../ui/molecules/page-state';
import { dropDraft, keepDraft, readDraft } from '../session/drafts';
import { SessionStore } from '../session/session.store';
import { ActivityList } from './activity-list';
import { IssueStore, SAVE_TOASTS } from './issue.store';
import { MarkdownView } from './markdown-view';
import { MovePanel } from './move-panel';
import { PRIORITY_NAMES } from './priority-names';

const MORE_FAILED = $localize`Earlier changes could not be loaded. Try again.`;
const LABELS_TOO_MANY = $localize`Up to 20 labels, each at most 50 characters.`;
const UNASSIGNED = $localize`Unassigned`;
const NONE = $localize`None`;
const PRIORITIES: readonly Priority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];
/** PostgreSQL text cannot hold U+0000, and the API refuses it. */
const clean = (text: string) => text.replaceAll('\u0000', '');

@Component({
  selector: 'app-issue-page',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemRadio,
    DatePipe,
    RouterLink,
    ButtonDirective,
    LinkDirective,
    InputDirective,
    IssueKey,
    TypeIcon,
    StatusGlyph,
    PriorityGlyph,
    SizeChip,
    Face,
    MarkdownView,
    ActivityList,
    MovePanel,
    Page,
    PageState,
  ],
  providers: [IssueStore],
  templateUrl: './issue-page.html',
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--rail-width);
      gap: var(--space-24);
      align-items: start;
    }
    @media (width < 900px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .main {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      min-width: 0;
    }
    .keyline,
    .row,
    .card-head,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
    }
    .title-button {
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: text;
    }
    /* The field takes the heading's place and type while the title is edited. */
    .title-input {
      --input-font: var(--fw-display) var(--fs-display-compact) / var(--lh-display-compact)
        var(--font-display);
    }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-compact);
      line-height: var(--lh-display-compact);
      font-weight: var(--fw-display);
      overflow-wrap: anywhere;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    section.card {
      padding: var(--space-16) var(--space-18);
    }
    .card-head {
      justify-content: space-between;
      margin-bottom: var(--space-8);
    }
    .actions {
      margin-top: var(--space-8);
    }
    .quiet {
      color: var(--text3);
    }
    .more {
      align-self: flex-start;
    }
    .rail {
      padding: var(--space-16) var(--space-20) var(--space-18);
      border-radius: var(--radius-panel);
      background: var(--panel);
      box-shadow: var(--panel-shadow);
    }
    dl {
      display: grid;
      grid-template-columns: 96px minmax(0, 1fr);
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
    }
    dt,
    dd {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-height: var(--space-28);
      margin: 0;
    }
    dt {
      color: var(--text2);
    }
    /* A ghost button the height of the row, its text where a plain value would stand. */
    .value {
      --button-height: var(--control-sm);
      --button-pad: var(--space-6);
      min-inline-size: var(--space-24);
      margin-inline-start: calc(-1 * var(--space-6));
    }
    /* The status for a person who cannot move it: glyph and name as the Details rail draws them, no ring, so it does not read as a control (app-designed). */
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--control-md);
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .labels-box {
      flex: 1;
      min-width: 0;
    }
    /* As high as the rail's rows, in the rail's type. */
    .labels {
      --input-height: var(--control-sm);
      --input-pad: var(--space-10);
      --input-font: var(--fw-regular) var(--fs-small) / var(--lh-small) var(--font-sans);
    }
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly canUpdate = computed(() => this.session.can('update', 'Issue'));
  protected readonly canMove = computed(() => this.session.can('transition', 'Issue'));
  protected readonly priorities = PRIORITIES;
  protected readonly priorityNames = PRIORITY_NAMES;
  protected readonly sizes = SIZES;
  protected readonly priorityName = computed(() => {
    const issue = this.store.issue();
    return issue ? (PRIORITY_NAMES[issue.priority] ?? '') : '';
  });
  /** The rail's buttons say which field they change, not only its value. */
  protected readonly railNames = computed(() => {
    const issue = this.store.issue();
    if (!issue) return null;
    return {
      assignee: $localize`Assignee: ${issue.assignee?.name ?? UNASSIGNED}:value:`,
      type: $localize`Type: ${issue.type.name}:value:`,
      priority: $localize`Priority: ${this.priorityName()}:value:`,
      size: $localize`Size: ${issue.size ?? NONE}:value:`,
    };
  });
  protected readonly editingTitle = signal(false);
  protected readonly titleDraft = signal('');
  private savingTitle = false;
  /** What was typed into Labels and is not saved yet; null shows the issue's labels. */
  protected readonly labelsDraft = signal<string | null>(null);
  protected readonly labelsError = signal('');
  private savingLabels = false;
  protected readonly editingDescription = signal(false);
  protected readonly descriptionDraft = signal('');
  private savingDescription = false;
  /** The status being moved to, while the move panel is open; a list of one, so another status gets a fresh panel. */
  protected readonly moving = signal<Status | null>(null);
  protected readonly panels = computed(() => {
    const target = this.moving();
    return target ? [target] : [];
  });
  /** The status whose move is on its way. */
  private savingMove: Status | null = null;
  protected readonly retry = new Retry();
  /** Counts the issues shown: a save that answers after the page moved on changes nothing here. */
  private visit = 0;

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another issue: a Try again still on its way for the last one no longer holds the failed state up.
        this.retry.forget();
        void this.open(key);
      });
    });
  }

  /** Shows the issue with this key, from a clean page: nothing being edited, the last visit's saves ignored. */
  private open(key: string): Promise<void> {
    this.visit++;
    this.editingTitle.set(false);
    this.savingTitle = false;
    this.labelsDraft.set(null);
    this.labelsError.set('');
    this.savingLabels = false;
    this.editingDescription.set(false);
    this.savingDescription = false;
    this.moving.set(null);
    this.savingMove = null;
    const visit = this.visit;
    return this.store.load(key).then(() => this.reopenDraft(key, visit));
  }

  protected tryAgain(): void {
    const key = this.key();
    void this.retry.again(() => this.open(key));
  }

  protected statusOf(id: string): Status | null {
    return this.store.project()?.statuses.find((status) => status.id === id) ?? null;
  }

  protected editTitle(title: string): void {
    this.titleDraft.set(title);
    this.editingTitle.set(true);
    this.focusSoon('#title-input', true);
  }

  /**
   * Enter (`back` true) and leaving the field both land here; only the first saves. The field stays open with
   * what was typed until the save worked. Focus goes back to the title only after Enter, never after a blur.
   */
  protected async saveTitle(typed: string, back: boolean): Promise<void> {
    if (!this.editingTitle() || this.savingTitle) return;
    const title = clean(typed).trim();
    if (title === '' || title === this.store.issue()?.title) {
      this.closeTitle(back);
      return;
    }
    const visit = this.visit;
    this.savingTitle = true;
    let ok: boolean;
    try {
      ok = await this.saved(this.store.update({ title }), visit);
      if (ok) this.closeTitle(back);
    } finally {
      if (visit === this.visit) this.savingTitle = false;
    }
    if (ok) this.afterSave();
  }

  protected closeTitle(back: boolean): void {
    this.editingTitle.set(false);
    if (back) this.focusSoon('#title-button');
  }

  /** The panel stays open until the move is saved, so a refused move keeps the note and the resolution. */
  protected async move(
    target: Status,
    extra: { resolution?: string; note?: string },
  ): Promise<void> {
    if (this.savingMove === target) return;
    const visit = this.visit;
    this.savingMove = target;
    let saved: boolean;
    try {
      saved = await this.saved(this.store.move(target.id, extra), visit);
      // Only this move's own panel closes: one for another status may have opened meanwhile.
      const reachable = this.store
        .issue()
        ?.transitions.some((transition) => transition.toStatusId === target.id);
      if (visit === this.visit && this.moving() === target && (saved || !reachable)) {
        this.closeMove();
      }
    } finally {
      if (this.savingMove === target) this.savingMove = null;
    }
    if (saved) this.afterSave();
  }

  protected closeMove(): void {
    this.moving.set(null);
    this.focusSoon('#status-button');
  }

  protected setAssignee(id: string | null): void {
    if ((this.store.issue()?.assignee?.id ?? null) !== id) this.pick({ assigneeId: id });
  }

  protected setType(id: string): void {
    if (this.store.issue()?.type.id !== id) this.pick({ typeId: id });
  }

  protected setPriority(priority: Priority): void {
    if (this.store.issue()?.priority !== priority) this.pick({ priority });
  }

  protected setSize(size: Size | null): void {
    if (this.store.issue()?.size !== size) this.pick({ size });
  }

  protected typeLabels(typed: string): void {
    this.labelsDraft.set(typed);
    this.labelsError.set('');
  }

  /** Split on commas, trimmed, blanks and repeats dropped; saved only when the list differs. What was typed stays until it is saved. */
  protected async saveLabels(field: HTMLInputElement): Promise<void> {
    const typed = this.labelsDraft();
    if (typed === null || this.savingLabels) return;
    const labels = [
      ...new Set(
        clean(typed)
          .split(',')
          .map((label) => label.trim())
          .filter((label) => label !== ''),
      ),
    ];
    if (labels.length > 20 || labels.some((label) => label.length > 50)) {
      this.labelsError.set(LABELS_TOO_MANY);
      field.focus();
      return;
    }
    const current = this.store.issue()?.labels ?? [];
    if (labels.length === current.length && labels.every((label, i) => label === current[i])) {
      this.labelsDraft.set(null);
      return;
    }
    const visit = this.visit;
    this.savingLabels = true;
    let ok: boolean;
    try {
      ok = await this.saved(this.store.update({ labels }), visit);
      if (ok) this.labelsDraft.set(null);
    } finally {
      if (visit === this.visit) this.savingLabels = false;
    }
    if (ok) this.afterSave();
  }

  protected cancelLabels(): void {
    this.labelsDraft.set(null);
    this.labelsError.set('');
  }

  protected editDescription(description: string): void {
    this.descriptionDraft.set(description);
    this.editingDescription.set(true);
    this.focusSoon('#description-input');
  }

  /** What is typed is also kept for this person and issue, so it survives an ended session and comes back with the page. */
  protected typeDescription(text: string): void {
    this.descriptionDraft.set(text);
    const person = this.session.person()?.id;
    if (person) keepDraft(person, this.key(), text);
  }

  /** Opens the editor with a draft this person left on this issue, without taking focus from the page. */
  private reopenDraft(key: string, visit: number): void {
    const person = this.session.person()?.id;
    if (!person || visit !== this.visit || this.store.state() !== 'ready' || !this.canUpdate()) {
      return;
    }
    const draft = readDraft(person, key);
    if (draft === null) return;
    this.descriptionDraft.set(draft);
    this.editingDescription.set(true);
  }

  /** The editor stays open until the text is saved, so a refused save loses nothing. */
  protected async saveDescription(): Promise<void> {
    if (this.savingDescription) return;
    const description = clean(this.descriptionDraft());
    if (description === this.store.issue()?.description) {
      this.closeDescription();
      return;
    }
    const visit = this.visit;
    this.savingDescription = true;
    let ok: boolean;
    try {
      ok = await this.saved(this.store.update({ description }), visit);
      if (ok) this.closeDescription();
    } finally {
      if (visit === this.visit) this.savingDescription = false;
    }
    if (ok) this.afterSave();
  }

  /** After a save or a cancel: the kept draft goes too. */
  protected closeDescription(): void {
    const person = this.session.person()?.id;
    if (person) dropDraft(person, this.key());
    this.editingDescription.set(false);
    this.focusSoon('#description-edit');
  }

  private async pick(change: Omit<UpdateIssue, 'version'>): Promise<void> {
    if (await this.saved(this.store.update(change), this.visit)) this.afterSave();
  }

  /** True when the save worked and the page still shows that issue. */
  private async saved(saving: Promise<boolean>, visit: number): Promise<boolean> {
    return (await saving) && visit === this.visit;
  }

  /** A save that worked takes a failed save's toast away, unless a refused draft is still open. */
  private afterSave(): void {
    if (!SAVE_TOASTS.includes(this.toasts.message() ?? '')) return;
    const draftOpen =
      this.editingTitle() ||
      this.labelsDraft() !== null ||
      this.editingDescription() ||
      this.moving() !== null;
    if (!draftOpen) this.toasts.dismiss();
  }

  protected async more(): Promise<void> {
    const loaded = await this.store.moreHistory();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }

  private focusSoon(selector: string, select = false): void {
    afterNextRender(
      () => {
        const target = this.host.querySelector<HTMLInputElement>(selector);
        target?.focus();
        if (select) target?.select();
      },
      { injector: this.injector },
    );
  }
}
