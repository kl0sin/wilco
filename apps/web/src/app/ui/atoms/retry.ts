import {
  ApplicationRef,
  DestroyRef,
  ElementRef,
  PendingTasks,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';

/** Puts focus on the first h1 inside `root` (made focusable from script only), or, for a section inside a page (the settings' sections), on its page's h1, or on `root` itself when there is none: where a screen reader should start after the page changed under it. RouteFocus uses it after a navigation, `Retry` after a Try again. */
export function focusHeading(root: HTMLElement): void {
  const target =
    root.querySelector<HTMLElement>('h1') ??
    root.closest('app-page')?.querySelector<HTMLElement>('h1') ??
    root;
  if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
  target.focus();
}

/**
 * A page's Try again (docs/design/design-system.md 5.2 Page state). `again(load)` runs one load at a time and is `busy` until its answer has rendered, so the page keeps its failed state on screen with a busy Try again (which keeps focus and swallows clicks) instead of the loading state, and the page state sees every try begin and end, however quick the answer. Then: when it failed again, focus is still on Try again and the page state says the failure again; otherwise Try again left with the failed state and focus goes to the page's h1, unless the person put it somewhere else meanwhile. `forget()` drops a try whose answer no longer matters (the page moved to another key, or is gone). A try is a pending task, so `whenStable()` waits for all of it. Create it in the page's injection context.
 */
export class Retry {
  readonly busy = signal(false);
  private readonly tasks = inject(PendingTasks);
  /** The app's injector, not the page's: a render awaited after the page is gone still comes, so the task always ends. */
  private readonly injector = inject(ApplicationRef).injector;
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private run = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.forget());
  }

  again(load: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return Promise.resolve();
    const run = ++this.run;
    this.busy.set(true);
    const done = (async () => {
      try {
        await load();
        if (run === this.run) await this.rendered();
      } finally {
        if (run === this.run) this.busy.set(false);
      }
      if (run !== this.run) return;
      await this.rendered();
      const now = document.activeElement;
      // Focus is still on Try again (it failed again), or the person moved it: either way it stays.
      if (run !== this.run || (now !== null && now !== document.body)) return;
      focusHeading(this.page);
    })();
    this.tasks.run(() => done);
    return done;
  }

  forget(): void {
    this.run++;
    this.busy.set(false);
  }

  private rendered(): Promise<void> {
    return new Promise((resolve) => afterNextRender(resolve, { injector: this.injector }));
  }
}
