import { Component, computed, input } from '@angular/core';
import { PROJECT_KEY } from '@wilco/contracts';
import { IssueKey } from '../ui/atoms/issue-key';

/** What the first issues of a project with this key will be called (new-project mockup): "Your issues will be called FLT-1, FLT-2, FLT-3 …". One polite region, said whole when the key changes; empty while the key is not one, so it never says the unfinished "Your issues will be called" and takes no room under the field at 390 px. */
@Component({
  selector: 'app-key-preview',
  imports: [IssueKey],
  template: `
    <div class="preview" [attr.aria-live]="'polite'" aria-atomic="true">
      @if (valid()) {
        <span class="wl-label" i18n>Your issues will be called</span>&ngsp;
        <span class="keys">
          @for (number of numbers; track number) {
            <app-issue-key size="md" [key]="key() + '-' + number" />&ngsp;
          }
          <span class="more">…</span>
        </span>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .preview {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
    }
    .keys {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--control-xl);
    }
    .more {
      color: var(--text3);
    }
  `,
})
export class KeyPreview {
  readonly key = input.required<string>();
  protected readonly valid = computed(() => PROJECT_KEY.test(this.key()));
  protected readonly numbers = [1, 2, 3];
}
