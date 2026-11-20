import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IssueKey } from '../parts/issue-key';
import { PriorityGlyph } from '../parts/priority-glyph';
import { SizeChip } from '../parts/size-chip';
import { StatusGlyph } from '../parts/status-glyph';
import { ToastService } from '../parts/toast.service';
import { TypeIcon } from '../parts/type-icon';
import { Face } from '../people/face';
import { ActivityList } from './activity-list';
import { IssueStore } from './issue.store';
import { MarkdownView } from './markdown-view';

const PRIORITY = {
  highest: $localize`Highest`,
  high: $localize`High`,
  medium: $localize`Medium`,
  low: $localize`Low`,
  lowest: $localize`Lowest`,
};
const MORE_FAILED = $localize`Earlier changes could not be loaded. Try again.`;

@Component({
  selector: 'app-issue-page',
  imports: [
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
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }
    h2 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    section.card {
      padding: 16px 18px;
    }
    section.card h2 {
      margin-bottom: 8px;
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
    dd {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      margin: 0;
    }
    dt {
      color: var(--text2);
    }
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueStore);
  private readonly toasts = inject(ToastService);
  protected readonly priorityName = computed(() => {
    const issue = this.store.issue();
    return issue ? PRIORITY[issue.priority] : '';
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => void this.store.load(key));
    });
  }

  protected async more(): Promise<void> {
    if (!(await this.store.moreHistory())) this.toasts.show(MORE_FAILED);
    else if (this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }
}
