import { Component, computed, input, output } from '@angular/core';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { ON_MAC, shortcutAria, shortcutCaps } from '../ui/atoms/shortcut';
import { ToastClear } from '../ui/atoms/toast-clear';

const RESTORED = $localize`Restored what you were writing.`;

/** The foot of the description editor (prototype.html, plan decision 15), one component for the description card and the comment form so the two cannot drift: the status line (a refusal's line, else the restored line with its clock) and the count in the last tenth before the limit at the start, Cancel and the action (with Ctrl/⌘+Enter's key cap) at the end, or Close alone when read-only. Draws and emits only: what is said aloud and what Ctrl/⌘+Enter does stay with the editor's owner. */
@Component({
  selector: 'app-editor-foot',
  imports: [ButtonDirective, Icon, KeyCap, ToastClear],
  template: `
    <div class="actions" appToastClear>
      @if (status(); as line) {
        <span class="status">{{ line }}</span>
      } @else if (restored()) {
        <span class="restored"><app-icon name="clock" [size]="12" />{{ restoredText }}</span>
      }
      @if (length() >= nearLimit()) {
        <span class="count" [class.over]="length() > limit()">{{ count() }}</span>
      }
      @if (readOnly()) {
        <button type="button" appButton="line" size="md" (click)="cancelled.emit()" i18n>
          Close
        </button>
      } @else {
        <button type="button" appButton="ghost" size="md" (click)="cancelled.emit()" i18n>
          Cancel
        </button>
        <button
          type="button"
          [appButton]="tone()"
          size="md"
          [busy]="busy()"
          [unavailable]="blank() || length() > limit()"
          [busyLabel]="busyLabel()"
          [attr.aria-keyshortcuts]="shortcut() ? keys : null"
          (click)="act.emit()"
        >
          {{ action() }}
          @if (shortcut()) {
            <app-key-cap bare [key]="cap" />
          }
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-8) var(--space-12);
      margin-block-start: var(--space-12);
    }
    button {
      gap: var(--space-8);
    }
    /* Busy: the key cap goes with the label once the wait has lasted, so the spinner stands alone (its text fill alone would leave an empty cap). */
    [aria-busy='true'] app-key-cap {
      animation: wl-fade-out var(--dur-fast) var(--delay-busy) both;
    }
    /* No key to press on a phone or a touch screen: the key cap goes, as the New issue dialog's Esc does under 640. */
    @media (width < 640px), (hover: none) {
      app-key-cap {
        display: none;
      }
    }
    .restored,
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      margin-inline-end: auto;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .count {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
    }
    .count.over {
      color: var(--danger-text);
    }
  `,
})
export class EditorFoot {
  /** The draft's length, for the count. */
  readonly length = input.required<number>();
  readonly limit = input(50_000);
  readonly restored = input(false);
  /** A refusal's line, in `--text2`, in the restored line's place. */
  readonly status = input<string | null>(null);
  /** "Save", "Comment". */
  readonly action = input.required<string>();
  /** "Saving the description…", "Sending the comment…", "Saving the comment…". */
  readonly busyLabel = input.required<string>();
  readonly busy = input(false);
  /** The action unavailable while blank. */
  readonly blank = input(false);
  /** Close only. */
  readonly readOnly = input(false);
  /** The action's look: accent, or ink where something else on the page is the one orange (a request's internal note beside Reply to customer). */
  readonly tone = input<'accent' | 'ink'>('accent');
  /** Ctrl/⌘+Enter acts: off for a reply to a customer, which is sent only by its button (Customer Service design). */
  readonly shortcut = input(true);
  readonly act = output();
  readonly cancelled = output();
  protected readonly restoredText = RESTORED;
  /** The count shows in the last tenth before the limit. */
  protected readonly nearLimit = computed(() => this.limit() * 0.9);
  protected readonly count = computed(
    () => `${this.length().toLocaleString('en')} / ${this.limit().toLocaleString('en')}`,
  );
  protected readonly keys = shortcutAria('Mod Enter');
  protected readonly cap = shortcutCaps('Mod Enter').join(ON_MAC ? '' : ' ');
}
