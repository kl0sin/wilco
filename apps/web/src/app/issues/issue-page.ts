import {
  Component,
  ElementRef,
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
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { PageState } from '../ui/molecules/page-state';
import { ActivitySection } from './activity-section';
import { DescriptionCard } from './description-card';
import { DetailsRail } from './details-rail';
import { IssueEditor, type EditResult } from './issue-editor';
import { IssueHeader } from './issue-header';
import { IssueStore } from './issue.store';
import { MovePanel } from './move-panel';
import { mayWork } from './project-role';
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
    /* issue-c frames 01, 05 and 08: the header and the body in the main column, Details beside them (32 apart), the header 28 above the body. In the page's order Details comes right after the header, so Tab goes from the status into the rail and the single column of a narrow window shows Details before the description and the history. The rail is 340 at 1280 and 320 on a smaller window (frame 05): 28 % of the page between the two, without a third breakpoint. */
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) clamp(
          var(--rail-width-compact),
          28%,
          var(--rail-width)
        );
      grid-template-rows: auto 1fr;
      grid-template-areas:
        'head rail'
        'body rail';
      gap: var(--space-28) var(--space-32);
      align-items: start;
    }
    app-issue-header {
      grid-area: head;
    }
    app-details-rail {
      grid-area: rail;
      min-inline-size: 0;
    }
    .body {
      grid-area: body;
      display: flex;
      flex-direction: column;
      gap: var(--space-28);
      min-inline-size: 0;
    }
    /* Activity sits 36 under the description (28 and 8). */
    app-activity-section {
      margin-block-start: var(--space-8);
    }
    /* Between 640 and 900 the open rail keeps its own width under the header instead of stretching to the column, so each value stays next to its chevron (app-designed, not drawn); under 640 the closed Details takes the column (frame 09). */
    @media (width < 900px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: none;
        grid-template-areas: 'head' 'rail' 'body';
        row-gap: var(--space-24);
      }
      app-details-rail {
        max-inline-size: var(--rail-width);
      }
    }
    @media (width < 640px) {
      app-details-rail {
        max-inline-size: none;
      }
    }
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueStore);
  protected readonly editor = inject(IssueEditor);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** From the caller's role in the project (decision 6), never the session's rules: a Viewer changes nothing, a Member of a private project may. */
  protected readonly canUpdate = computed(() => mayWork(this.store.project()?.role));
  protected readonly canMove = this.canUpdate;
  protected readonly retry = new Retry();
  private readonly header = viewChild(IssueHeader);
  private readonly card = viewChild(DescriptionCard);
  private readonly activity = viewChild(ActivitySection);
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
    if (result.closed) this.soon(() => this.focusStatus());
    this.settle(result.outcome);
  }

  protected closeMove(): void {
    this.editor.closeMove();
    this.soon(() => this.focusStatus());
  }

  protected async pick(change: Omit<UpdateIssue, 'version'>): Promise<void> {
    this.settle(await this.editor.pick(change));
  }

  /** Edit labels opens the field with the labels as they are, focused (wave C decision 10). */
  protected editLabels(): void {
    this.editor.editLabels();
    this.soon(() => this.rail()?.focusLabels());
  }

  /** Focus goes back to Edit labels only after Enter (`back`), never after the field was left. */
  protected async saveLabels({ back }: { back: boolean }): Promise<void> {
    const result = await this.editor.saveLabels();
    if (result === 'invalid') this.rail()?.focusLabelsError();
    else if (result !== null) {
      if (result.ok && back) this.soon(() => this.rail()?.focusLabels());
      this.settle(result);
    }
  }

  protected cancelLabels(): void {
    this.editor.cancelLabels();
    this.soon(() => this.rail()?.focusLabels());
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

  /** Without the right to save, closing keeps the draft for when the right comes back, and focus goes to the heading (there is no Edit). */
  protected closeDescription(): void {
    if (!this.canUpdate()) {
      this.editor.hideDescription();
      refocusAfterRender(this.injector, this.host);
      return;
    }
    this.editor.closeDescription();
    this.soon(() => this.card()?.focus());
  }

  /** Says why a save was refused (nothing for one that was dropped); a save that worked takes a failed save's toast away, unless a refused draft is still open. A refusal for the role closes the editors whose controls are gone (the description stays, read-only), and puts focus on the heading when it was in one of them. */
  private settle(result: EditResult): void {
    if (!result.ok) {
      if (result.reason === 'forbidden') {
        this.editor.stopEditing();
        refocusAfterRender(this.injector, this.host);
      }
      if (result.reason !== 'dropped') this.toasts.show(SAVE_MESSAGES[result.reason]);
    } else if (!('closed' in result) && isSaveMessage(this.toasts.message())) {
      if (!this.editor.draftOpen()) this.toasts.dismiss();
    }
  }

  /** The last page takes Show earlier changes away: focus then goes to the first entry that arrived, not to the body. */
  protected async more(): Promise<void> {
    const first = this.store.history().length;
    const loaded = await this.store.moreHistory();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded) {
      if (this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
      refocusAfterRender(this.injector, this.host, () => this.activity()?.row(first) ?? null);
    }
  }

  /** The status pill after a move panel closed; the heading when the status is no longer a control (no move left from it). */
  private focusStatus(): void {
    if (!this.header()?.focusStatus()) focusHeading(this.host);
  }

  private soon(focus: () => void): void {
    afterNextRender(focus, { injector: this.injector });
  }
}
