import {
  Component,
  Injector,
  booleanAttribute,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { announcePolitely } from './announce';
import { BUSY_DELAY_MS } from './button';

/** One line under a list's filters that says what the list shows, never how many (controls-m6 mockup frame 08; docs/design/design-system.md 5.5 Result summary). A change of the sentence is said politely, once, through the app's one live region, after it has held for `--delay-busy` (typing is said once, not per key); the first sentence arrives with the page and is not said. A new `revision` says the same sentence again. While a change is on its way the line keeps its sentence, and only once the wait has lasted (`--delay-busy`) says "Updating…" with a spinner, which is never announced: the next sentence will be. */
@Component({
  selector: 'app-result-summary',
  template: `
    @if (updating()) {
      <span class="wl-spinner" aria-hidden="true"></span><span i18n>Updating…</span>
    } @else {
      {{ text() }}
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--space-20);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .wl-spinner {
      --spinner-size: 11px;
      color: var(--text3);
    }
  `,
})
export class ResultSummary {
  readonly text = input<string | null>(null);
  /** What a change says when it is not the line itself (an emptied list says "Nothing matches these filters." while the line keeps saying what it was asked for); the line when not given. */
  readonly spoken = input<string | null>(null);
  readonly busy = input(false, { transform: booleanAttribute });
  /** A new value says the sentence again even when its words did not change (a filter change answered with the same sentence, a second empty result): pass the answer that the line describes. */
  readonly revision = input<unknown>(undefined);
  protected readonly updating = signal(false);

  constructor() {
    const injector = inject(Injector);
    let first = true;
    let previous: string | null = null;
    let revision: unknown = undefined;
    // A sentence is said once it has held for --delay-busy, so a search typed key by key is said once, for what was typed last.
    effect((onCleanup) => {
      const text = this.spoken() ?? this.text();
      const next = this.revision();
      const changed = !first && text !== null && (text !== previous || next !== revision);
      first = false;
      previous = text;
      revision = next;
      if (!changed) return;
      const timer = setTimeout(() => announcePolitely(injector, text), BUSY_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    effect((onCleanup) => {
      if (!this.busy()) {
        this.updating.set(false);
        return;
      }
      const timer = setTimeout(() => this.updating.set(true), BUSY_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
