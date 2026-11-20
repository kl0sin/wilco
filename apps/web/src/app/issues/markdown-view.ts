import { Component, computed, input } from '@angular/core';
import { renderMarkdown } from './markdown';

/** Bound with `[innerHTML]`, so Angular's sanitizer has the last word. */
@Component({
  selector: 'app-markdown',
  template: `<div class="prose" [innerHTML]="html()"></div>`,
})
export class MarkdownView {
  readonly source = input.required<string>();
  protected readonly html = computed(() => renderMarkdown(this.source()));
}
