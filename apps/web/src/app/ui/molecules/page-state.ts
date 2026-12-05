import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { ButtonDirective } from '../atoms/button';
import { Mark } from '../atoms/mark';
import { Enter } from '../atoms/enter-leave';

export type PageStateKind = 'loading' | 'failed' | 'missing';
export type PageStateLook = 'plain' | 'framed';

/** What a page shows instead of its content (docs/design/design-system.md 5.2): `loading` says `message` in a status and shows the projected placeholder (skeleton rows and the cards around them, hidden from screen readers), which fades in only once the wait has lasted; `failed` says it in an alert with a "Try again" that emits `retry` (while `busy`, the button is busy and the alert stays; when the try ends the alert is rendered anew, so a repeated failure is said again); `missing` shows `heading` and `message` as the page's heading and lead, with the page's way back projected as `[action]` (this part imports nothing from the router). With `heading`, the state renders the page's one h1 (for screen readers only while loading or failed; an h2 at `level` 2); without it, the page keeps its own header. `look="framed"` (the issue page, issue-c-states frames 01 to 08): the loading sentence is for screen readers only, because the placeholder is the page's own shape; failed and missing stand centred in the quiet ring frame under the quiet mark, the missing heading in the section size. */
@Component({
  selector: 'app-page-state',
  imports: [Enter, ButtonDirective, Mark],
  host: { '[class.framed]': 'framed()' },
  template: `
    @if (heading(); as heading) {
      @if (!(framed() && kind() === 'missing')) {
        @if (level() === 1) {
          <h1 class="wl-page-title" [class.tw:sr-only]="kind() !== 'missing'">{{ heading }}</h1>
        } @else {
          <h2 class="wl-page-title" [class.tw:sr-only]="kind() !== 'missing'">{{ heading }}</h2>
        }
      }
    }
    @switch (kind()) {
      @case ('loading') {
        <p role="status" class="wait" [class.tw:sr-only]="framed()">{{ message() }}</p>
        <div class="placeholder" aria-hidden="true"><ng-content /></div>
      }
      @case ('failed') {
        <div class="failed" [class.frame]="framed()" [appEnter]="'wl-enter'">
          @if (framed()) {
            <app-mark tone="quiet" [size]="40" />
          }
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
        <div [class.frame]="framed()" [appEnter]="'wl-enter'">
          @if (framed()) {
            <app-mark tone="quiet" [size]="40" />
            @if (heading(); as heading) {
              @if (level() === 1) {
                <h1 class="wl-page-title">{{ heading }}</h1>
              } @else {
                <h2 class="wl-page-title">{{ heading }}</h2>
              }
            }
          }
          <p class="wl-lead">{{ message() }}</p>
          <div class="action"><ng-content select="[action]" /></div>
        </div>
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
    /* The sentence is there for screen readers at once, and in sight only once the wait has lasted, with the placeholder: its cards too, not only its skeleton blocks, so a quick answer flashes no empty card. */
    .wait,
    .placeholder {
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    .wait {
      color: var(--text2);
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
    /* The framed look: the placeholder is the page's own shape, under the bar as the page would be. */
    :host(.framed) .placeholder {
      margin-block-start: 0;
    }
    .frame {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: var(--space-48) var(--space-24);
      text-align: center;
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
    }
    .frame app-mark {
      margin-block-end: var(--space-16);
    }
    .frame .wl-page-title {
      font-size: var(--fs-display-section);
      line-height: var(--lh-display-section);
    }
    .frame .wl-lead {
      max-inline-size: var(--measure);
      text-wrap: balance;
    }
    .frame.failed {
      gap: var(--space-20);
    }
    .frame.failed p {
      max-inline-size: var(--measure);
      font-size: var(--fs-lead);
      line-height: var(--lh-lead);
      color: var(--text);
      text-wrap: balance;
    }
    .frame .action {
      margin-block-start: var(--space-20);
    }
    @media (width < 640px) {
      .frame {
        padding: var(--space-36) var(--space-16);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .frame {
        padding: var(--space-36) var(--space-16);
      }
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
  readonly look = input<PageStateLook>('plain');
  /** The heading's level: 1 for a page, 2 inside a preview of an issue, where the view's h1 stays the document's one (issue preview design, call 31). */
  readonly level = input<1 | 2>(1);
  protected readonly framed = computed(() => this.look() === 'framed');
  /** Counts the tries that ended; the alert is rendered anew for each. */
  protected readonly attempt = linkedSignal<boolean, number>({
    source: this.busy,
    computation: (busy, previous) => (previous?.value ?? 0) + (busy ? 0 : 1),
  });
}
