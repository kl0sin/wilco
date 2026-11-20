import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IssueKey } from '../ui/atoms/issue-key';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { ToastService } from '../toasts/toast.service';
import { TypeIcon } from '../ui/atoms/type-icon';
import { Face } from '../ui/atoms/face';
import { SessionStore } from '../session/session.store';
import { IssueListStore } from './issue-list.store';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';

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
  ],
  providers: [IssueListStore],
  templateUrl: './issue-list-page.html',
  styles: `
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    /* Shrinks below the field's 360 px when the head wraps at a narrow width, so the field stays inside the gutter. */
    .add-box {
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
    .add svg {
      position: absolute;
      inset-block: 0;
      inset-inline-start: var(--space-14);
      margin-block: auto;
      pointer-events: none;
    }
    .add input {
      --input-pad-start: var(--space-36);
    }
    .added {
      margin: 4px 0 0;
      min-height: 20px;
      color: var(--text2);
    }
    ul {
      margin: 16px 0 0;
      padding: 0;
      list-style: none;
    }
    li + li {
      border-top: 1px solid var(--hairline2);
    }
    li a {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 44px;
      padding: 0 16px;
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
      font-size: 14px;
      font-weight: 550;
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--text2);
    }
    .slot {
      width: 22px;
      height: 22px;
    }
    .more {
      align-self: flex-start;
      margin-top: 10px;
    }
  `,
})
export class IssueListPage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueListStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  protected readonly added = signal('');
  /** A create is on its way: Enter again sends nothing. */
  protected readonly busy = signal(false);
  protected readonly mayAdd = () => this.session.can('create', 'Issue');

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another project: nothing said about the last one, and its add no longer blocks this one.
        this.added.set('');
        this.busy.set(false);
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

  protected async more(): Promise<void> {
    const loaded = await this.store.more();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }
}
