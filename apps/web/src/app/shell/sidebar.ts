import {
  ApplicationRef,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ThemeService } from '../theme/theme.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon, type IconName } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { Mark } from '../ui/atoms/mark';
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
import { UserMenu } from './user-menu';

const COLLAPSED_KEY = 'wilco.sidebar';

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
): { path: string; label: string; icon: IconName; current: 'page' | 'true' | null }[] {
  const links: { path: string; label: string; icon: IconName }[] = [
    { path: '/ideas', label: $localize`Ideas`, icon: 'idea' },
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

/** The app shell's sidebar on every signed-in page (design 2026-11-23, d-beacon-signal): the brand row with the beacon and the theme control, the "Search or jump to" field that opens the command menu (as do Mod+K and, under 900 px, the top line's search button; design 2026-11-24), the project switcher and the project's views (deferred: they read the person's project list, which eager code may not load), the organisation's pages, the fold to icons and the account row. Under 900 px it is a slide-over opened from a slim top line: the page behind it is inert, Escape closes it and focus goes back to the menu button. Signed out, only the wordmark. */
@Component({
  selector: 'app-sidebar',
  imports: [
    RouterLink,
    ProjectSwitcher,
    ProjectNav,
    OrgViews,
    UserMenu,
    ButtonDirective,
    ForYouMark,
    Icon,
    KeyCap,
    Mark,
  ],
  host: { '(keydown.escape)': 'hide(true)', '(document:keydown)': 'commandKey($event)' },
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {
  private readonly session = inject(SessionStore);
  private readonly document = inject(DOCUMENT);
  /** The app's root injector: the menu needs only root services, and the `Injector` class itself would cost the initial bundle some 2 kB. */
  private readonly injector = inject(ApplicationRef).injector;
  protected readonly theme = inject(ThemeService);
  protected readonly person = this.session.person;
  private readonly url = currentUrl();
  private readonly path = computed(() => this.url().split(/[?#]/)[0] ?? '');
  protected readonly organisation = computed(() =>
    organisationLinks(this.path(), this.session.ideasBoard()?.key ?? null),
  );
  protected readonly forYouCurrent = computed(() => (this.path() === '/for-you' ? 'page' : null));
  protected readonly forYouLabel = $localize`For you`;
  protected readonly collapsed = signal(readCollapsed());
  /** The slide-over is open (under 900 px only). */
  protected readonly open = signal(false);
  private readonly opener = viewChild<ElementRef<HTMLElement>>('opener');
  private readonly aside = viewChild<ElementRef<HTMLElement>>('aside');
  protected readonly homeLabel = $localize`wilco, all projects`;
  protected readonly collapseLabel = $localize`Fold the sidebar to icons`;
  protected readonly expandLabel = $localize`Unfold the sidebar`;
  protected readonly searchLabel = $localize`Search or jump to`;
  /** One cap, as the other Mod shortcuts draw it: ⌘K, or Ctrl K. */
  protected readonly searchCap = shortcutCaps('Mod K').join(ON_MAC ? '' : ' ');
  protected readonly searchKeys = shortcutAria('Mod K');
  protected readonly themeLabel = computed(() =>
    this.theme.resolved() === 'dark'
      ? $localize`Switch to the light theme`
      : $localize`Switch to the dark theme`,
  );

  constructor() {
    // A page that opens closes the slide-over; focus then goes to the new page's heading (App).
    effect(() => {
      this.path();
      this.open.set(false);
    });
    // Everything but the sidebar is inert while it slides over the page, so focus stays in it.
    effect(() => {
      const open = this.open();
      this.document.querySelector('main')?.toggleAttribute('inert', open);
    });
    // Growing past 900 px with the slide-over open: it becomes the sidebar again, and the page must not stay inert.
    const wide = this.document.defaultView?.matchMedia?.('(width >= 900px)');
    const grew = (event: MediaQueryListEvent) => {
      if (event.matches) this.open.set(false);
    };
    wide?.addEventListener('change', grew);
    inject(DestroyRef).onDestroy(() => wide?.removeEventListener('change', grew));
  }

  protected show(): void {
    this.open.set(true);
    // The first control of the sidebar takes focus once it is in sight.
    requestAnimationFrame(() =>
      this.aside()?.nativeElement.querySelector<HTMLElement>('a, button')?.focus(),
    );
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

  /** Mod+K, while someone is signed in: opens the menu (from the slide-over too, which closes first) or closes it. */
  protected commandKey(event: KeyboardEvent): void {
    if (!this.person()) return;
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

  protected toggleCollapsed(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    storeCollapsed(next);
  }

  protected toggleTheme(event: Event): void {
    this.theme.set(
      this.theme.resolved() === 'dark' ? 'light' : 'dark',
      event.currentTarget as Element,
    );
  }

  protected signOut(): void {
    void this.session.signOut();
  }
}
