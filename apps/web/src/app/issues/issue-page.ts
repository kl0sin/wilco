import {
  Component,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Status, UpdateIssue } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { ToastService } from '../toasts/toast.service';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { PageState } from '../ui/molecules/page-state';
import { SessionStore } from '../session/session.store';
import { ActivitySection } from './activity-section';
import { DescriptionCard } from './description-card';
import { DetailsRail } from './details-rail';
import { IssueEditor, type EditResult } from './issue-editor';
import { IssueHeader } from './issue-header';
import { IssueStore } from './issue.store';
import { MovePanel } from './move-panel';
import { SAVE_MESSAGES, isSaveMessage } from './save-messages';

const MORE_FAILED = $localize`Earlier changes could not be loaded. Try again.`;

/** The issue page (container): the route's key, the store and the editor, the state switch, what a save's outcome says, and where focus goes after an editor closes. */
@Component({
  selector: 'app-issue-page',
  imports: [
    RouterLink,
    LinkDirective,
    Page,
    PageState,
    IssueHeader,
    MovePanel,
    DescriptionCard,
    ActivitySection,
    DetailsRail,
  ],
  providers: [IssueStore, IssueEditor],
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
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueStore);
  protected readonly editor = inject(IssueEditor);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  protected readonly canUpdate = computed(() => this.session.can('update', 'Issue'));
  protected readonly canMove = computed(() => this.session.can('transition', 'Issue'));
  protected readonly retry = new Retry();
  private readonly header = viewChild(IssueHeader);
  private readonly card = viewChild(DescriptionCard);
  private readonly rail = viewChild(DetailsRail);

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

  private open(key: string): Promise<void> {
    return this.editor.open(key, () => this.canUpdate());
  }

  protected tryAgain(): void {
    const key = this.key();
    void this.retry.again(() => this.open(key));
  }

  protected editTitle(): void {
    this.editor.editTitle(this.store.issue()?.title ?? '');
    this.soon(() => this.header()?.focusTitleField());
  }

  /** Focus goes back to the title only after Enter (`back`), never after a blur. */
  protected async saveTitle({ typed, back }: { typed: string; back: boolean }): Promise<void> {
    const result = await this.editor.saveTitle(typed);
    if (result === null) return;
    if (result.ok && back) this.soon(() => this.header()?.focusTitle());
    this.settle(result);
  }

  protected closeTitle({ back }: { back: boolean }): void {
    this.editor.closeTitle();
    if (back) this.soon(() => this.header()?.focusTitle());
  }

  protected async move(
    target: Status,
    extra: { resolution?: string; note?: string },
  ): Promise<void> {
    const result = await this.editor.move(target, extra);
    if (result === null) return;
    if (result.closed) this.soon(() => this.header()?.focusStatus());
    this.settle(result.outcome);
  }

  protected closeMove(): void {
    this.editor.closeMove();
    this.soon(() => this.header()?.focusStatus());
  }

  protected async pick(change: Omit<UpdateIssue, 'version'>): Promise<void> {
    this.settle(await this.editor.pick(change));
  }

  protected async saveLabels(): Promise<void> {
    const result = await this.editor.saveLabels();
    if (result === 'invalid') this.rail()?.focusLabels();
    else if (result !== null) this.settle(result);
  }

  protected editDescription(): void {
    this.editor.editDescription(this.store.issue()?.description ?? '');
    this.soon(() => this.card()?.focusField());
  }

  protected async saveDescription(): Promise<void> {
    const result = await this.editor.saveDescription();
    if (result === null) return;
    if (result.ok) this.soon(() => this.card()?.focus());
    this.settle(result);
  }

  protected closeDescription(): void {
    this.editor.closeDescription();
    this.soon(() => this.card()?.focus());
  }

  /** Says why a save was refused (nothing for one that was dropped); a save that worked takes a failed save's toast away, unless a refused draft is still open. */
  private settle(result: EditResult): void {
    if (!result.ok) {
      if (result.reason !== 'dropped') this.toasts.show(SAVE_MESSAGES[result.reason]);
    } else if (!('closed' in result) && isSaveMessage(this.toasts.message())) {
      if (!this.editor.draftOpen()) this.toasts.dismiss();
    }
  }

  protected async more(): Promise<void> {
    const loaded = await this.store.moreHistory();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }

  private soon(focus: () => void): void {
    afterNextRender(focus, { injector: this.injector });
  }
}
