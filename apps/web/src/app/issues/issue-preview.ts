import { Dialog, type DialogRef } from '@angular/cdk/dialog';
import { createGlobalPositionStrategy } from '@angular/cdk/overlay';
import {
  ApplicationRef,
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
  type TemplateRef,
} from '@angular/core';
import { Router } from '@angular/router';
import type { Issue } from '@wilco/contracts';
import { DeletedIssues } from '../api/deleted-issues';
import type { IssueSeed, PreviewFrame } from '../commands/issue-seed';
import {
  PANE_WIDTH,
  PreviewGesture,
  SHEET_FOR_RESERVE,
  fitWidth,
  paneTop,
  storeWidth,
  storedWidth,
} from '../commands/preview-gesture';
import { modalBox, previewDialog } from '../commands/preview-ref';
import { ClickChoice } from '../session/click-choice';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ANNOUNCER_ID, announcePolitely } from '../ui/atoms/announce';
import { PAGE_HELP } from '../ui/atoms/page-help';
import { focusHeading } from '../ui/atoms/retry';
import { openDialog } from '../ui/molecules/confirm-dialog';
import { WidthGrip } from '../ui/atoms/width-grip';
import { Toasts } from '../toasts/toasts';
import { IssueWork } from './issue-work';
import { PreviewHead } from './preview-head';

let modals = 0;

/** Counts the sentences the app's polite live region shows from now on (the region fills a sentence in after a short empty wait); `allowed` is one when a sentence was already on its way (the region empty), else none. */
function listen(): { said: () => boolean; stop: () => void } {
  const region = document.getElementById(ANNOUNCER_ID);
  if (!region || typeof MutationObserver === 'undefined')
    return { said: () => false, stop: () => undefined };
  const allowed = region.textContent === '' ? 1 : 0;
  let heard = 0;
  const watch = new MutationObserver(() => {
    if (region.textContent) heard++;
  });
  watch.observe(region, { childList: true, characterData: true, subtree: true });
  return {
    said: () => {
      if (watch.takeRecords().length && region.textContent) heard++;
      return heard > allowed;
    },
    stop: () => watch.disconnect(),
  };
}

/** What a person can Tab to inside the frame. */
const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/** A text field holding typed text, a combobox with its list open (the epic's adder, a status update), or a control whose card is open (`data-takes-escape`: where an issue's code is): its Escape clears or closes it first, a step of the ladder `IssueEditor` does not know (design, "Keyboard"). */
function fieldTakesEscape(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.matches('[role="combobox"][aria-expanded="true"], [data-takes-escape]')) return true;
  return (
    target.matches('textarea, input:not([type]), input[type="text"], input[type="search"]') &&
    (target as HTMLInputElement).value !== ''
  );
}

/** ↑ ↓, Page Up/Down, Space and Home/End on the frame element itself (design, "Keyboard"): the frame element holding focus does not scroll, so its body is scrolled by the browser's own steps, 40 px a line and a page less 40 (at least 87.5 % of it). Instant, where Chrome eases its own. */
function scrollBody(event: KeyboardEvent, body: HTMLElement | null | undefined): boolean {
  if (!body || event.altKey || event.ctrlKey || event.metaKey) return false;
  const page = Math.max(body.clientHeight * 0.875, body.clientHeight - 40);
  const steps: Record<string, number> = {
    ArrowDown: 40,
    ArrowUp: -40,
    PageDown: page,
    PageUp: -page,
    ' ': event.shiftKey ? -page : page,
    End: body.scrollHeight,
    Home: -body.scrollHeight,
  };
  const step = steps[event.key];
  if (step === undefined) return false;
  body.scrollTop = Math.min(body.scrollHeight, Math.max(0, body.scrollTop + step));
  return true;
}

/** A pick in a picker's list, which the CDK draws outside the frame (an option or a menu item pressed, or Enter or Space in the list or its search field): its trigger in the frame gets focus back from it. Move pressed in the frame's move panel (a status picked from its menu) is one too: the move's answer gives focus back to the status's trigger. Escape and Tab are not picks, and nothing in a modal dialog is (a confirm, ⌘K): no picker is one. */
function picks(event: Event): boolean {
  const target = event.target as Element | null;
  if (!target?.closest) return false;
  // A key on Move presses it: the click that follows is the pick.
  if (target.closest('[data-key-holder] [data-move]')) return !(event instanceof KeyboardEvent);
  if (
    !target.closest('.cdk-overlay-pane') ||
    target.closest('[data-key-holder]') ||
    target.closest('[aria-modal="true"]')
  )
    return false;
  const item = target.closest('[role="option"], [role^="menuitem"]');
  if (event instanceof KeyboardEvent)
    return event.key === 'Enter' || (event.key === ' ' && item !== null);
  return item !== null;
}

/**
 * The issue preview's frame (issue preview design, "One renderer", "The pane"): the issue drawn by the page's own container, `app-issue-work` with `holder="pane"`, under the preview's head. The docked pane: fixed into the sheet's right edge, flush with its top (or the window's) or under the view's header and its filter line where the view names them (`under`), right and bottom (or the window's), the sheet's radius on the outer corners that meet the sheet's, a hairline on its left, no shadow, on `--canvas`; 420 px, 400 on a sheet under 700; its body scrolls inside a `sheet` and `frame` container, so the parts take the page's narrow look by the pane's width. A region named "Preview of DSP-221", not modal: focus stays where the gesture left it.
 *
 * `key` is null when closed: a view's `@defer` never un-renders, so the frame stays and runs its own closing motion, and its `issue-work` stays mounted, hidden and inert, until every write on the issue has its answer (design call 29); only then `closed` says whether anything changed. Escape is taken in the capture phase and only when no field of the issue is open (design call 28). `changed` hands on every issue the server confirmed, for the view's row. A delete closes the frame, then shows "DSP-221 deleted." with Undo, which opens the frame again on the restored issue. The board's modal (`frame: 'modal'`) is drawn in a later delivery.
 */
@Component({
  selector: 'app-issue-preview',
  imports: [IssueWork, PreviewHead, Toasts, WidthGrip],
  // The screen's help is the view's (help prototype, recommendation 8): the issue's header in the preview draws no help button of its own.
  providers: [{ provide: PAGE_HELP, useValue: null }],
  host: {
    class: 'wl-issue-preview',
    '(window:resize)': 'dockSoon()',
    '(window:scroll)': 'scrolled()',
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
      [class.out]="!key() || frame() === 'modal'"
      [class.still]="still()"
      [style.inline-size.px]="fitted() ?? width()"
      [attr.inert]="key() ? null : ''"
      [attr.data-fixed-pane]="key() && frame() !== 'modal' ? '' : null"
      [style.--pane-top.px]="dock().top"
      [style.--pane-bottom.px]="dock().bottom"
      [style.--pane-right.px]="dock().right"
      [style.--pane-corner-top]="dock().round ? 'var(--radius-sheet)' : '0'"
      [style.--pane-corner-bottom]="dock().bottom > 0 ? 'var(--radius-sheet)' : '0'"
    >
      @if (frame() === 'pane' && shownKey(); as shown) {
        <app-preview-head
          #head
          [key]="shown"
          [walk]="walk()"
          [idea]="idea()"
          [open]="!work()?.missing()"
          [click]="choice.value()"
          [canDelete]="!!work()?.frameDelete()"
          [deleteHeld]="!!work()?.frameDelete()?.held"
          (toPage)="toPage()"
          (chosen)="choice.change($event)"
          (remove)="removeFromHead(head)"
          (dismissed)="close()"
        />
        <div class="body">
          <app-issue-work
            [key]="shown"
            [holder]="'pane'"
            [seed]="seed()"
            (shown)="said($event)"
            (changed)="change($event)"
            (commented)="commented.emit($event)"
            (followed)="followed.emit($event)"
            (released)="released.emit($event)"
            (gone)="removed($event)"
          />
        </div>
      }
      @if (!narrow() && frame() === 'pane' && fitted() === null) {
        <!-- The pane's width (design, "The pane"): last in the frame's order, as the prototype's; its handle shows on hover and keyboard focus. -->
        <app-width-grip
          class="grip"
          aria-label="Width of the preview"
          i18n-aria-label
          [value]="width()"
          [min]="limits.min"
          [max]="most()"
          [step]="limits.step"
          (wanted)="resize($event)"
          (settled)="keepWidth()"
        />
      }
    </section>
    <!-- The board's modal (design, "The modal on the board"): the same head and the same container in a CDK dialog over the veil; the dialog element itself takes focus and holds the keys. -->
    <ng-template #modal>
      <section
        class="modal"
        tabindex="-1"
        data-key-holder
        [class.out]="leaving()"
        [class.still]="still()"
        [attr.inert]="leaving() ? '' : null"
      >
        <span class="tw:sr-only" [id]="modalIds.label">{{ label() }}</span>
        <span class="tw:sr-only" [id]="modalIds.hint" i18n>J and K walk, Escape closes it.</span>
        @if (shownKey(); as shown) {
          <app-preview-head
            #head
            [key]="shown"
            [walk]="walk()"
            [lanes]="true"
            [open]="!work()?.missing()"
            [click]="choice.value()"
            [canDelete]="!!work()?.frameDelete()"
            [deleteHeld]="!!work()?.frameDelete()?.held"
            (toPage)="toPage()"
            (chosen)="choice.change($event)"
            (remove)="removeFromHead(head)"
            (dismissed)="close()"
          />
          <div class="modal-body">
            <app-issue-work
              [key]="shown"
              [holder]="'modal'"
              [seed]="seed()"
              (shown)="said($event)"
              (changed)="change($event)"
              (commented)="commented.emit($event)"
              (followed)="followed.emit($event)"
              (released)="released.emit($event)"
              (gone)="removed($event)"
            />
          </div>
        }
      </section>
      <!-- The app's toast, drawn again inside the dialog while it is open (review 5): the one in the app lies under the veil and is hidden from screen readers, so a change's Undo would be out of reach; here it stands above the veil, in the dialog's own tree and its Tab order. Beside the surface, whose container would hold a fixed box. -->
      @if (!leaving()) {
        <app-toasts />
      }
    </ng-template>
  `,
  styles: `
    :host {
      --preview-edge: inset 1px 0 0 var(--hairline);
      --grip-head: calc(var(--control-xxl) + var(--space-8));
    }
    .pane {
      position: fixed;
      z-index: var(--z-sticky);
      inset-block: var(--pane-top, 0) var(--pane-bottom, 0);
      inset-inline-end: var(--pane-right, 0);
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
    /* A pick-up's close on the backlog (design call 43): at once, no fade. */
    .pane.out.still {
      transition: none;
    }
    /* The grip (the prototype's .grip, ui/atoms/width-grip.ts): 10 wide on the left edge under the head, its handle shown on hover, keyboard focus and while dragged. */
    .grip {
      position: absolute;
      inset-block: var(--grip-head) var(--space-14);
      inset-inline-start: 0;
      inline-size: var(--space-10);
    }
    .pane:hover {
      --grip-shown: 1;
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
    /* The modal's surface: the sheet's canvas and radius, the dialog card's lift; its body scrolls inside a sheet container, padded 24/28/40. It rises in and sinks out on opacity and a transform only. */
    .modal {
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      block-size: 100%;
      overflow: hidden;
      border-radius: var(--radius-sheet);
      background: var(--canvas);
      box-shadow: var(--card-shadow), var(--toast-shadow);
      container: sheet frame / inline-size;
      animation: wl-modal-in var(--dur-base) var(--curve-out);
    }
    .modal:focus {
      outline: none;
    }
    .modal.still {
      animation: none;
    }
    .modal.out {
      opacity: 0;
      transform: translateY(var(--shift-md));
      animation: none;
      transition:
        opacity var(--dur-fast) var(--curve-in),
        transform var(--dur-fast) var(--curve-in);
    }
    @keyframes wl-modal-in {
      from {
        opacity: 0;
        transform: translateY(var(--shift-md));
      }
    }
    .modal-body {
      flex: 1;
      min-block-size: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: var(--space-24) var(--space-28) var(--space-40);
    }
    /* Windows contrast themes drop box-shadow: the modal keeps an edge as an outline, as the dialog card does. */
    @media (forced-colors: active) {
      .modal {
        --forced-edge: 1px;
        outline: var(--forced-edge) solid;
        outline-offset: calc(-1 * var(--forced-edge));
      }
    }
  `,
})
export class IssuePreview {
  readonly key = input<string | null>(null);
  /** Only the pane is drawn in this delivery. */
  readonly frame = input<PreviewFrame>('pane');
  /** What the opener's row knows of the issue: its header is drawn at once, held, while the issue is read (design call 34). None for a reload, a pasted address or a followed link. */
  readonly seed = input<IssueSeed | null>(null);
  /** The view walks its issues while the frame is open (the head's J K hint). */
  readonly walk = input(false);
  /** Where focus goes back to: the row that opened the frame, or the one a walk moved to. */
  readonly origin = input<HTMLElement | null>(null);
  /** The issue page the frame lies over (a reading place): a link to it goes to that page (design call 40). */
  readonly hostKey = input<string | null>(null);
  readonly changed = output<Issue>();
  /** The frame drew an issue: once it is loaded, and again with each change made in it (For you tells a status the person sent from what the pane showed). */
  readonly shown = output<Issue>();
  /** A comment was sent in the frame, by its issue's key (For you's row says it); it changes nothing the view reads again. */
  readonly commented = output<string>();
  /** The person followed or stopped following the frame's issue (For you's row says it). */
  readonly followed = output<{ key: string; following: boolean }>();
  /** The person said there was nothing to answer on the frame's issue, or took it back (For you's row says it). */
  readonly released = output<{ key: string; released: boolean }>();

  /** Nothing to answer on the frame's issue, asked by its view (For you's X or row button with focus on the page): the frame's own release, so its comment's button, toast and Undo are the frame's. False when nothing waits in it (or it is not drawn yet). */
  release(): boolean {
    return this.work()?.releaseHere() ?? false;
  }
  /** The frame has closed and every write on its issue has its answer; true when anything changed meanwhile. */
  readonly closed = output<boolean>();
  /** The person moved the grip: the pane's width now, for the view's reserve. */
  readonly resized = output<number>();
  /** The elements, in the view's sheet, the frame stands under: the board's modal 12 px under their bottom (the lane heads); the pane's top at their bottom (the header and its filter line, the Showing line), so it covers none of the view's own controls. */
  readonly under = input<string | null>(null);
  /** The board drew the modal's waiting surface: the modal replaces it without motion. */
  readonly waited = input(false);
  /** An idea on the Ideas list (issue preview design, "On the Ideas list"): the head says "Open the idea" and the region "Preview of the idea". */
  readonly idea = input(false);
  /** The width the view fits the pane to (Ideas: over the state zone), in place of the person's own; no grip then. */
  readonly fitted = input<number | null>(null);
  /** The row the origin stands in, when it holds more controls than its link (an Ideas row): Tab from any of its roving controls goes into the pane (design call 42). */
  readonly originRow = input<HTMLElement | null>(null);

  private readonly gesture = inject(PreviewGesture);
  private readonly injector = inject(Injector);
  private readonly app = inject(ApplicationRef);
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
  protected readonly choice = inject(ClickChoice);
  private readonly session = inject(SessionStore);
  protected readonly limits = PANE_WIDTH;
  /** The width the person asked for (kept in this browser), and the width it takes on this sheet. */
  private wanted: number = PANE_WIDTH.start;
  protected readonly width = signal<number>(PANE_WIDTH.start);
  /** The widest this sheet allows (760, or the sheet less 300). */
  protected readonly most = signal<number>(PANE_WIDTH.max);
  private sheetWidth = 0;
  protected readonly dock = signal({ top: 0, bottom: 0, right: 0, round: false });
  protected readonly label = signal('');
  /** Something changed during this visit: the view reads again on close. */
  private dirty = false;
  /** The sentence for the next issue shown: the opening's, or a walk's; and the sentences the app's live region shows from then on, so a sentence said since (an edge's) is never replaced by it (review 5, point 5). */
  private say: 'open' | 'walk' | null = null;
  private sayAfter: ReturnType<typeof listen> | null = null;
  /** Gone with its view: a landing awaited past it does nothing. */
  private destroyed = false;
  /** Opened without a gesture, its focus not yet placed (`land`). */
  private landing = false;
  private docking = 0;
  /** Docks again whenever the sheet's box changes (a scroll bar coming or going, the sidebar folding), while the frame is open. */
  private readonly sheetWatch =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.dockSoon());
  private readonly dialog = inject(Dialog);
  private readonly modalTemplate = viewChild.required<TemplateRef<unknown>>('modal');
  /** The board's modal while it is open, and its place in the window. */
  private modalRef: DialogRef<unknown, unknown> | null = null;
  private modalPlace: ReturnType<typeof createGlobalPositionStrategy> | null = null;
  /** The modal's closing: it sinks out, the veil goes, its container waits for its writes. */
  protected readonly leaving = signal(false);
  protected readonly modalIds = {
    label: `wl-modal-${++modals}-label`,
    hint: `wl-modal-${modals}-hint`,
  };
  /** The app's parts the dialog hides from screen readers (CDK hides them once its focus trap is up): those not hidden before it opened, then those it hid, shown again as the modal starts to close and hidden again if it reopens. */
  private hiddenForModal: Element[] = [];
  /** Counts closes and reopens: a close's wait that a reopen overtook drops nothing. */
  private leaves = 0;
  private readonly closeModalOnDestroy = inject(DestroyRef).onDestroy(() => this.modalRef?.close());
  /** A pick is on its way (`picks`): until the next focus in the frame, or the next press. */
  private picking = false;

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => (key ? this.show(key) : this.leave()));
    });
    effect(() => {
      if (this.work()?.missing()) untracked(() => this.land());
    });
    // A line the pane stands under came or went (the backlog's Showing line): docked again once it is drawn.
    effect(() => {
      this.under();
      untracked(() => this.dockSoon());
    });
    afterNextRender(() => {
      const pane = this.pane()?.nativeElement;
      pane?.addEventListener('keydown', (event) => this.keys(event), true);
      pane?.addEventListener('click', (event) => this.links(event), true);
      pane?.addEventListener('focusin', (event) => this.picked(event, pane), true);
    });
    // Seen before the picker's own handlers, which hand focus back to its trigger at once.
    // Every press decides again, so a pick is never taken for a later one: a pointer or a key on something else ends it.
    const pick = (event: Event) => (this.picking = !!this.key() && picks(event));
    const presses = ['pointerdown', 'click', 'keydown'];
    for (const press of presses) document.addEventListener(press, pick, true);
    inject(DestroyRef).onDestroy(() => {
      for (const press of presses) document.removeEventListener(press, pick, true);
      this.destroyed = true;
      this.sayAfter?.stop();
      cancelAnimationFrame(this.docking);
      this.sheetWatch?.disconnect();
    });
  }

  private show(key: string): void {
    const opening = this.shownKey() === null || !!this.pane()?.nativeElement.hasAttribute('inert');
    if (opening) {
      this.still.set(!this.gesture.takeGestured() || this.waited());
      this.wanted = storedWidth(this.session.person()?.id);
      // Measured now, from the frame's own place in the sheet, before the render that shows it: its first frame already stands docked.
      this.place();
      const sheet = this.host.closest('main');
      if (sheet) this.sheetWatch?.observe(sheet);
    }
    this.say = opening ? 'open' : 'walk';
    this.sayAfter?.stop();
    this.sayAfter = listen();
    if (opening) this.landing = this.still();
    // A walk swaps the issue's parts: focus on one of them goes to the frame itself, never to the body; on the head or a row it stays.
    const pane = this.pane()?.nativeElement;
    if (!opening && pane?.querySelector('.body')?.contains(document.activeElement)) pane.focus();
    if (this.frame() === 'modal') this.openModal(opening);
    this.label.set(
      this.idea() ? $localize`Preview of the idea` : $localize`Preview of ${key}:key:`,
    );
    this.shownKey.set(key);
  }

  /** The frame leaves at once, focus on its origin (whose blur saves an open title); its container stays until every write has its answer. */
  private async leave(): Promise<void> {
    if (this.frame() === 'modal') return this.leaveModal();
    const key = this.shownKey();
    if (key === null) return;
    this.still.set(this.gesture.takeAbrupt());
    this.sheetWatch?.disconnect();
    const pane = this.pane()?.nativeElement;
    const at = document.activeElement;
    if (!at || at === document.body || pane?.contains(at)) {
      const origin = this.origin();
      // No row to go back to (a pasted address, an issue the list does not draw): the view's h1, never the body.
      if (origin?.isConnected) origin.focus();
      else focusHeading(this.host.closest<HTMLElement>('app-page') ?? this.host);
    }
    await this.work()?.drain();
    if (this.key() !== null) return;
    this.shownKey.set(null);
    const dirty = this.dirty;
    this.dirty = false;
    this.closed.emit(dirty);
  }

  /** Opened by a reload or a pasted address (design, "The address"): once the issue or its missing state is drawn and focus is nowhere, focus goes to the issue's row or link when the view draws it, else to the pane's heading. */
  private async land(): Promise<void> {
    if (!this.landing) return;
    this.landing = false;
    // The view's own reads first (its links, its groups, Briefing's chunk), so a row it draws is found.
    await this.app.whenStable();
    if (this.destroyed) return;
    afterNextRender(
      () => {
        const at = document.activeElement;
        const work = this.work();
        if ((at && at !== document.body) || !work || !this.key()) return;
        const opener = this.opener();
        if (opener) opener.focus();
        else focusHeading(this.pane()!.nativeElement, work.heading);
      },
      { injector: this.injector },
    );
  }

  /** Where focus lands after a reload: the view's origin, else the issue's opener as the view draws it now (`a[data-peek]`, a title first), which a view reading its list, its groups or its links after a reload may not have named yet (review 5, point 3). */
  private opener(): HTMLElement | null {
    const origin = this.origin();
    if (origin?.isConnected) return origin;
    const key = this.shownKey();
    if (!key) return null;
    const links = [
      ...(this.host.closest('main') ?? document).querySelectorAll<HTMLElement>(
        `a[data-peek="${CSS.escape(key)}"]`,
      ),
    ].filter((each) => !each.closest('[data-key-holder], [hidden], [inert]'));
    return links.find((each) => each.matches('.title')) ?? links[0] ?? null;
  }

  protected said(issue: Issue): void {
    this.shown.emit(issue);
    if (issue.key === this.shownKey()) this.land();
    if (this.say === null || issue.key !== this.shownKey()) return;
    const since = this.sayAfter?.said() ?? false;
    this.sayAfter?.stop();
    this.sayAfter = null;
    if (since) {
      this.say = null;
      return;
    }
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
    if (key) await this.page(key);
  }

  /** Every way from the frame to a page (Open, Enter, the frame's own issue key, a marked link) waits for the issue's writes. */
  private async page(...to: [key: string, fragment?: string]): Promise<void> {
    await this.work()?.drain();
    await this.gesture.toPage(...to);
  }

  /** Delete issue… from the head's menu (polish 2, point 2): the container's own delete, its confirm handing focus back to the head's "⋯". */
  protected removeFromHead(head: PreviewHead): void {
    void this.work()?.removeIssue('menu', () => head.moreElement());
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
    if (target === shown || target === this.hostKey() || link.hasAttribute('data-to-page'))
      void this.page(target, url.hash.slice(1) || undefined);
    else void this.gesture.follow(target);
  }

  /** Escape (design call 28) when no field of the issue is open, Enter on the frame itself, and Tab out at either end back to the row (design call 42). */
  private keys(event: KeyboardEvent): void {
    const pane = this.pane()?.nativeElement;
    if (!this.key() || !pane) return;
    if (event.key === 'Escape' && !this.work()?.fieldOpen() && !fieldTakesEscape(event.target)) {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter' && event.target === pane) {
      event.preventDefault();
      void this.toPage();
    } else if (
      event.target === pane &&
      scrollBody(event, pane.querySelector<HTMLElement>('.body'))
    ) {
      event.preventDefault();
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

  /** A picker of the frame handing focus back to its trigger after a pick (an assignee, a priority, a size, a move): the frame itself takes it, where J and K walk, so a walk through the list goes on at once (flow fixes 2026-12-18). The trigger keeps its letters (`page-keys.ts`); Escape and Tab leave focus on it. */
  private picked(event: FocusEvent, frame: HTMLElement | null): void {
    const target = event.target as Element | null;
    if (!this.picking) return;
    // The first focus in the frame after a pick ends it, wherever it lands.
    this.picking = false;
    if (!frame || !target?.matches('[aria-haspopup]')) return;
    // Once the picker's own handlers have run, and only while its trigger still holds focus.
    queueMicrotask(() => {
      if (document.activeElement === target) frame.focus({ preventScroll: true });
    });
  }

  /** Tab on the row that opened the frame goes into it, to its first control (design call 42). */
  protected tabIn(event: KeyboardEvent): void {
    // The origin itself, or one of its row's own controls out of the Tab order (an Ideas row's roving owner, fields, health, Update), never a field the row opened (its composer).
    const target = event.target;
    const door =
      target === this.origin() ||
      (target instanceof HTMLElement &&
        target.tabIndex < 0 &&
        !!this.originRow()?.contains(target));
    if (event.key !== 'Tab' || event.shiftKey || !this.key() || !door) return;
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

  /** A scroll moves what the pane stands under: placed at once, in the scroll's own frame, so its top never trails the header. */
  protected scrolled(): void {
    if (this.key()) this.place();
  }

  /** Into the sheet's right edge, measured: flush with its bottom, or the window's where the sheet runs past it; its top at the sheet's (rounded as the sheet's corner) or the window's, or under what the view names (`under`), square there. */
  private place(): void {
    this.placeModal();
    const main = this.host.closest('main');
    const sheet = main?.getBoundingClientRect();
    if (!sheet) return;
    const edge = Math.round(Math.max(0, sheet.top));
    const top = paneTop(main, this.frame() === 'pane' ? this.under() : null);
    // What the pane stands under changes its height with a filter chosen while it is open.
    if (this.key()) for (const each of this.underElements()) this.sheetWatch?.observe(each);
    const bottom = Math.max(0, window.innerHeight - sheet.bottom);
    const right = Math.max(0, document.documentElement.clientWidth - sheet.right);
    this.dock.set({ top, bottom, right, round: top > 0 && top === edge });
    this.narrow.set(sheet.width < SHEET_FOR_RESERVE);
    this.sheetWidth = sheet.width;
    this.most.set(fitWidth(PANE_WIDTH.max, sheet.width));
    this.width.set(fitWidth(this.wanted, sheet.width));
  }

  /** The view's elements the pane stands under (none on the board, whose modal measures its own). */
  private underElements(): HTMLElement[] {
    const under = this.frame() === 'pane' ? this.under() : null;
    return under
      ? [...(this.host.closest('main')?.querySelectorAll<HTMLElement>(under) ?? [])].filter(
          (each) => !each.closest('[data-key-holder]'),
        )
      : [];
  }

  /** The grip let go or stepped: the width is kept for the person. */
  protected keepWidth(): void {
    storeWidth(this.session.person()?.id, this.width());
  }

  protected resize(wanted: number): void {
    const width = fitWidth(wanted, this.sheetWidth);
    this.wanted = width;
    if (width === this.width()) return;
    this.width.set(width);
    this.resized.emit(width);
  }

  /** The board's modal (design, "The modal on the board", call 21): opened as the app's CDK dialog with the preview's template, the box placed by the rule, focus on the dialog element, the veil's click and the frame's keys taken here; a walk only swaps the issue, focus on one of its parts going to the dialog element and the body back to its top. */
  private openModal(opening: boolean): void {
    if (!opening && this.modalRef) {
      const box = this.modalElement();
      const body = box?.querySelector('.modal-body');
      if (body?.contains(document.activeElement)) box?.focus();
      if (body) body.scrollTop = 0;
      return;
    }
    // Reopened while the last one was still closing: the same dialog and container come back, so its writes still reach their card (invariant 3).
    if (this.modalRef && this.leaving()) return this.reviveModal();
    this.leaving.set(false);
    // The modal takes focus: its name and description say it, not the pane's sentence.
    this.say = null;
    const box = this.box();
    const place = createGlobalPositionStrategy(this.injector)
      .left(`${box.left}px`)
      .top(`${box.top}px`);
    const shown = [...document.body.children].filter((each) => !each.hasAttribute('aria-hidden'));
    const ref = openDialog(this.dialog, this.modalTemplate(), {
      role: 'dialog',
      ariaModal: true,
      ariaLabelledBy: this.modalIds.label,
      ariaDescribedBy: this.modalIds.hint,
      autoFocus: '.modal',
      restoreFocus: false,
      hasBackdrop: true,
      // Still: the veil stands at once, never a frame without it.
      backdropClass: [
        'wl-veil',
        'wl-issue-veil',
        ...(this.still() ? ['still', 'cdk-overlay-backdrop-showing'] : []),
      ],
      disableClose: true,
      closeOnNavigation: false,
      panelClass: 'wl-issue-modal',
      positionStrategy: place,
      width: `${box.width}px`,
      height: `${box.height}px`,
      injector: this.injector,
    });
    this.hiddenForModal = shown;
    this.modalRef = ref;
    this.modalPlace = place;
    previewDialog.set(ref);
    ref.closed.subscribe(() => {
      if (previewDialog() === ref) previewDialog.set(null);
    });
    const pane = ref.overlayRef.overlayElement;
    pane.addEventListener('keydown', (event) => this.modalKeys(event), true);
    pane.addEventListener('click', (event) => this.links(event), true);
    pane.addEventListener('focusin', (event) => this.picked(event, this.modalElement()), true);
    // The scrim: a click pressed and released on it with under 5 px of travel closes; a press that travels does nothing (design, "The modal on the board").
    let down: { x: number; y: number } | null = null;
    ref.overlayRef.backdropElement?.addEventListener('pointerdown', (event) => {
      down = { x: event.clientX, y: event.clientY };
    });
    ref.backdropClick.subscribe((event) => {
      const from = down;
      down = null;
      if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 5) this.close();
    });
  }

  /** The modal leaves at once: it sinks out, the veil fades, focus goes back to the origin (or the view's heading), and its container stays, hidden and inert, until every write has its answer; then the dialog goes and `closed` says whether anything changed. */
  private async leaveModal(): Promise<void> {
    const ref = this.modalRef;
    if (this.shownKey() === null || !ref) return;
    const leave = ++this.leaves;
    this.leaving.set(true);
    // The veil fades and takes no press; it stays attached, so a reopen can bring it back.
    const veil = ref.overlayRef.backdropElement;
    veil?.classList.remove('cdk-overlay-backdrop-showing');
    veil?.style.setProperty('pointer-events', 'none');
    // Out of the way at once, so a press on the board under where the box stood reaches the board.
    ref.overlayRef.overlayElement.inert = true;
    // The board is the app again for screen readers before focus goes back to it.
    this.hiddenForModal = this.hiddenForModal.filter(
      (each) => each.getAttribute('aria-hidden') === 'true',
    );
    for (const each of this.hiddenForModal) each.removeAttribute('aria-hidden');
    const origin = this.origin();
    if (origin?.isConnected) origin.focus();
    else
      focusHeading(
        this.host.closest<HTMLElement>('app-page') ?? this.host.parentElement ?? this.host,
      );
    const box = this.modalElement();
    await Promise.all([
      this.work()?.drain(),
      new Promise<void>((done) =>
        afterNextRender(
          () =>
            void Promise.all((box?.getAnimations?.() ?? []).map((each) => each.finished)).then(
              () => done(),
              () => done(),
            ),
          { injector: this.injector },
        ),
      ),
    ]);
    if (this.key() !== null || this.modalRef !== ref || leave !== this.leaves) return;
    this.dropModal();
  }

  /** Reopened while it was closing: the veil and the box come back, the app hidden again, the box placed by the rule and focused, its body at its top; the closing's wait finds itself overtaken. */
  private reviveModal(): void {
    const ref = this.modalRef!;
    this.leaves++;
    this.leaving.set(false);
    this.say = null;
    const veil = ref.overlayRef.backdropElement;
    veil?.classList.add('cdk-overlay-backdrop-showing');
    veil?.style.removeProperty('pointer-events');
    ref.overlayRef.overlayElement.inert = false;
    for (const each of this.hiddenForModal) each.setAttribute('aria-hidden', 'true');
    this.placeModal();
    afterNextRender(
      () => {
        const box = this.modalElement();
        const body = box?.querySelector('.modal-body');
        if (body) body.scrollTop = 0;
        box?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The dialog goes, and `closed` with it. */
  private dropModal(): void {
    const ref = this.modalRef;
    if (!ref) return;
    this.modalRef = null;
    this.modalPlace = null;
    ref.close();
    this.shownKey.set(null);
    const dirty = this.dirty;
    this.dirty = false;
    this.closed.emit(dirty);
  }

  private modalElement(): HTMLElement | null {
    return (
      this.modalRef?.overlayRef.overlayElement.querySelector<HTMLElement>('section.modal') ?? null
    );
  }

  /** The box by the rule, against the sheet and the lane heads as they stand now. */
  private box() {
    const sheet = this.host.closest('main')?.getBoundingClientRect() ?? {
      left: 0,
      width: document.documentElement.clientWidth,
    };
    const under = this.under();
    const heads = under
      ? [...(this.host.closest('main') ?? document).querySelectorAll(under)].map(
          (each) => each.getBoundingClientRect().bottom,
        )
      : [];
    return modalBox(sheet, heads.length ? Math.max(...heads) : null, window.innerHeight);
  }

  /** Placed again by the rule when the window or the sheet changes, in the next frame, never animated. */
  private placeModal(): void {
    const ref = this.modalRef;
    if (!ref || !this.modalPlace || this.leaving()) return;
    const box = this.box();
    this.modalPlace.left(`${box.left}px`).top(`${box.top}px`);
    ref.updateSize(`${box.width}px`, `${box.height}px`);
    ref.updatePosition();
  }

  /** The modal's own keys (design calls 28): Escape when no field of the issue is open, and Enter on the dialog element itself. */
  private modalKeys(event: KeyboardEvent): void {
    if (!this.key() || this.leaving()) return;
    if (event.key === 'Escape' && !this.work()?.fieldOpen() && !fieldTakesEscape(event.target)) {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter' && event.target === this.modalElement()) {
      event.preventDefault();
      void this.toPage();
    } else if (
      event.target === this.modalElement() &&
      scrollBody(event, this.modalElement()?.querySelector<HTMLElement>('.modal-body'))
    ) {
      event.preventDefault();
    }
  }
}
