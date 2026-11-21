import {
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { IssueKey } from '../ui/atoms/issue-key';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ToastService } from '../toasts/toast.service';
import { TypeIcon } from '../ui/atoms/type-icon';
import { Face } from '../ui/atoms/face';
import { IssueListStore } from './issue-list.store';
import { mayWork } from './project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;

@Component({
  selector: 'app-issue-list-page',
  imports: [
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
    Page,
    PageHeader,
    PageState,
    Icon,
  ],
  providers: [IssueListStore],
  templateUrl: './issue-list-page.html',
  styles: `
    /* Shrinks below the field's 360 px when the head wraps at a narrow width, so the field stays inside the gutter. */
    .add-box {
      position: relative;
      min-inline-size: 0;
    }
    /* The pill field with its plus inside, at the start: the quick-add until it becomes a molecule. */
    .add {
      position: relative;
      display: block;
      width: 360px;
      max-width: 100%;
      color: var(--text2);
    }
    .add app-icon {
      position: absolute;
      align-items: center;
      inset-block: 0;
      inset-inline-start: var(--space-14);
      margin-block: auto;
      pointer-events: none;
    }
    .add input {
      --input-pad-start: var(--space-36);
    }
    /* Under the field, out of the flow, so the field lines up with the bottom of the heading. */
    .added {
      position: absolute;
      inset-block-start: 100%;
      inset-inline: 0;
      margin: var(--space-4) 0 0;
      min-height: var(--space-20);
      color: var(--text2);
    }
    /* The private project's line under the heading (filters mockup frame 10): the lock, then "Private." in the text colour. */
    .private {
      margin: 0;
    }
    .private app-icon {
      display: inline-flex;
      vertical-align: calc(-1 * var(--space-2));
      margin-inline-end: var(--space-6);
    }
    .private b {
      color: var(--text);
      font-weight: var(--fw-strong);
    }
    .empty {
      margin: 0;
      color: var(--text2);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li + li {
      border-top: 1px solid var(--hairline2);
    }
    li a {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      height: var(--control-xxl);
      padding: 0 var(--space-16);
      color: var(--text);
      text-decoration: none;
      /* Inside the card: the ring stays within the row (section 2.4). */
      outline-offset: var(--focus-offset-inset);
    }
    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-size: var(--fs-body);
      font-weight: var(--fw-ui);
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      color: var(--text2);
    }
    .slot {
      width: 22px;
      height: 22px;
    }
    .more {
      align-self: flex-start;
      margin-top: var(--space-10);
    }
  `,
})
export class IssueListPage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueListStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly added = signal('');
  /** A create is on its way: Enter again sends nothing. */
  protected readonly busy = signal(false);
  /** From the caller's role in the project (decision 6), never the session's rules. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()?.role));
  protected readonly retry = new Retry();

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another project: nothing said about the last one, and its add no longer blocks this one.
        this.added.set('');
        this.busy.set(false);
        // …nor does a Try again still on its way for it hold the failed state up.
        this.retry.forget();
        void this.store.load(key);
      });
    });
  }

  protected async add(field: HTMLInputElement): Promise<void> {
    const title = field.value.trim();
    if (title === '' || this.busy()) return;
    const key = this.key();
    this.busy.set(true);
    try {
      const result = await this.store.add(title);
      // The person moved to another project meanwhile: this answer is not about what they see.
      if (this.key() !== key) return;
      if (!result.ok) {
        this.added.set('');
        // A 403 read the project again: when quick add went with the role, focus goes to the heading.
        if (!this.mayAdd()) refocusAfterRender(this.injector, this.host);
        this.toasts.show(
          result.status === 403
            ? $localize`Only people with access can add issues here.`
            : $localize`The issue was not added. Press Enter to try again.`,
        );
        return;
      }
      this.toasts.dismiss();
      // Not what the person typed meanwhile.
      if (field.value.trim() === title) field.value = '';
      this.added.set($localize`Added ${result.data.key}:key:.`);
    } finally {
      if (this.key() === key) this.busy.set(false);
    }
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }

  protected async more(): Promise<void> {
    const loaded = await this.store.more();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }
}
