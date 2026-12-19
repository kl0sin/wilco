import { Component, computed, inject, input } from '@angular/core';
import { attachmentIdOf } from '@wilco/contracts';
import { AttachmentsStore } from '../attachments/attachments.store';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { IssueStore } from './issue.store';
import { renderMarkdown } from './markdown';

/** Bound with `[innerHTML]`, so Angular's sanitizer has the last word. A mention is drawn with the person's current name from the issue's people (the readers of its project), where an issue's store is there. A picture of the issue's files is drawn while the file is live, and opens the viewer on a click, Enter or Space (attachments design); the id is read from the raw `src` attribute, never the resolved address. */
@Component({
  selector: 'app-markdown',
  host: {
    '(click)': 'open($event)',
    '(keydown)': 'key($event)',
    '[style.opacity]': 'prose() ? null : 0',
  },
  template: `<div class="prose" [innerHTML]="html()"></div>`,
})
export class MarkdownView {
  readonly source = input.required<string>();
  /** A customer wrote it: drawn by the outsider's rules (`renderMarkdown`). */
  readonly outside = input(false);
  /** Drawn but not seen until prose.css is in, so the text never shows unstyled. */
  protected readonly prose = inject(PROSE_STYLES)();
  private readonly store = inject(IssueStore, { optional: true });
  private readonly files = inject(AttachmentsStore, { optional: true });
  private readonly names = computed(
    () => new Map((this.store?.people() ?? []).map((person) => [person.id, person.name])),
  );
  protected readonly html = computed(() =>
    renderMarkdown(
      this.source(),
      this.names(),
      this.files?.live(),
      this.files?.sizes(),
      this.outside(),
    ),
  );

  protected open(event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLImageElement) || !target.classList.contains('wl-file')) return;
    const id = attachmentIdOf(target.getAttribute('src') ?? '');
    if (!id || !this.files) return;
    event.preventDefault();
    this.files.viewing.set({ id, opener: target });
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') this.open(event);
  }
}
