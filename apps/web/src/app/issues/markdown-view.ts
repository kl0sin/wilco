import { Component, computed, inject, input } from '@angular/core';
import { IssueStore } from './issue.store';
import { renderMarkdown } from './markdown';

/** Bound with `[innerHTML]`, so Angular's sanitizer has the last word. A mention is drawn with the person's current name from the issue's people (the readers of its project), where an issue's store is there. */
@Component({
  selector: 'app-markdown',
  template: `<div class="prose" [innerHTML]="html()"></div>`,
})
export class MarkdownView {
  readonly source = input.required<string>();
  private readonly store = inject(IssueStore, { optional: true });
  private readonly names = computed(
    () => new Map((this.store?.people() ?? []).map((person) => [person.id, person.name])),
  );
  protected readonly html = computed(() => renderMarkdown(this.source(), this.names()));
}
