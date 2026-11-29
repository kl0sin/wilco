import { DestroyRef, Injectable, inject } from '@angular/core';
import { Location } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { ClickChoice } from '../session/click-choice';
import { opensOnKey } from './page-keys';

/** Below this window the preview does not exist: every opener is a link to the page (issue preview design, "Below 900 px"). */
export const NARROW = '(width < 900px)';
/** A second press within this time of the click that opened a frame goes to the page (design, "What each gesture does"). */
export const DOUBLE_MS = 500;
/** Under this sheet the pane takes its narrow width and lies over the rows, which keep their width (design call 32). */
export const SHEET_FOR_RESERVE = 700;

/** The pane's width (design, "The pane"): 420 by default, a person's own from 400 to 760 by its grip, never more than the sheet less 300; on a sheet under 700 it is 400 and has no grip (call 32). */
export const PANE_WIDTH = { start: 420, min: 400, max: 760, room: 300, step: 16 } as const;

/** The pane's width for `wanted` on a sheet this wide. */
export function fitWidth(wanted: number, sheet: number): number {
  if (sheet < SHEET_FOR_RESERVE) return PANE_WIDTH.min;
  const most = Math.max(PANE_WIDTH.min, Math.min(PANE_WIDTH.max, sheet - PANE_WIDTH.room));
  return Math.round(Math.min(most, Math.max(PANE_WIDTH.min, wanted)));
}

const WIDTH_KEY = 'wilco.preview-width:';

/** The width this person last gave the pane in this browser (`wilco.preview-width:<person id>`), else the default; a blocked storage reads the default. */
export function storedWidth(person: string | null | undefined): number {
  try {
    const kept = person ? Number(localStorage.getItem(WIDTH_KEY + person)) : 0;
    return kept >= PANE_WIDTH.min && kept <= PANE_WIDTH.max ? kept : PANE_WIDTH.start;
  } catch {
    return PANE_WIDTH.start;
  }
}

/** Keeps the width this person gave the pane; a blocked storage keeps nothing. */
export function storeWidth(person: string | null | undefined, width: number): void {
  if (!person) return;
  try {
    localStorage.setItem(WIDTH_KEY + person, String(width));
  } catch {
    // Blocked storage: the width lasts until the pane closes.
  }
}

/** The pane's top in the window (design, "The pane"): the sheet's top, or the window's where the sheet runs past it, or the bottom of the view's own elements it stands under (`under`, a selector inside the sheet: the header with its filter line, the Showing line), so it covers none of the view's controls; and the top of the view's card marked `data-pane-onto` when that is lower. */
export function paneTop(sheet: Element | null | undefined, under: string | null): number {
  if (!sheet) return 0;
  const bottoms = under
    ? [...sheet.querySelectorAll(under)]
        // Never a part of a frame, which carries the same names.
        .filter((each) => !each.closest('[data-key-holder]'))
        .map((each) => each.getBoundingClientRect().bottom)
    : [];
  // The view's card where it is the first thing under those (`data-pane-onto`: the issue list's, the Ideas list's): the pane starts on its top, so the two start on one line (review 5, point 6).
  const onto = under
    ? [...sheet.querySelectorAll('[data-pane-onto]')].find(
        (each) => !each.closest('[data-key-holder], [hidden]'),
      )
    : undefined;
  const card = onto ? [onto.getBoundingClientRect().top] : [];
  return Math.round(Math.max(0, sheet.getBoundingClientRect().top, ...bottoms, ...card));
}

/** The window is under 900 px. */
export const narrowWindow = (): boolean => !!globalThis.matchMedia?.(NARROW).matches;

/** J (1) or K (-1) as a walk while a frame is open, outside every field, editor, menu, list box and other dialog; 0 for any other key (design, "Walking"). */
export function walkKey(event: KeyboardEvent, openDialogs: number): 1 | -1 | 0 {
  if (opensOnKey(event, openDialogs, 'j')) return 1;
  if (opensOnKey(event, openDialogs, 'k')) return -1;
  return 0;
}

/**
 * The preview's gestures and its address (issue preview plan, call 4): one small file every view imports, never the frame itself, so nothing of the frame rides in `main` or a view's chunk (design, "Constraints", rule (b)). Provided by the view, so its route is the one `?peek` is written on.
 *
 * The address (design, "The address"): opening pushes one step with `peekDepth: 1`, a walk replaces it keeping the depth, a followed issue pushes one more; closing steps back over exactly those (`historyGo(-depth)`), or replaces the address without `peek` when there is no depth (a reload in a fresh tab, a pasted link, a filter changed since); going to the page replaces the frame's step with the issue's page.
 */
@Injectable()
export class PreviewGesture {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly choice = inject(ClickChoice);
  /** The frame's key while the double click's time runs after the click that opened it. */
  private armed: string | null = null;
  private disarm: (() => void) | null = null;
  /** The next frame to open was asked for by a gesture (it runs its opening motion); a reload or a pasted address opens without one. */
  private gestured = false;
  /** An opening's navigation on its way: a double click's way to the page waits for it, so it replaces the frame's step, never the view's. */
  private opening: Promise<boolean> | null = null;
  /** The next close is a pick-up's on the backlog: the frame leaves at once, with no fade (design call 43). */
  private abrupt = false;
  /** A close on its way. */
  private closing: Promise<void> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.disarm?.());
  }

  /** Whether the frame now opening was opened by a gesture; asked once by the frame. */
  takeGestured(): boolean {
    const was = this.gestured;
    this.gestured = false;
    return was;
  }

  /** Opens the frame on `key`: one step pushed. */
  open(key: string): Promise<boolean> {
    this.gestured = true;
    const opening = this.write(key, false, 1);
    this.opening = opening;
    void opening.finally(() => {
      if (this.opening === opening) this.opening = null;
    });
    return opening;
  }

  /** Another issue in the open frame (J, K, another row): the step replaced, its depth kept. */
  walk(key: string): Promise<boolean> {
    return this.write(key, true, this.depth());
  }

  /** An issue followed inside the frame: one more step, when this visit counts its steps. */
  follow(key: string): Promise<boolean> {
    const depth = this.depth();
    return this.write(key, false, depth > 0 ? depth + 1 : 0);
  }

  /** Closes the frame by the close rule, resolving once the address no longer names it, so a toast shown after it is not cleared by the close's own navigation. A close asked again while one is on its way (a key the pane and its view both answer) is that same close, never a second step back. */
  close(): Promise<void> {
    this.closing ??= this.leave().finally(() => (this.closing = null));
    return this.closing;
  }

  private async leave(): Promise<void> {
    const depth = this.depth();
    if (depth === 0) {
      await this.write(null, true, 0);
      return;
    }
    const ended = new Promise<void>((done) => {
      const each = this.router.events.subscribe((event) => {
        if (!(event instanceof NavigationEnd)) return;
        each.unsubscribe();
        done();
      });
    });
    this.location.historyGo(-depth);
    await ended;
  }

  /** A pick-up's close on the backlog (design call 43): as `close`, and the frame is told it leaves at once, with no fade. */
  closeNow(): Promise<void> {
    this.abrupt = true;
    return this.close();
  }

  /** Whether the frame now closing leaves at once; asked once by the frame. */
  takeAbrupt(): boolean {
    const was = this.abrupt;
    this.abrupt = false;
    return was;
  }

  /** To the issue's page (Open, Enter on the frame, a double click, a link to the frame's own issue such as a comment's): the frame's step replaced, so Back returns to the view (design call 16). */
  async toPage(key: string, fragment?: string): Promise<boolean> {
    this.disarm?.();
    await this.opening;
    return this.router.navigate(['/issues', key], {
      replaceUrl: true,
      ...(fragment ? { fragment } : {}),
    });
  }

  /** A `?peek` below 900 px (a link sent to a phone): the view's address without it, then the issue's page, so Back returns to the view (design call 8). */
  async narrowed(key: string): Promise<void> {
    await this.write(null, true, 0);
    await this.router.navigate(['/issues', key]);
  }

  /**
   * Takes the openers' gestures on `root`, a view's own element, in the capture phase (design, "What each gesture does"): unless the person's setting is "Opens the page" (`ClickChoice`), a plain primary click (`detail ≥ 1`) or an Alt-click on a link marked `data-peek="<key>"` opens the frame, or walks it when one is open (a plain click on the open row keeps it); Space on a focused opener opens it, or closes the frame on the open row. Only then is the event stopped, so the link never sees it; Enter (`detail === 0`), a modified or middle click, and anything below 900 px are left to the link. `shown` is the frame's key now; `opened` is told of the opener a gesture used. Answers the remover.
   */
  install(
    root: HTMLElement,
    shown: () => string | null,
    opened: (link: HTMLElement) => void = () => undefined,
    /** False on a reading place (plan call 5): Space and Alt-click only. */
    plain = true,
    /** An opener that decides for itself whether the frame opens (Ideas' `openIdea`, issue preview plan 4b.2), asked before an opening: false when it went to the page instead, the event already taken. */
    decide?: (link: HTMLElement, how: 'click' | 'space' | 'alt') => boolean,
  ): () => void {
    // A marked link inside a frame is the frame's (its follow rule), never an opener of the view's.
    const openerOf = (event: Event): HTMLElement | null => {
      const link = (event.target as Element | null)?.closest?.<HTMLElement>('a[data-peek]');
      return link && root.contains(link) && !link.closest('[data-key-holder]') ? link : null;
    };
    const take = (
      link: HTMLElement,
      closeOnOpen: boolean,
      how: 'click' | 'space' | 'alt' = 'click',
    ): boolean => {
      const key = link.dataset['peek'];
      if (!key) return false;
      const now = shown();
      if (now === key) {
        if (closeOnOpen) void this.close();
        return true;
      }
      if (now === null && decide && !decide(link, how)) return false;
      opened(link);
      void (now === null ? this.open(key) : this.walk(key));
      return true;
    };
    const click = (event: MouseEvent) => {
      const link = openerOf(event);
      if (!link || narrowWindow()) return;
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.detail === 0 && !event.altKey) return;
      // "Opens the page" (design, "The click setting"): a plain click is the link's, also on another row while a frame is open; Alt-click and Space still preview.
      // A reading place (`plain` false, plan call 5): a plain click stays a link, whatever the setting.
      if (!event.altKey && (!plain || this.choice.value() === 'page')) return;
      const opening = shown() === null;
      event.preventDefault();
      event.stopPropagation();
      if (!take(link, false, event.altKey ? 'alt' : 'click')) return;
      if (opening && !event.altKey) this.arm(link.dataset['peek'] ?? '');
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const link = openerOf(event);
      if (!link || event.target !== link || narrowWindow()) return;
      event.preventDefault();
      event.stopPropagation();
      take(link, true, 'space');
    };
    root.addEventListener('click', click, true);
    root.addEventListener('keydown', key, true);
    return () => {
      root.removeEventListener('click', click, true);
      root.removeEventListener('keydown', key, true);
    };
  }

  /** For `DOUBLE_MS` after a click opened the frame, the second press of a double click, wherever it lands (the row again, or a control of the frame that has just appeared), goes to the page instead. */
  private arm(key: string): void {
    this.disarm?.();
    this.armed = key;
    const second = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
        return;
      // The second press of a double click only (the browser counts it): a click elsewhere in that time, on a filter or a field, is its own.
      if (event.detail < 2 || this.armed === null) return;
      event.preventDefault();
      event.stopPropagation();
      void this.toPage(this.armed);
    };
    const timer = setTimeout(() => this.disarm?.(), DOUBLE_MS);
    document.addEventListener('click', second, true);
    this.disarm = () => {
      clearTimeout(timer);
      document.removeEventListener('click', second, true);
      this.armed = null;
      this.disarm = null;
    };
  }

  /** How deep this visit's own steps go in the history (its state's `peekDepth`): 0 in a fresh tab's pasted address, or after any navigation the preview did not make (a filter, a tab), which writes no depth (design call 24). */
  private depth(): number {
    const depth = (this.location.getState() as { peekDepth?: unknown } | null)?.peekDepth;
    return typeof depth === 'number' && depth > 0 ? depth : 0;
  }

  private write(peek: string | null, replaceUrl: boolean, depth: number): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { peek },
      queryParamsHandling: 'merge',
      replaceUrl,
      // A comment's link on the issue page stays in the address under a pane, so closing never lands on it again.
      preserveFragment: true,
      ...(depth > 0 ? { state: { peekDepth: depth } } : {}),
    });
  }
}
