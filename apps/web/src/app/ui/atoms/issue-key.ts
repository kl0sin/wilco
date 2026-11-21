import { Component, computed, input } from '@angular/core';

/** `xs` 11 px (keys on cards and lists, as before), `sm` 12 px (Gen 2), `md` 13 px (key preview). */
export type IssueKeySize = 'xs' | 'sm' | 'md';

/** An issue key in one run, so it reads as "FLT-449": the prefix quiet, the number strong (Gen 2, docs/design/design-system.md 2.6). */
@Component({
  selector: 'app-issue-key',
  host: { '[attr.data-size]': 'size()' },
  template: `<span class="prefix">{{ prefix() }}</span
    ><b>{{ number() }}</b>`,
  styles: `
    :host {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-variant-numeric: tabular-nums;
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
    }
    :host([data-size='sm']) {
      font-size: var(--fs-mono-sm);
      line-height: var(--lh-mono-sm);
    }
    :host([data-size='md']) {
      font-size: var(--fs-mono-md);
      line-height: var(--lh-mono-md);
    }
    .prefix {
      color: var(--text3);
    }
    b {
      font-weight: var(--fw-bold);
      color: var(--text);
    }
  `,
})
export class IssueKey {
  readonly key = input.required<string>();
  readonly size = input<IssueKeySize>('xs');
  private readonly cut = computed(() => this.key().lastIndexOf('-') + 1);
  protected readonly prefix = computed(() => this.key().slice(0, this.cut()));
  protected readonly number = computed(() => this.key().slice(this.cut()));
}
