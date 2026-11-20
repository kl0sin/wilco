import { Component, input, linkedSignal, output } from '@angular/core';
import { ButtonDirective } from '../atoms/button';

export type PageStateKind = 'loading' | 'failed' | 'missing';

/** What a page shows instead of its content (docs/design/design-system.md 5.2): `loading` says `message` in a status and shows the projected placeholder (skeleton rows, hidden from screen readers), which fades in only once the wait has lasted; `failed` says it in an alert with a "Try again" that emits `retry` (while `busy`, the button is busy and the alert stays; when the try ends the alert is rendered anew, so a repeated failure is said again); `missing` shows `heading` and `message` as the page's heading and lead, with the page's way back projected as `[action]` (this part imports nothing from the router). With `heading`, the state renders the page's one h1 (for screen readers only while loading or failed); without it, the page keeps its own header. */
@Component({
  selector: 'app-page-state',
  imports: [ButtonDirective],
  template: `
    @if (heading(); as heading) {
      <h1 class="wl-page-title" [class.tw:sr-only]="kind() !== 'missing'">{{ heading }}</h1>
    }
    @switch (kind()) {
      @case ('loading') {
        <p role="status" class="wait">{{ message() }}</p>
        <div class="placeholder" aria-hidden="true"><ng-content /></div>
      }
      @case ('failed') {
        <div class="failed" animate.enter="wl-enter">
          <!-- A new element after each try, so a failure that repeats the same sentence is said again. -->
          @for (attempt of [attempt()]; track attempt) {
            <p role="alert">{{ message() }}</p>
          }
          <button
            type="button"
            appButton
            [busy]="busy()"
            busyLabel="Trying again…"
            i18n-busyLabel
            (click)="retry.emit()"
            i18n
          >
            Try again
          </button>
        </div>
      }
      @case ('missing') {
        <p class="wl-lead" animate.enter="wl-enter">{{ message() }}</p>
        <div class="action"><ng-content select="[action]" /></div>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    /* Scoped to the plain sentences: an unlayered p rule would beat the layered .wl-lead of the missing state (3.1). */
    .wait,
    .failed p {
      margin: 0;
    }
    /* The sentence is there for screen readers at once, and in sight only once the wait has lasted, with the skeleton. */
    .wait {
      color: var(--text2);
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    .placeholder {
      margin-block-start: var(--space-16);
    }
    .failed {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-16);
    }
    .action {
      margin-block-start: var(--space-24);
    }
  `,
})
export class PageState {
  readonly kind = input.required<PageStateKind>();
  readonly heading = input<string>();
  readonly message = input.required<string>();
  /** The page is trying again (`Retry.busy`): Try again keeps focus, swallows clicks and says "Trying again…" once the wait has lasted. */
  readonly busy = input(false);
  readonly retry = output<void>();
  /** Counts the tries that ended; the alert is rendered anew for each. */
  protected readonly attempt = linkedSignal<boolean, number>({
    source: this.busy,
    computation: (busy, previous) => (previous?.value ?? 0) + (busy ? 0 : 1),
  });
}
