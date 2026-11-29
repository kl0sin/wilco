import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import type { Issue } from '@wilco/contracts';
import { DeletedIssues } from '../api/deleted-issues';
import type { PreviewFrame } from '../commands/issue-seed';
import { PreviewGesture, SHEET_FOR_RESERVE } from '../commands/preview-gesture';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { IssueWork } from './issue-work';
import { PreviewHead } from './preview-head';

/** What a person can Tab to inside the frame. */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * The issue preview's frame (issue preview design, "One renderer", "The pane"): the issue drawn by the page's own container, `app-issue-work` with `holder="pane"`, under the preview's head. The docked pane: fixed into the sheet's right edge, flush with its top (or the window's), right and bottom (or the window's), the sheet's radius on the outer corners that meet the sheet's, a hairline on its left, no shadow, on `--canvas`; 420 px, 400 on a sheet under 700; its body scrolls inside a `sheet` and `frame` container, so the parts take the page's narrow look by the pane's width. A region named "Preview of DSP-221", not modal: focus stays where the gesture left it.
 *
 * `key` is null when closed: a view's `@defer` never un-renders, so the frame stays and runs its own closing motion, and its `issue-work` stays mounted, hidden and inert, until every write on the issue has its answer (design call 29); only then `closed` says whether anything changed. Escape is taken in the capture phase and only when no field of the issue is open (design call 28). `changed` hands on every issue the server confirmed, for the view's row. A delete closes the frame, then shows "DSP-221 deleted." with Undo, which opens the frame again on the restored issue. The board's modal (`frame: 'modal'`) is drawn in a later delivery.
 */
@Component({
  selector: 'app-issue-preview',
  imports: [IssueWork, PreviewHead],
  host: {
    class: 'wl-issue-preview',
    '(window:resize)': 'dockSoon()',
    '(window:scroll)': 'dockSoon()',
    '(document:keydown)': 'tabIn($event)',
  },
  template: `
    <section
      #pane
      class="pane"
      role="region"
      tabindex="-1"
      data-key-holder
      [attr.aria-label]="label()"
      [class.out]="!key()"
      [class.still]="still()"
      [class.narrow]="narrow()"
      [attr.inert]="key() ? null : ''"
      [style.--pane-top.px]="dock().top"
      [style.--pane-bottom.px]="dock().bottom"
      [style.--pane-right.px]="dock().right"
      [style.--pane-corner-top]="dock().top > 0 ? 'var(--radius-sheet)' : '0'"
      [style.--pane-corner-bottom]="dock().bottom > 0 ? 'var(--radius-sheet)' : '0'"
    >
      @if (shownKey(); as shown) {
        <app-preview-head
          [key]="shown"
          [walk]="walk()"
          [open]="!work()?.missing()"
          (toPage)="toPage()"
          (dismissed)="close()"
        />
        <div class="body">
          <app-issue-work
            [key]="shown"
            [holder]="'pane'"
            (shown)="said($event)"
            (changed)="change($event)"
            (gone)="removed($event)"
          />
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      --preview-width: calc(var(--side-panel) + var(--space-40));
      --preview-width-narrow: calc(var(--side-panel) + var(--space-20));
      --preview-edge: inset 1px 0 0 var(--hairline);
    }
    .pane {
      position: fixed;
      z-index: var(--z-sticky);
      inset-block: var(--pane-top, 0) var(--pane-bottom, 0);
      inset-inline-end: var(--pane-right, 0);
      inline-size: var(--preview-width);
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      overflow: hidden;
      border-radius: 0 var(--pane-corner-top, 0) var(--pane-corner-bottom, 0) 0;
      background: var(--canvas);
      box-shadow: var(--preview-edge);
      container: sheet frame / inline-size;
      animation: wl-pane-in var(--dur-base) var(--curve-out);
    }
    .pane:focus {
      outline: none;
    }
    .pane.narrow {
      inline-size: var(--preview-width-narrow);
    }
    .pane.still {
      animation: none;
    }
    /* Closing: the reverse of the opening, then out of sight (visibility steps, it never moves anything). */
    .pane.out {
      opacity: 0;
      transform: translateX(var(--shift-md));
      visibility: hidden;
      animation: none;
      transition:
        opacity var(--dur-fast) var(--curve-in),
        transform var(--dur-fast) var(--curve-in),
        visibility var(--dur-fast) step-end;
    }
    @keyframes wl-pane-in {
      from {
        opacity: 0;
        transform: translateX(var(--shift-md));
      }
    }
    /* The page state's title (missing) takes the size app-page gives a page under 640, which the pane always is (420 or 400); a frame is not an app-page. The board's modal sets its own. */
    .body {
      --page-title-size: var(--fs-display-section);
      --page-title-line: var(--lh-display-section);
      flex: 1;
      min-block-size: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: var(--space-20) var(--space-20) var(--space-32);
    }
  `,
})
export class IssuePreview {
  readonly key = input<string | null>(null);
  /** Only the pane is drawn in this delivery. */
  readonly frame = input<PreviewFrame>('pane');
  /** The view walks its issues while the frame is open (the head's J K hint). */
  readonly walk = input(false);
  /** Where focus goes back to: the row that opened the frame, or the one a walk moved to. */
  readonly origin = input<HTMLElement | null>(null);
  readonly changed = output<Issue>();
  /** The frame has closed and every write on its issue has its answer; true when anything changed meanwhile. */
  readonly closed = output<boolean>();

  private readonly gesture = inject(PreviewGesture);
  private readonly injector = inject(Injector);
  private readonly toasts = inject(ToastService);
  private readonly deletedIssues = inject(DeletedIssues);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly pane = viewChild<ElementRef<HTMLElement>>('pane');
  protected readonly work = viewChild(IssueWork);
  /** The key the container shows: the frame's, and the last one while a close waits for its writes. */
  protected readonly shownKey = signal<string | null>(null);
  /** Opened by a reload or a pasted address: no opening motion. */
  protected readonly still = signal(false);
  protected readonly narrow = signal(false);
  protected readonly dock = signal({ top: 0, bottom: 0, right: 0 });
  protected readonly label = signal('');
  /** Something changed during this visit: the view reads again on close. */
  private dirty = false;
  /** The sentence for the next issue shown: the opening's, or a walk's. */
  private say: 'open' | 'walk' | null = null;
  private docking = 0;
  /** Docks again whenever the sheet's box changes (a scroll bar coming or going, the sidebar folding), while the frame is open. */
  private readonly sheetWatch =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.dockSoon());

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => (key ? this.show(key) : this.leave()));
    });
    afterNextRender(() => {
      const pane = this.pane()?.nativeElement;
      pane?.addEventListener('keydown', (event) => this.keys(event), true);
      pane?.addEventListener('click', (event) => this.links(event), true);
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.docking);
      this.sheetWatch?.disconnect();
    });
  }

  private show(key: string): void {
    const opening = this.shownKey() === null || !!this.pane()?.nativeElement.hasAttribute('inert');
    if (opening) {
      this.still.set(!this.gesture.takeGestured());
      // Measured now, from the frame's own place in the sheet, before the render that shows it: its first frame already stands docked.
      this.place();
      const sheet = this.host.closest('main');
      if (sheet) this.sheetWatch?.observe(sheet);
    }
    this.say = opening ? 'open' : 'walk';
    // A walk swaps the issue's parts: focus on one of them goes to the frame itself, never to the body; on the head or a row it stays.
    const pane = this.pane()?.nativeElement;
    if (!opening && pane?.querySelector('.body')?.contains(document.activeElement)) pane.focus();
    this.label.set($localize`Preview of ${key}:key:`);
    this.shownKey.set(key);
  }

  /** The frame leaves at once, focus on its origin (whose blur saves an open title); its container stays until every write has its answer. */
  private async leave(): Promise<void> {
    const key = this.shownKey();
    if (key === null) return;
    this.sheetWatch?.disconnect();
    const pane = this.pane()?.nativeElement;
    const at = document.activeElement;
    if (!at || at === document.body || pane?.contains(at)) this.origin()?.focus();
    await this.work()?.drain();
    if (this.key() !== null) return;
    this.shownKey.set(null);
    const dirty = this.dirty;
    this.dirty = false;
    this.closed.emit(dirty);
  }

  protected said(issue: Issue): void {
    if (this.say === null || issue.key !== this.shownKey()) return;
    const text =
      this.say === 'open'
        ? $localize`Preview of ${issue.key}:key:, ${issue.title}:title:. Tab moves into it, Escape closes it.`
        : $localize`Preview of ${issue.key}:key:, ${issue.title}:title:.`;
    this.say = null;
    announcePolitely(this.injector, text);
  }

  protected change(issue: Issue): void {
    this.dirty = true;
    this.changed.emit(issue);
  }

  protected close(): void {
    void this.gesture.close();
  }

  /** Open DSP-221 and Enter: the page, once the issue's writes have their answers, so the page reads what was saved. */
  protected async toPage(): Promise<void> {
    const key = this.shownKey();
    if (!key) return;
    await this.work()?.drain();
    await this.gesture.toPage(key);
  }

  /** Deleted from the frame (design call 20): the frame closes, the view reads again on close, then the toast with Undo, which restores the issue and opens the frame on it again. */
  protected async removed(key: string): Promise<void> {
    this.dirty = true;
    await this.gesture.close();
    const shownOn = this.router.url;
    this.toasts.show($localize`${key}:key: deleted.`, 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.deletedIssues.undoDelete(key, shownOn, async () => {
          this.dirty = true;
          await this.gesture.open(key);
        }),
    });
  }

  /** A plain click on a link to an issue inside the frame (design call 30): another issue is followed in the frame, one more step; the frame's own issue (a comment's link) and a link marked `data-to-page` go to the page in place of the frame's step. A modified or middle click is the browser's. */
  private links(event: MouseEvent): void {
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
    const shown = this.shownKey();
    if (
      !link ||
      !shown ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const url = new URL(link.href, document.baseURI);
    const key = /^\/issues\/([^/]+)$/.exec(url.pathname)?.[1];
    if (url.origin !== location.origin || !key) return;
    event.preventDefault();
    event.stopPropagation();
    const target = decodeURIComponent(key);
    if (target === shown || link.hasAttribute('data-to-page'))
      void this.gesture.toPage(target, url.hash.slice(1) || undefined);
    else void this.gesture.follow(target);
  }

  /** Escape (design call 28) when no field of the issue is open, Enter on the frame itself, and Tab out at either end back to the row (design call 42). */
  private keys(event: KeyboardEvent): void {
    const pane = this.pane()?.nativeElement;
    if (!this.key() || !pane) return;
    if (event.key === 'Escape' && !this.work()?.fieldOpen()) {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter' && event.target === pane) {
      event.preventDefault();
      void this.toPage();
    } else if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const origin = this.origin();
      const all = this.tabbables();
      const edge = event.shiftKey ? all[0] : all.at(-1);
      if (
        origin?.isConnected &&
        (event.target === edge || (event.shiftKey && event.target === pane))
      ) {
        event.preventDefault();
        origin.focus();
      }
    }
  }

  /** Tab on the row that opened the frame goes into it, to its first control (design call 42). */
  protected tabIn(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.shiftKey || !this.key() || event.target !== this.origin())
      return;
    const first = this.tabbables()[0];
    if (!first) return;
    event.preventDefault();
    first.focus();
  }

  private tabbables(): HTMLElement[] {
    return [...(this.pane()?.nativeElement.querySelectorAll<HTMLElement>(TABBABLE) ?? [])].filter(
      (each) => !each.closest('[inert], [hidden]') && each.tabIndex >= 0,
    );
  }

  protected dockSoon(): void {
    if (!this.key() || this.docking) return;
    this.docking = requestAnimationFrame(() => {
      this.docking = 0;
      this.place();
    });
  }

  /** Into the sheet's right edge, measured: flush with its top and bottom, or the window's where the sheet runs past them. */
  private place(): void {
    const sheet = this.host.closest('main')?.getBoundingClientRect();
    if (!sheet) return;
    const top = Math.max(0, sheet.top);
    const bottom = Math.max(0, window.innerHeight - sheet.bottom);
    const right = Math.max(0, document.documentElement.clientWidth - sheet.right);
    this.dock.set({ top, bottom, right });
    this.narrow.set(sheet.width < SHEET_FOR_RESERVE);
  }
}
