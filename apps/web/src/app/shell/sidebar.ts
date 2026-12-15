import {
  ApplicationRef,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NavigationSkipped, Router, RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ShellIcon, type ShellIconName } from '../ui/atoms/shell-icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { Mark } from '../ui/atoms/mark';
import { reducedMotion } from '../ui/atoms/reduced-motion';
import { ON_MAC, shortcutAria, shortcutCaps } from '../ui/atoms/shortcut';
import {
  closeCommandMenu,
  commandMenu,
  menuKey,
  openCommandMenu,
  preloadCommandMenu,
} from './command-launcher';
import { currentUrl, projectKeyOf } from './current-url';
import { ForYouMark } from './for-you-mark';
import { OrgViews } from './org-views';
import { ProjectNav } from './project-nav';
import { ProjectSwitcher } from './project-switcher';
import { UpdateLine } from './update-line';
import { UserMenu } from './user-menu';

const COLLAPSED_KEY = 'wilco.sidebar';
/** Glide (sidebar polish, take A): the sheet slides 220 ms when unfolding; folding, it waits 50 ms for the words to leave and takes 200. */
const GLIDE_MS = 220;
const GLIDE_FOLD_MS = 200;
const GLIDE_WAIT_MS = 50;
const MOVE = 'cubic-bezier(0.4, 0, 0.2, 1)';
/** The sidebar's items from the top, whose words fade one after another (shell.css reads each one's place as --i), capped at the eighth (--stagger-max). */
const ITEMS = '.wl-brand, .wl-jump, .wl-nav-link, .wl-nav-button, .wl-nav-group > span';
const STAGGER_LAST = 7;
/** Where a bare `[` stays the field's or the menu's (the guard of commands/page-keys.ts, kept here so the eager sidebar does not load it). */
const KEEPS_KEYS =
  'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], .cdk-overlay-container';

/** Whether the person folded the sidebar to icons in this browser; nothing stored, or storage blocked, is open. */
export function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

function storeCollapsed(collapsed: boolean): void {
  try {
    if (collapsed) localStorage.setItem(COLLAPSED_KEY, 'collapsed');
    else localStorage.removeItem(COLLAPSED_KEY);
  } catch {
    // Blocked storage: the fold lasts for this visit.
  }
}

/** The organisation's pages in the sidebar, each with whether it is the page shown (`page`) or a page under it (`true`: the new project page under Projects, a section of the organisation's settings under Organisation, an idea's page and the board's own project pages under Ideas, `ideasKey` being the board's key, whose list is Ideas itself). */
export function organisationLinks(
  path: string,
  ideasKey: string | null,
): { path: string; label: string; icon: ShellIconName; current: 'page' | 'true' | null }[] {
  const links: { path: string; label: string; icon: ShellIconName }[] = [
    // "All ideas", not "Ideas": a project with its own Ideas has an Ideas row among its pages, and this row is every place for ideas the person reads (with one place, that place).
    { path: '/ideas', label: $localize`All ideas`, icon: 'idea' },
    { path: '/', label: $localize`Projects`, icon: 'projects' },
    { path: '/people', label: $localize`People`, icon: 'person' },
    { path: '/settings', label: $localize`Organisation`, icon: 'organisation' },
    { path: '/connect', label: $localize`Connect your assistant`, icon: 'beacon' },
  ];
  const under = (link: string) =>
    (link === '/' && path === '/projects/new') ||
    (link === '/ideas' && ideasKey !== null && projectKeyOf(path) === ideasKey) ||
    (link === '/settings' && path.startsWith('/settings/'));
  // The organisation's list under its own key is the same page as `/ideas` (Ideas per project design, "Workspace › Ideas"); a project's Ideas is its project's.
  const page = (link: string) =>
    link === path ||
    (link === '/ideas' && ideasKey !== null && path === `/projects/${ideasKey}/ideas`);
  return links.map((link) => ({
    ...link,
    current: page(link.path) ? 'page' : under(link.path) ? 'true' : null,
  }));
}

/** The app shell's sidebar on every signed-in page (design 2026-11-23, d-beacon-signal; sidebar polish 2026-12-03, take A with Glide): the brand row with the beacon and the fold control, the "Search or jump to" field that opens the command menu (as do Mod+K and, under 900 px, the top line's search button; design 2026-11-24), the project switcher and the project's views (deferred: they read the person's project list, which eager code may not load), the organisation's pages and the account row. Every item is one box on one axis, open and folded; folding (the control, or a bare `[`) fades the words into their icons while the sheet glides over the rail, and the folded beacon is the Unfold control. Under 900 px it is a slide-over opened from a slim top line: the page behind it is inert, Escape closes it and focus goes back to the menu button. Signed out, and on a page that stands alone (`bare`), only the wordmark. */
@Component({
  selector: 'app-sidebar',
  imports: [
    RouterLink,
    ProjectSwitcher,
    ProjectNav,
    OrgViews,
    UserMenu,
    UpdateLine,
    ForYouMark,
    ShellIcon,
    KeyCap,
    Mark,
  ],
  host: {
    '(keydown.escape)': 'hide(true)',
    '(document:keydown)': 'commandKey($event)',
    '(window:focus)': 'recheck()',
    '(click)': 'again($event)',
  },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {
  private readonly session = inject(SessionStore);
  private readonly document = inject(DOCUMENT);
  private readonly app = inject(ApplicationRef);
  private readonly router = inject(Router);
  /** The app's root injector: the menu needs only root services, and the `Injector` class itself would cost the initial bundle some 2 kB. */
  private readonly injector = this.app.injector;
  protected readonly person = this.session.person;
  /** The page stands alone (App's `bare`): only the wordmark, as signed out. */
  readonly bare = input(false);
  /** The sidebar itself, its keys with it: signed in, on a page of the shell. */
  protected readonly shown = computed(() => this.person() !== null && !this.bare());
  private readonly url = currentUrl();
  protected readonly path = computed(() => this.url().split(/[?#]/)[0] ?? '');
  private readonly fragment = computed(() => this.url().split('#')[1] ?? '');
  /** Connect your assistant is the ink button under Search until one of the person's own assistants has connected (connect and people design, round 3, option B); its plain row comes back after. */
  protected readonly sending = computed(() => !this.session.assistantConnected());
  protected readonly connectLabel = $localize`Connect your assistant`;
  protected readonly connectCurrent = computed(() => (this.path() === '/connect' ? 'page' : null));
  protected readonly organisation = computed(() =>
    organisationLinks(this.path(), this.session.ideasBoard()?.key ?? null).filter(
      (link) => !this.sending() || link.path !== '/connect',
    ),
  );
  protected readonly forYouCurrent = computed(() => (this.path() === '/for-you' ? 'page' : null));
  protected readonly forYouLabel = $localize`For you`;
  protected readonly helpLabel = $localize`Help`;
  /** The help home is the row's page; a help page is under it. */
  protected readonly helpCurrent = computed(() => {
    const path = this.path();
    return path === '/help' ? 'page' : path.startsWith('/help/') ? 'true' : null;
  });
  protected readonly collapsed = signal(readCollapsed());
  /** Back on the window while Connect is still the button: an assistant may have connected from a terminal meanwhile. */
  protected recheck(): void {
    if (this.sending()) void this.session.recheck();
  }
  /** 900 px and wider: below, the sidebar is the slide-over and never folds. */
  private readonly wideQuery = this.document.defaultView?.matchMedia?.('(width >= 900px)');
  protected readonly wide = signal(this.wideQuery?.matches ?? true);
  /** Folded to icons on a wide window: the beacon is the Unfold control and the home link leaves the tab order. */
  protected readonly folded = computed(() => this.collapsed() && this.wide());
  private glides: Animation[] = [];
  private readonly tip = viewChild<ElementRef<HTMLElement>>('tip');
  private tipFor: Element | null = null;
  /** The slide-over is open (under 900 px only). */
  protected readonly open = signal(false);
  private readonly opener = viewChild<ElementRef<HTMLElement>>('opener');
  private readonly aside = viewChild<ElementRef<HTMLElement>>('aside');
  protected readonly collapseLabel = $localize`Fold the sidebar to icons`;
  protected readonly expandLabel = $localize`Unfold the sidebar`;
  protected readonly searchLabel = $localize`Search or jump to`;
  /** One cap, as the other Mod shortcuts draw it: ⌘K, or Ctrl K. */
  protected readonly searchCap = shortcutCaps('Mod K').join(ON_MAC ? '' : ' ');
  protected readonly searchKeys = shortcutAria('Mod K');

  constructor() {
    // A page that opens closes the slide-over; focus then goes to the new page's heading (App). A part of the page shown (the update line's `#version` on Settings itself) closes it too.
    effect(() => {
      this.path();
      this.fragment();
      this.open.set(false);
    });
    // A link to the page shown (or the part of it shown) changes no address, so the effect above sees nothing: the router skips it, and the slide-over closes as on Escape, focus back on the menu button. The version section then puts focus on its heading, as on arrival.
    const skipped = this.router.events.subscribe((event) => {
      if (event instanceof NavigationSkipped) this.hide(true);
    });
    // Everything but the sidebar is inert while it slides over the page, so focus stays in it.
    effect(() => {
      const open = this.open();
      this.document.querySelector('main')?.toggleAttribute('inert', open);
    });
    // Growing past 900 px with the slide-over open: it becomes the sidebar again, and the page must not stay inert.
    const wide = this.wideQuery;
    const grew = (event: MediaQueryListEvent) => {
      this.wide.set(event.matches);
      if (event.matches) this.open.set(false);
    };
    wide?.addEventListener('change', grew);
    inject(DestroyRef).onDestroy(() => {
      wide?.removeEventListener('change', grew);
      skipped.unsubscribe();
    });
  }

  protected show(): void {
    this.open.set(true);
    // The first control of the sidebar takes focus once it is in sight.
    requestAnimationFrame(() =>
      this.aside()?.nativeElement.querySelector<HTMLElement>('a, button')?.focus(),
    );
  }

  /** A link to the page shown, clicked again: the router skips it, so the page goes back to its top as on arrival. A part of a page (the update line's `#version`) is its section's to bring into sight, and a click for a new tab is the browser's. */
  protected again(event: MouseEvent): void {
    const href = (event.target as Element | null)?.closest('a[href]')?.getAttribute('href');
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if (href === this.router.url && !href.includes('#')) {
      this.document.defaultView?.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  /** Closes the slide-over; from Escape, the close button or the scrim focus goes back to the menu button. */
  protected hide(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    if (!refocus) return;
    // The top line is inert while the sidebar is open, until the next render: lift it now, so the button can take focus.
    const opener = this.opener()?.nativeElement;
    opener?.closest('[inert]')?.removeAttribute('inert');
    opener?.focus();
  }

  /** Mod+K, while someone is signed in: opens the menu (from the slide-over too, which closes first) or closes it. A bare `[` folds or unfolds the sidebar on a wide window, outside every field, menu and dialog (⌘[ stays the browser's Back). */
  protected commandKey(event: KeyboardEvent): void {
    if (!this.shown()) return;
    if (this.foldKey(event)) {
      event.preventDefault();
      this.toggleCollapsed(false);
      return;
    }
    const meaning = menuKey(event, commandMenu(), this.document);
    if (meaning === null) return;
    event.preventDefault();
    if (meaning === 'close') closeCommandMenu();
    else this.search(this.document.activeElement as HTMLElement | null);
  }

  /** Opens the command menu, which gives focus back to `returnTo` on a plain close. The slide-over closes first, without sending focus anywhere, and what had focus in it is going out of sight: the menu then gives focus to the first opener in sight (the top line's search button). */
  protected search(returnTo: HTMLElement | null): void {
    const fromSlideOver = this.open();
    this.hide(false);
    void openCommandMenu(this.injector, fromSlideOver ? null : returnTo);
  }

  protected preload(): void {
    preloadCommandMenu();
  }

  private foldKey(event: KeyboardEvent): boolean {
    const target = event.target as Element | null;
    return (
      event.key === '[' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      !event.isComposing &&
      !event.repeat &&
      !event.defaultPrevented &&
      (this.wideQuery?.matches ?? true) &&
      !target?.closest?.(KEEPS_KEYS)
    );
  }

  /** Folds or unfolds. The sidebar keeps its full width under the sheet, so no item moves; the grid's first column changes at once and the page, drawn where its edge was, glides to its new place (Glide: transform only; the sheet's fill is a layer of the page, longer by the fold, and the sheet clips its right side). A second press measures where the edge is drawn and turns round from there. Under reduced motion, or with a docked pane open in the page (`[data-fixed-pane]`), the same end state at once. From the control (`moveFocus`), or by the key with focus in the brand row (whose home link and controls go inert in turn), focus goes to the control in its new place; elsewhere the key leaves focus where it is. */
  protected toggleCollapsed(moveFocus = true): void {
    const aside = this.aside()?.nativeElement;
    const page = this.document.querySelector<HTMLElement>('main > .wl-page');
    const main = page?.parentElement;
    const from = page?.getBoundingClientRect().left;
    for (const glide of this.glides) glide.cancel();
    this.glides = [];
    this.hideTip();
    aside
      ?.querySelectorAll<HTMLElement>(ITEMS)
      .forEach((item, i) => item.style.setProperty('--i', `${Math.min(i, STAGGER_LAST)}`));
    // The brand row's home link and fold controls go inert in turn: a key pressed on one of them would leave focus on the page's body.
    const inRow = aside?.querySelector('.wl-brand-row')?.contains(this.document.activeElement);
    const next = !this.collapsed();
    this.collapsed.set(next);
    storeCollapsed(next);
    // Lay the new state out now: the glide starts from it in the same frame.
    this.app.tick();
    if (moveFocus || inRow) aside?.querySelector<HTMLElement>('.wl-fold:not([inert])')?.focus();
    for (const node of [aside, main]) node?.classList.remove('wl-gliding');
    // A docked pane (position: fixed) would take the gliding page as its containing block and jump off its place: with one open, the end state comes at once, as under reduced motion.
    const docked = page?.querySelector('[data-fixed-pane]');
    if (docked) this.document.defaultView?.dispatchEvent(new Event('resize'));
    if (!page || !main || from === undefined || docked || reducedMotion() || !page.animate) return;
    const dx = from - main.getBoundingClientRect().left;
    if (!dx) return;
    for (const node of [aside, main]) node?.classList.add('wl-gliding');
    const glide = page.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
      next
        ? { duration: GLIDE_FOLD_MS, delay: GLIDE_WAIT_MS, easing: MOVE, fill: 'backwards' }
        : { duration: GLIDE_MS, easing: MOVE },
    );
    this.glides = [glide];
    glide.finished.then(
      () => {
        for (const node of [aside, main]) node?.classList.remove('wl-gliding');
        // What was measured against the page while it glided (a preview pane docked to the sheet, the Ideas pane's width) is measured again: the sheet changed size at the start, the page moved only now. The pages listen for the window's resize.
        this.document.defaultView?.dispatchEvent(new Event('resize'));
      },
      () => undefined,
    );
  }

  /** The tooltip (one popover in the top layer, above the sheet): a folded item's name, and the fold controls' name and key in both states; beside the item's box, on hover and on keyboard focus, gone on a press. */
  protected showTip(event: Event): void {
    const tip = this.tip()?.nativeElement;
    const target = event.target as Element | null;
    const item = target?.closest?.<HTMLElement>('[data-tip]') ?? null;
    if (event.type === 'focusin' && !target?.matches?.(':focus-visible')) return;
    if (!tip?.showPopover || !item || !this.wide()) return this.hideTip();
    if (!this.collapsed() && !item.classList.contains('wl-fold')) return this.hideTip();
    // A press hides it, and an open switcher or account menu keeps it away.
    if (item.matches('[aria-haspopup][aria-expanded="true"]')) return this.hideTip();
    if (item === this.tipFor) return;
    this.tipFor = item;
    tip.textContent = item.dataset['tip'] ?? '';
    const key = item.dataset['key'];
    if (key)
      tip.append(' ', Object.assign(this.document.createElement('kbd'), { textContent: key }));
    if (!tip.matches(':popover-open')) tip.showPopover();
    const box = (item.querySelector('.wl-box') ?? item).getBoundingClientRect();
    tip.style.left = `${box.right + 12}px`;
    tip.style.top = `${box.top + box.height / 2 - tip.offsetHeight / 2}px`;
  }

  protected hideTip(): void {
    this.tipFor = null;
    const tip = this.tip()?.nativeElement;
    if (tip?.hidePopover && tip.matches(':popover-open')) tip.hidePopover();
  }

  protected signOut(): void {
    void this.session.signOut();
  }
}
