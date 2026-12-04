import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import type { HelpDoc, HelpIndex } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';
import type { PageHelp } from '../ui/atoms/page-help';

/** Where a bare `?` stays the field's or the menu's (the guard of the sidebar's `[`). */
const KEEPS_KEYS =
  'input, textarea, select, [contenteditable], [aria-haspopup], [role="menu"], [role="listbox"], [role="dialog"], dialog, .cdk-overlay-container';

/** A guide page's address, `<category>/<page>` (contracts' HELP_PATH, which its spec compares): tested before a read, so words from the address never reach another API path. Written out, as this eager file imports only types from the contracts. */
export const GUIDE_PATH = /^[a-z]+\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** The docked pane's width (shell.css, 6 × 72 px), and the least the page's column keeps beside it: below, the help page opens instead. */
const PANE = 432;
const COLUMN_MIN = 512;

/**
 * Help in the app (help prototype, notes.md): the guide's index and pages as the API serves them, read once and kept; the help of the screen on show (its route's `data.help`, a guide page's path); and the docked pane beside the page, which the page header's help button and the `?` key open where the page keeps 512 px beside it (narrower, the help page opens instead; App measures the sheet). Eager, as the header and the key need it on any page: it reads with `fetch` and imports only types, so neither zod nor the contracts' index rides in the initial bundle; ranking (`searchHelp`) is the lazy pages' and the command menu's.
 */
@Injectable({ providedIn: 'root' })
export class HelpStore {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(SessionStore);
  private readonly answer = signal<HelpIndex | 'failed' | null>(null);
  private loading: Promise<HelpIndex | null> | null = null;
  private readonly docs = new Map<string, HelpDoc>();
  /** The index once read, null until then (and after a failure). */
  readonly index = computed(() => {
    const answer = this.answer();
    return answer === 'failed' ? null : answer;
  });
  readonly failed = computed(() => this.answer() === 'failed');
  /** The guide page of the screen on show, from its route's data; null where it has none. */
  readonly routeHelp = signal<string | null>(null);
  /** The page shown in the docked pane, null when it is closed. */
  readonly pane = signal<string | null>(null);
  private opener: HTMLElement | null = null;
  /** The address on show without its query and fragment, and the issue it previews (`?peek=`). */
  private path = '';
  private peek: string | null = null;
  /** The sheet holds the pane and 512 px of page beside it (`fit`). */
  readonly wide = signal(true);

  /** What the page header's help button reads (`PAGE_HELP`). */
  readonly header: PageHelp = {
    title: computed(() => {
      const path = this.routeHelp();
      return path ? (this.page(path)?.title ?? null) : null;
    }),
    expanded: computed(() => (this.wide() ? this.pane() !== null : null)),
    toggle: (button) => this.toggle(button),
  };

  constructor() {
    // A plain subscription ended with DestroyRef: eager code imports nothing of rxjs-interop.
    const navigated = this.router.events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      let route = this.router.routerState.snapshot.root;
      while (route.firstChild) route = route.firstChild;
      const help = (route.data['help'] as string | undefined) ?? null;
      this.routeHelp.set(help);
      // The pane belongs to the screen it was opened on: a filter (the query) keeps it, another page closes it. One docked pane at a time: an issue's preview (`?peek=`) opening there closes it too.
      const path = event.urlAfterRedirects.split(/[?#]/)[0] ?? '';
      const peek = this.router.parseUrl(event.urlAfterRedirects).queryParams['peek'] ?? null;
      if (path !== this.path || (peek && peek !== this.peek)) {
        this.pane.set(null);
        this.opener = null;
      }
      this.path = path;
      this.peek = peek;
      if (help) void this.load();
    });
    inject(DestroyRef).onDestroy(() => navigated.unsubscribe());
  }

  /** The sheet's width, as App measures it (the window, the sidebar open or folded): too narrow for the pane and the page's 512 px, an open pane closes. */
  fit(sheet: number): void {
    const wide = sheet >= PANE + COLUMN_MIN;
    this.wide.set(wide);
    if (!wide) this.pane.set(null);
  }

  /** Reads the index once; a failure is tried again on the next call. */
  load(): Promise<HelpIndex | null> {
    this.loading ??= fetch('/api/v1/help')
      .then((response) => (response.ok ? (response.json() as Promise<HelpIndex>) : null))
      .catch(() => null)
      .then((index) => {
        this.answer.set(index ?? 'failed');
        if (!index) this.loading = null;
        return index;
      });
    return this.loading;
  }

  /** The categories' names, for the command menu, which may import only this store: loaded with it, so they stay out of the initial bundle. */
  words(): Promise<typeof import('./help-words').CATEGORY_WORDS> {
    return import('./help-words').then((words) => words.CATEGORY_WORDS);
  }

  page(path: string) {
    return this.index()?.pages.find((page) => page.path === path);
  }

  /** A page of the guide: its entry and Markdown, kept once read; 'missing' for a path the guide does not have or that is no guide path at all, 'failed' for an answer that is not a page. */
  async doc(path: string): Promise<HelpDoc | 'missing' | 'failed'> {
    if (!GUIDE_PATH.test(path)) return 'missing';
    const kept = this.docs.get(path);
    if (kept) return kept;
    try {
      const response = await fetch(`/api/v1/help/${path}`);
      if (response.status === 404) return 'missing';
      if (!response.ok) return 'failed';
      const doc = (await response.json()) as Partial<HelpDoc> | null;
      if (typeof doc?.markdown !== 'string' || typeof doc.page?.path !== 'string') return 'failed';
      this.docs.set(path, doc as HelpDoc);
      return doc as HelpDoc;
    } catch {
      return 'failed';
    }
  }

  /** The header's button: the pane opens or closes beside the page where it fits (`wide`); else the help page opens. */
  toggle(from: HTMLElement | null): void {
    const path = this.routeHelp();
    if (!path) return;
    if (!this.wide()) {
      void this.router.navigateByUrl(`/help/${path}`);
      return;
    }
    if (this.pane() !== null) return this.close(true);
    this.opener = from;
    this.pane.set(path);
    // One docked pane at a time: an open preview closes, as its own Close does (the address without `peek`, replaced).
    if (this.peek) {
      const tree = this.router.parseUrl(this.router.url);
      delete tree.queryParams['peek'];
      void this.router.navigateByUrl(tree, { replaceUrl: true });
    }
  }

  /** Closes the pane; `refocus` puts focus back on what opened it (Close, Escape). */
  close(refocus: boolean): void {
    if (this.pane() === null) return;
    this.pane.set(null);
    const opener = this.opener;
    this.opener = null;
    if (refocus) opener?.focus();
  }

  /** A bare `?` (Shift+/ on most layouts), signed in, outside every field, menu and dialog: the help of the screen (its pane, or its page where the pane does not fit), else the help home; on a help page, the help home. */
  key(event: KeyboardEvent): void {
    const target = event.target as Element | null;
    if (
      event.key !== '?' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.isComposing ||
      event.repeat ||
      event.defaultPrevented ||
      this.session.person() === null ||
      target?.closest?.(KEEPS_KEYS)
    )
      return;
    event.preventDefault();
    const onHelp = /^\/help(\/|$|\?)/.test(this.router.url);
    if (onHelp || !this.routeHelp()) {
      void this.router.navigateByUrl('/help');
      return;
    }
    this.toggle(this.document.querySelector<HTMLElement>('app-page-header .help'));
  }
}
