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
import type { Priority, Size, Status } from '@wilco/contracts';
import { IssueKey } from '../parts/issue-key';
import { PriorityGlyph } from '../parts/priority-glyph';
import { SizeChip } from '../parts/size-chip';
import { StatusGlyph } from '../parts/status-glyph';
import { ToastService } from '../parts/toast.service';
import { TypeIcon } from '../parts/type-icon';
import { Face } from '../people/face';
import { SessionStore } from '../session/session.store';
import { ActivityList } from './activity-list';
import { IssueStore } from './issue.store';
import { MarkdownView } from './markdown-view';
import { MovePanel } from './move-panel';
import { PRIORITY_NAMES } from './priority-names';

const MORE_FAILED = $localize`Earlier changes could not be loaded. Try again.`;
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
    IssueKey,
    TypeIcon,
    StatusGlyph,
    PriorityGlyph,
    SizeChip,
    Face,
    MarkdownView,
    ActivityList,
    MovePanel,
  ],
  providers: [IssueStore],
  templateUrl: './issue-page.html',
  styles: `
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 340px;
      gap: 24px;
      align-items: start;
    }
    @media (max-width: 900px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .main {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
    }
    .keyline,
    .row,
    .card-head,
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }
    .title-button {
      padding: 0;
      border: 0;
      border-radius: 6px;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: text;
    }
    .title-input {
      width: 100%;
      font: inherit;
    }
    h2 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    section.card {
      padding: 16px 18px;
    }
    .card-head {
      justify-content: space-between;
      margin-bottom: 8px;
    }
    textarea {
      display: block;
      width: 100%;
      box-sizing: border-box;
      padding: 8px 14px;
      border: 0;
      border-radius: 8px;
      background: var(--field);
      box-shadow: inset 0 0 0 1px var(--control-ring);
      font: 13px/20px var(--font-mono);
      color: var(--text);
    }
    .actions {
      margin-top: 8px;
    }
    .quiet {
      color: var(--text3);
    }
    .more {
      align-self: flex-start;
    }
    .rail {
      padding: 16px 20px 18px;
      border-radius: 12px;
      background: var(--panel);
      box-shadow: var(--panel-shadow);
    }
    dl {
      display: grid;
      grid-template-columns: 96px minmax(0, 1fr);
      margin: 8px 0 0;
      font-size: 13px;
    }
    dt,
    dd,
    .value {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      margin: 0;
    }
    dt {
      color: var(--text2);
    }
    .value {
      min-width: 24px;
      padding: 0 6px;
      margin-left: -6px;
      border: 0;
      border-radius: 6px;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .labels {
      width: 100%;
      height: 28px;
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
  protected readonly editingTitle = signal(false);
  protected readonly titleDraft = signal('');
  protected readonly editingDescription = signal(false);
  protected readonly descriptionDraft = signal('');
  private savingDescription = false;
  /** The status being moved to, while the move panel is open. */
  protected readonly moving = signal<Status | null>(null);
  private savingMove = false;
  /** Counts the issues shown: a save that answers after the page moved on changes nothing here. */
  private visit = 0;

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        this.visit++;
        this.editingTitle.set(false);
        this.editingDescription.set(false);
        this.savingDescription = false;
        this.moving.set(null);
        this.savingMove = false;
        void this.store.load(key);
      });
    });
  }

  protected statusOf(id: string): Status | null {
    return this.store.project()?.statuses.find((status) => status.id === id) ?? null;
  }

  protected editTitle(title: string): void {
    this.titleDraft.set(title);
    this.editingTitle.set(true);
    this.focusSoon('#title-input', true);
  }

  /** Enter and leaving the field both land here; only the first saves. A failed save shows the title the server has, as the toast says. */
  protected saveTitle(typed: string): void {
    if (!this.editingTitle()) return;
    this.closeTitle();
    const title = clean(typed).trim();
    if (title === '' || title === this.store.issue()?.title) return;
    void this.store.update({ title });
  }

  protected closeTitle(): void {
    this.editingTitle.set(false);
    this.focusSoon('#title-button');
  }

  /** The panel stays open until the move is saved, so a refused move keeps the note and the resolution. */
  protected async move(extra: { resolution?: string; note?: string }): Promise<void> {
    const target = this.moving();
    if (!target || this.savingMove) return;
    const visit = this.visit;
    this.savingMove = true;
    try {
      if ((await this.store.move(target.id, extra)) && visit === this.visit) this.closeMove();
    } finally {
      if (visit === this.visit) this.savingMove = false;
    }
  }

  protected closeMove(): void {
    this.moving.set(null);
    this.focusSoon('#status-button');
  }

  protected setAssignee(id: string | null): void {
    if ((this.store.issue()?.assignee?.id ?? null) !== id)
      void this.store.update({ assigneeId: id });
  }

  protected setType(id: string): void {
    if (this.store.issue()?.type.id !== id) void this.store.update({ typeId: id });
  }

  protected setPriority(priority: Priority): void {
    if (this.store.issue()?.priority !== priority) void this.store.update({ priority });
  }

  protected setSize(size: Size | null): void {
    if (this.store.issue()?.size !== size) void this.store.update({ size });
  }

  /** Split on commas, trimmed, blanks and repeats dropped; saved only when the list differs. */
  protected saveLabels(field: HTMLInputElement): void {
    const labels = [
      ...new Set(
        clean(field.value)
          .split(',')
          .map((label) => label.trim())
          .filter((label) => label !== ''),
      ),
    ];
    field.value = labels.join(', ');
    const current = this.store.issue()?.labels ?? [];
    if (labels.length === current.length && labels.every((label, i) => label === current[i])) {
      return;
    }
    void this.store.update({ labels });
  }

  protected editDescription(description: string): void {
    this.descriptionDraft.set(description);
    this.editingDescription.set(true);
    this.focusSoon('#description-input');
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
    try {
      if ((await this.store.update({ description })) && visit === this.visit) {
        this.closeDescription();
      }
    } finally {
      if (visit === this.visit) this.savingDescription = false;
    }
  }

  protected closeDescription(): void {
    this.editingDescription.set(false);
    this.focusSoon('#description-edit');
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
