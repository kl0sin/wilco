import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-issue-key',
  template: `<span class="mono"
    ><span class="prefix">{{ prefix() }}</span
    ><b>{{ number() }}</b></span
  >`,
  styles: `
    .prefix {
      color: var(--text2);
    }
    b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
  `,
})
export class IssueKey {
  readonly key = input.required<string>();
  private readonly cut = computed(() => this.key().lastIndexOf('-') + 1);
  protected readonly prefix = computed(() => this.key().slice(0, this.cut()));
  protected readonly number = computed(() => this.key().slice(this.cut()));
}
