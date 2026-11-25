import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import type { CommandVerb } from '../commands/command-registry';
import { CommandRegistry } from '../commands/command-registry';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { ThemeService } from '../theme/theme.service';
import { announcePolitely, announcerId } from '../ui/atoms/announce';
import {
  CommandPanel,
  type CommandGroupView,
  type CommandPanelView,
} from '../ui/molecules/command-panel';
import { rank, type GroupId, type Marks } from './command-rank';
import { rootRows, type RootRow } from './command-rows';
import { currentUrl, projectKeyOf } from './current-url';
import { projectShown } from './project-nav';
import { readRecent } from './recent-projects';

export interface CommandMenuHandle {
  close(): void;
  readonly closed: Promise<void>;
  waiting(): boolean;
}

interface MenuData {
  /** The element that had focus when the menu opened. */
  returnTo: HTMLElement | null;
  /** The sidebar was folded to icons when the menu opened, read once (as `readCollapsed()` would say). */
  folded: boolean;
  /** The window was narrower than 640 px when the menu opened, read once: the placeholder is an attribute, so it is not left to a media query. */
  narrow: boolean;
}

/** The time the list takes to settle before its count is said: after opening, and after typing. */
const SAY_OPENED_MS = 500;
const SAY_TYPED_MS = 300;
/** The veil always left below the card under 900 px, the on-screen keyboard open or not ("List cap under 900 px"). */
const VEIL_BELOW_PX = 120;

/** The command menu's container (design 2026-11-24, "Architecture in the Angular app"): it opens the panel in a CDK dialog over the veil, places the card, ranks the root level's rows (the current project's verbs and pages, other projects and their pages, the workspace pages and the theme rows), owns every key, the selection and the way focus goes back, and says the result count. Lazy: only the launcher loads it. */
@Component({
  selector: 'app-command-menu',
  imports: [CommandPanel],
  host: {
    '[attr.aria-owns]': 'announcer',
    '[class.wl-folded]': 'data.folded',
    '(pointerdown)': 'press($event)',
    '(click)': 'veil($event)',
    '(keydown.escape)': 'escapeOutsideField($event)',
  },
  template: `
    <app-command-panel
      #panel
      [view]="view()"
      (typed)="type($event)"
      (keys)="key($event)"
      (choose)="choose($event)"
      (point)="point($event)"
      (dismiss)="close()"
    />
    <span #countWords hidden i18n>{count(), plural,
      =0 {No results}
      =1 {1 result}
      other {{{ count() }} results}
    }</span>
  `,
  styles: `
    /* The pane covers the window and the card is placed here: from 900 px under the page's header line and centred on the sheet (right of the sidebar), under 900 px just below the slim top line and centred on the window, under 640 px the sheet's width. */
    :host {
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      block-size: 100%;
      padding: var(--command-top) 0 0 var(--sidebar-width);
    }
    :host(.wl-folded) {
      padding-inline-start: var(--sidebar-collapsed);
    }
    @media (width < 900px) {
      :host,
      :host(.wl-folded) {
        padding: calc(var(--control-xxl) + var(--sheet-inset)) 0 0;
      }
    }
    @media (width < 640px) {
      :host,
      :host(.wl-folded) {
        padding-inline: var(--sheet-inset);
      }
    }
  `,
})
export class CommandMenu {
  protected readonly data = inject<MenuData>(DIALOG_DATA);
  private readonly ref = inject(DialogRef);
  private readonly router = inject(Router);
  private readonly registry = inject(CommandRegistry);
  private readonly projects = inject(ProjectsStore);
  private readonly session = inject(SessionStore);
  private readonly theme = inject(ThemeService);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly announcer = announcerId(this.injector);
  private readonly panel = viewChild.required(CommandPanel, { read: ElementRef });
  private readonly countText = viewChild.required<ElementRef<HTMLElement>>('countWords');
  private readonly url = currentUrl();
  private readonly closed = firstValueFrom(this.ref.closed).then(() => undefined);
  private done = false;
  /** The press under way started on the veil. */
  private pressed = false;
  private sayTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly query = signal('');
  /** The person moved the highlight with the arrows or a real pointer move: a vanished selection then selects nothing. */
  private readonly moved = signal(false);
  private readonly projectKey = computed(() => {
    const key = projectKeyOf(this.url());
    return projectShown(key, this.projects.projects(), this.projects.failed()) ? key : null;
  });
  private readonly projectName = computed(() => {
    const key = this.projectKey();
    return this.projects.projects()?.find((project) => project.key === key)?.name ?? key;
  });
  private readonly rows = computed(() =>
    rootRows({
      url: this.url(),
      projectKey: this.projectKey(),
      projects: this.projects.projects(),
      projectsFailed: this.projects.failed(),
      recentProjects: readRecent(this.session.person()?.id),
      page: this.registry.page()?.() ?? null,
      can: {
        defineFields: this.session.can('defineFields', 'Organisation'),
        createProject: this.session.can('create', 'Project'),
      },
      theme: { resolved: this.theme.resolved(), choice: this.theme.choice() },
    }),
  );
  private readonly byId = computed(() => new Map(this.rows().map((row) => [row.id, row])));
  private readonly ranked = computed(() => rank(this.query(), this.rows()));
  /** The rows the highlight may land on, in list order: locked rows are never selected, and are not results. */
  private readonly selectable = computed(() =>
    this.ranked().flatMap((group) =>
      group.rows.filter(({ row }) => !row.locked).map(({ row }) => row.id),
    ),
  );
  protected readonly count = computed(() => this.selectable().length);
  /** The selected row's id. A new query selects row 1; a re-rank (the page's commands changed) keeps the row, and when it is gone selects row 1, or nothing once the person moved the highlight. */
  private readonly selected = linkedSignal<
    { query: string; ids: readonly string[] },
    string | null
  >({
    source: () => ({ query: this.query(), ids: this.selectable() }),
    computation: (now, before) => {
      const first = now.ids[0] ?? null;
      if (!before || before.source.query !== now.query) return first;
      if (before.value !== null && now.ids.includes(before.value)) return before.value;
      return untracked(this.moved) ? null : first;
    },
  });

  protected readonly view = computed<CommandPanelView>(() => {
    const selected = this.selected();
    const row = selected === null ? undefined : this.byId().get(selected);
    const name = this.projectName();
    const placeholder =
      name && !this.data.narrow
        ? $localize`Search ${placeholderName(name)}:project:, or jump anywhere`
        : $localize`Search or jump to`;
    return {
      crumbs: [],
      fieldLabel: $localize`Search or jump to`,
      placeholder,
      query: this.query(),
      groups: this.ranked().map((group) => this.groupView(group.group, group.rows)),
      selected,
      // No match: the design's sentence; its scope line ("Issue titles are searched in Dispatch…") arrives with the title search in part 5, as the scope note does.
      message:
        this.query().trim() && this.ranked().length === 0
          ? { text: $localize`Nothing matches “${this.query().trim()}:query:”` }
          : null,
      // Decision 9: no scope note at the root until the search that makes it true.
      scope: '',
      enterVerb: row ? enterVerb(row) : null,
      escapeVerb: this.query() ? 'clear' : 'close',
      listMin: 0,
      slide: null,
      busy: false,
    };
  });

  constructor() {
    void this.projects.ensure();
    const subscription = this.router.events
      .pipe(filter((event) => event instanceof NavigationStart))
      .subscribe(() => this.finish(false));
    this.sayCount(SAY_OPENED_MS);
    const viewport = this.document.defaultView?.visualViewport;
    const fit = () => this.fitList();
    viewport?.addEventListener('resize', fit);
    afterNextRender({ read: fit });
    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      viewport?.removeEventListener('resize', fit);
      clearTimeout(this.sayTimer);
    });
  }

  /** A plain close: focus goes back to the opener, or when it is gone or hidden, to the first opener in sight. */
  close(): void {
    this.finish(true);
  }

  protected type(value: string): void {
    this.query.set(value);
    this.moved.set(false);
    this.sayCount(SAY_TYPED_MS);
  }

  /** Every key in the field (the panel's `keys`). Home, End and the page keys stay the field's, Tab the focus trap's; Mod+K is the launcher's. */
  protected key(event: KeyboardEvent): void {
    if (event.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.step(event.key === 'ArrowDown' ? 1 : -1);
        return;
      case 'Enter':
        event.preventDefault();
        // A held or bounced Enter never acts.
        if (!event.repeat) this.run(this.selected());
        return;
      case 'Escape':
        event.preventDefault();
        if (this.query()) this.type('');
        else this.close();
        return;
    }
  }

  protected choose(id: string): void {
    this.selected.set(id);
    this.run(id);
  }

  protected point(id: string): void {
    this.selected.set(id);
    this.moved.set(true);
  }

  protected press(event: PointerEvent): void {
    this.pressed = event.target === this.host;
  }

  /** A click or tap on the veil (the host around the card) closes, once the whole press has landed on it: closing on the press would hand its click to the page behind. A press that starts in the card (a drag out of the field) does not close. */
  protected veil(event: MouseEvent): void {
    if (this.pressed && event.target === this.host) this.close();
    this.pressed = false;
  }

  /** Escape with focus on Close: the dialog does not close itself (`disableClose`), so it is a plain close here. An Escape that ends a composition in the field is the input method's. */
  protected escapeOutsideField(event: Event): void {
    if (event.defaultPrevented || (event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    this.close();
  }

  private step(by: 1 | -1): void {
    const ids = this.selectable();
    if (ids.length === 0) return;
    const at = ids.indexOf(this.selected() ?? '');
    const next = at < 0 ? (by > 0 ? 0 : ids.length - 1) : (at + by + ids.length) % ids.length;
    this.selected.set(ids[next] ?? null);
    this.moved.set(true);
  }

  private run(id: string | null): void {
    const row = id === null ? undefined : this.byId().get(id);
    if (!row) return;
    const run = row.run;
    switch (run.kind) {
      case 'close':
        this.close();
        return;
      case 'theme':
        this.close();
        this.theme.set(run.to);
        return;
      case 'navigate':
        void this.jump(run.url);
        return;
      case 'verb':
        this.verb(run.verb);
        return;
      case 'new-issue':
        // The Issues page of the project takes the request once it has loaded, and opens its dialog; a cancelled or failed jump drops it.
        this.registry.newIssueRequest.set({ projectKey: run.projectKey, title: null });
        void this.jump(`/projects/${run.projectKey}`);
        return;
    }
  }

  /** A jump to another path closes without giving focus back, so the app's arrival rule puts it on the new page's heading; a navigation that is cancelled or fails gives it back. A jump to the path on screen (only the query changes) is a plain close. */
  private async jump(url: string): Promise<void> {
    const path = (address: string) => address.split(/[?#]/)[0];
    if (path(url) === path(this.router.url)) {
      this.close();
      void this.router.navigateByUrl(url);
      return;
    }
    this.finish(false);
    const arrived = await this.router.navigateByUrl(url).catch(() => false);
    if (!arrived) this.restoreFocus();
  }

  /** A verb the page offers: the clipboard is a plain close; a dialog or the editor takes focus itself (decision 8). Its `open` runs once the menu has closed. */
  private verb(verb: CommandVerb): void {
    this.finish(verb.id === 'copy');
    const returnTo = this.data.returnTo;
    void this.closed.then(() => verb.open?.({ title: null, returnTo }));
  }

  private finish(restore: boolean): void {
    if (this.done) return;
    this.done = true;
    this.ref.close();
    if (restore) this.restoreFocus();
  }

  private restoreFocus(): void {
    const shown = (element: HTMLElement) =>
      element.isConnected &&
      (element.checkVisibility?.({ visibilityProperty: true, checkVisibilityCSS: true }) ?? true);
    const opener = this.data.returnTo;
    const target =
      opener && shown(opener)
        ? opener
        : [...this.document.querySelectorAll<HTMLElement>('[data-command-opener]')].find(shown);
    target?.focus();
  }

  /** Says the result count once the list has settled; a newer call replaces one still due. */
  private sayCount(after: number): void {
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => {
      const text = this.countText().nativeElement.textContent?.trim() ?? '';
      if (!this.done && text) announcePolitely(this.injector, text, () => !this.done);
    }, after);
  }

  /** Under 900 px the list's cap follows the visual viewport, so the input, the footer and some veil stay in sight with the on-screen keyboard open (`dvh` does not shrink for it). */
  private fitList(): void {
    const panel = this.panel().nativeElement as HTMLElement;
    const view = this.document.defaultView;
    const viewport = view?.visualViewport;
    if (!viewport || !view.matchMedia?.('(width < 900px)').matches) {
      panel.style.removeProperty('--command-list-cap');
      return;
    }
    const list = panel.querySelector<HTMLElement>('[role="listbox"]');
    const max = parseFloat(view.getComputedStyle(panel).getPropertyValue('--command-list-max'));
    const chrome = panel.offsetHeight - (list?.offsetHeight ?? 0);
    const room = viewport.height - panel.getBoundingClientRect().top - chrome - VEIL_BELOW_PX;
    const cap = Math.max(0, Number.isNaN(max) ? room : Math.min(max, room));
    panel.style.setProperty('--command-list-cap', `${cap}px`);
  }

  private groupView(
    group: GroupId,
    ranked: ReturnType<typeof rank>[number]['rows'],
  ): CommandGroupView {
    const subject = group === 'subject' ? this.registry.page()?.().subject : undefined;
    return {
      id: group,
      label: subject ? (subject.title ?? '') : this.groupLabel(group, ranked),
      ...(subject ? { labelKey: subject.key } : {}),
      rows: ranked.flatMap(({ row, marks, keyMarks }) => {
        const root = this.byId().get(row.id);
        if (!root) return [];
        return [
          {
            ...root.view,
            marks: inLabel(marks, root.view.label.length),
            ...(keyMarks ? { keyMarks } : {}),
          },
        ];
      }),
    };
  }

  private groupLabel(group: GroupId, ranked: ReturnType<typeof rank>[number]['rows']): string {
    switch (group) {
      case 'project':
        return this.projectName() ?? '';
      case 'projects':
        // Typing the current project's name brings its own row into this group: then it is not only other projects.
        return this.projectKey() === null || ranked.some(({ row }) => row.ownProjectRow)
          ? $localize`Projects`
          : $localize`Other projects`;
      case 'workspace':
        return $localize`Workspace`;
      case 'pages':
        return $localize`Pages`;
      case 'general':
        return $localize`General`;
      default:
        return '';
    }
  }
}

/** The matched letters that fall in the label; those in its sub ("in Depot floor") are not drawn. */
function inLabel(marks: Marks, length: number): Marks {
  return marks
    .filter(([start]) => start < length)
    .map(([start, end]) => [start, Math.min(end, length)] as const);
}

function enterVerb(row: RootRow): CommandPanelView['enterVerb'] {
  if (row.run.kind === 'close') return 'close';
  if (row.view.chevron) return 'next step';
  return row.kind === 'action' || row.kind === 'general' ? 'run' : 'open';
}

/** Opens the menu (the lazy chunk's entry). `returnTo` is the element that had focus. */
/** A project name as the wide placeholder shows it: whole up to 28 characters, which fit the narrowest wide field, else cut with an ellipsis. The field always has focus, and Chrome draws no text-overflow ellipsis in a focused field, so the cut is made here. */
export function placeholderName(name: string, max = 28): string {
  return name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;
}

export function open(injector: Injector, returnTo: HTMLElement | null): CommandMenuHandle {
  const doc = injector.get(DOCUMENT);
  const data: MenuData = {
    returnTo: returnTo === doc.body ? null : returnTo,
    folded: doc.getElementById('wl-sidebar')?.classList.contains('wl-collapsed') ?? false,
    narrow: doc.defaultView?.matchMedia?.('(width < 640px)').matches ?? false,
  };
  const ref = injector.get(Dialog).open<unknown, MenuData, CommandMenu>(CommandMenu, {
    data,
    role: 'dialog',
    ariaModal: true,
    ariaLabel: $localize`Search or jump to`,
    disableClose: true,
    closeOnNavigation: true,
    hasBackdrop: true,
    backdropClass: 'wl-veil',
    restoreFocus: false,
    autoFocus: 'input',
    width: '100%',
    height: '100%',
    maxWidth: '100%',
    panelClass: 'wl-command-pane',
  });
  return {
    close: () => ref.componentInstance?.close() ?? ref.close(),
    closed: firstValueFrom(ref.closed).then(() => undefined),
    waiting: () => false,
  };
}
