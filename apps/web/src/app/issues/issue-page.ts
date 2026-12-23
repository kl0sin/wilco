import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { Location } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink, type Params } from '@angular/router';
import { map } from 'rxjs';
import type { Issue } from '@wilco/contracts';
import { DeletedIssues } from '../api/deleted-issues';
import { CommandRegistry } from '../commands/command-registry';
import {
  PANE_WIDTH,
  PreviewGesture,
  fitWidth,
  narrowWindow,
  storedWidth,
  walkKey,
} from '../commands/preview-gesture';
import { announcePolitely } from '../ui/atoms/announce';
import { focusHeading } from '../ui/atoms/retry';
import { ButtonDirective } from '../ui/atoms/button';
import { IssuePreview } from './issue-preview';
import { listQueryFor } from './list-spot';
import { forgetIssue, rememberIssue } from '../commands/recent-issues';
import { ideasPlaces, parentOf } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { Page } from '../ui/layout/page';
import { IssueWork } from './issue-work';

/** The heading of the section a reading place's list stands in: its own (an epic's issues), else the nearest around it (Linked issues, Delivered by). */
function listHeading(link: HTMLElement): HTMLElement | null {
  const list = link.closest('[data-peek-list]');
  for (let up = list; up && !up.matches('app-issue-work'); up = up.parentElement) {
    const heading = up.querySelector<HTMLElement>('h2');
    if (heading) return heading;
  }
  return null;
}

/** A link to one comment: `#comment-<uuid>`. */
const COMMENT_FRAGMENT = /^comment-([0-9a-f-]{36})$/;

/** The issue page (the route `issues/:key`): `app-issue-work` in the reading page with the crumbs, and what belongs to the address (issue preview design, "One renderer"): the route's key, a comment's fragment and its link written into the address, Recent, the command menu's verbs, and after a delete the issue list with the toast and its Undo. */
@Component({
  selector: 'app-issue-page',
  imports: [
    RouterLink,
    LinkDirective,
    Icon,
    ProjectTile,
    Page,
    IssueWork,
    IssuePreview,
    ButtonDirective,
  ],
  providers: [PreviewGesture],
  host: {
    '(document:keydown)': 'previewKeys($event)',
    '(window:resize)': 'resized()',
    '[style.--preview-at.px]': 'paneWidth()',
  },
  template: `
    <app-page width="reading">
      <app-issue-work
        [key]="key()"
        [land]="land()"
        [file]="file()"
        (shown)="remember($event)"
        (gone)="leave($event)"
        (deletedAgain)="forget($event)"
        (commentLink)="writeLink($event)"
      >
        <ng-template let-issue let-project="project" let-idea="idea">
          @if (idea) {
            <!-- An idea's crumbs (ideas design): Ideas › its title, cut with an ellipsis where its line ends; a project's own idea's begin with its project (Ideas per project design, "The page"). -->
            <nav crumb class="wl-crumbs idea-crumbs" aria-label="Breadcrumb" i18n-aria-label>
              @if (project && parentOf(project.key); as parent) {
                <a appLink tone="crumb" [routerLink]="['/projects', parent]">{{ project.name }}</a>
                <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
                <a appLink tone="crumb" [routerLink]="['/projects', parent, 'ideas']" i18n>Ideas</a>
              } @else {
                <!-- The organisation's list under its own key: /ideas is the places once a person reads more than one Ideas (Ideas per project design, "Workspace › Ideas"). -->
                <a
                  appLink
                  tone="crumb"
                  [routerLink]="project ? ['/projects', project.key, 'ideas'] : '/ideas'"
                  i18n
                  >Ideas</a
                >
              }
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <span class="epic-crumb" [attr.aria-current]="'page'"
                ><span class="cut">{{ issue.title }}</span></span
              >
            </nav>
          } @else if (project) {
            <nav crumb class="wl-crumbs" aria-label="Breadcrumb" i18n-aria-label>
              <a appLink tone="crumb" [routerLink]="['/projects', project.key]"
                ><app-project-tile [project]="project" [size]="28" />{{ project.name }}</a
              >
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              <a
                appLink
                tone="crumb"
                [routerLink]="['/projects', project.key, 'issues']"
                [queryParams]="listQuery(project.key)"
                i18n
                >Issues</a
              >
              <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              @if (issue.parent; as parent) {
                <!-- Its epic (epics design, "The web: the epic page"): a plain crumb, its name cut at the crumb's width. -->
                <a
                  appLink
                  tone="crumb"
                  class="epic-crumb"
                  [routerLink]="['/issues', parent.key]"
                  [title]="parent.title"
                  ><span class="cut">{{ parent.title }}</span></a
                >
                <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
              }
              <span [attr.aria-current]="'page'">{{ issue.key }}</span>
            </nav>
          }
        </ng-template>
      </app-issue-work>
      <!-- The issue preview's pane over the page's right side, opened from a reading place by Space or Alt-click (issue preview design, "On a reading place"): its chunk is the page's own, drawn when an issue is previewed and kept, so it runs its own close. -->
      @defer (when peek(); prefetch on idle) {
        <app-issue-preview
          [key]="peek()"
          [frame]="'pane'"
          [walk]="walkable()"
          [origin]="origin()"
          [hostKey]="key()"
          (changed)="paneChanged()"
          (closed)="paneClosed($event)"
          (resized)="paneWidth.set($event)"
        />
      } @loading (minimum 0) {
        <div class="pane-waiting" data-fixed-pane>
          <button
            type="button"
            appButton="ghost"
            size="md"
            aria-label="Close the preview"
            i18n-aria-label
            (click)="closePane()"
          >
            <app-icon name="close" [size]="16" />
          </button>
        </div>
      }
    </app-page>
  `,
  styles: `
    /* The epic's crumb: a long name ends in an ellipsis where the crumb strip runs out. */
    .epic-crumb {
      max-inline-size: 100%;
    }
    /* The idea's title takes what is left of the line "Ideas ›" ends on and is cut there, never narrower than --idea-title-least (160 px; on a phone about six letters, review-phone I-1): with less left (a long project name) it takes a line of its own. The crumbs before it stay whole (page-text.css). */
    .idea-crumbs .epic-crumb {
      --idea-title-least: calc(var(--space-40) * 4);
      flex: 1 1 0;
      min-inline-size: min(var(--idea-title-least), 100%);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    @container sheet (width < 640px) {
      .idea-crumbs .epic-crumb {
        --idea-title-least: 6em;
      }
    }
    .epic-crumb .cut {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    /* The pane's empty surface while its chunk is on its way (issue preview design call 45). */
    .pane-waiting {
      --preview-edge: inset 1px 0 0 var(--hairline);
      position: fixed;
      z-index: var(--z-sticky);
      inset-block: var(--sheet-inset);
      inset-inline-end: var(--sheet-inset);
      inline-size: var(--preview-at);
      display: flex;
      justify-content: flex-end;
      align-items: flex-start;
      box-sizing: border-box;
      padding: var(--space-10);
      border-radius: 0 var(--radius-sheet) var(--radius-sheet) 0;
      background: var(--canvas);
      box-shadow: var(--preview-edge);
    }
    .pane-waiting button {
      --button-width: var(--button-height);
      --button-pad: 0;
      color: var(--text2);
    }
  `,
})
export class IssuePage {
  readonly key = toSignal(
    inject(ActivatedRoute).params.pipe(map((values) => values['key'] as string)),
    { requireSync: true },
  );
  private readonly work = viewChild(IssueWork);
  private readonly session = inject(SessionStore);
  /** The project a project's own idea belongs to (`DSPI` → `DSP`), for its crumbs; null for the organisation's. */
  protected parentOf(key: string): string | null {
    return parentOf(ideasPlaces(this.session), key);
  }
  private readonly router = inject(Router);
  /** The navigation that opened the page: from an issue list, its "Issues" crumb keeps the list's filters (flow fixes 2026-12-18). */
  private readonly openedBy = this.router.currentNavigation()?.id;
  protected listQuery(project: string): Params | null {
    return listQueryFor(this.openedBy, project, this.key());
  }
  private readonly location = inject(Location);
  private readonly toasts = inject(ToastService);
  private readonly deletedIssues = inject(DeletedIssues);
  /** The address's fragment: a link to one comment lands on it (comments design "A link to one comment"). */
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  protected readonly land = computed(
    () => COMMENT_FRAGMENT.exec(this.fragment() ?? '')?.[1] ?? null,
  );
  /** The issue last shown: its project is where a delete leads. */
  private shownIssue: Issue | null = null;

  private readonly gesture = inject(PreviewGesture);
  private readonly dialogs = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  /** A file to open in the viewer (`?file=<id>`, a file's Copy link; attachments design). */
  protected readonly file = computed(() => this.params().get('file'));
  /** The issue the pane shows (`?peek`); never the page's own, which one tab never holds twice (design call 40). */
  protected readonly peek = computed(() => {
    const peek = this.params().get('peek');
    return peek === this.key() ? null : peek;
  });
  /** The link focus goes back to: the one that opened the pane, or the one a walk moved to. */
  protected readonly origin = signal<HTMLElement | null>(null);
  /** The marked links of the opener's list as drawn when the pane opened (design, "Walking"); none for a key in Activity. */
  private readonly order = signal<readonly string[]>([]);
  protected readonly walkable = computed(() => {
    const peek = this.peek();
    return peek !== null && this.order().includes(peek);
  });
  protected readonly paneWidth = signal<number>(PANE_WIDTH.start);
  /** The link and the walk's order the last pane was closed from. */
  private left: { origin: HTMLElement | null; order: readonly string[] } = {
    origin: null,
    order: [],
  };

  constructor() {
    // The page's reading places (plan call 5): Space and Alt-click on a marked link open the pane; a plain click stays the link.
    const remove = this.gesture.install(
      this.host,
      () => this.peek(),
      (link) => {
        this.origin.set(link);
        this.freeze(link);
      },
      false,
    );
    inject(DestroyRef).onDestroy(remove);
    effect(() => {
      const asked = this.params().get('peek');
      const peek = this.peek();
      untracked(() => {
        // The page's own key, previewed: the address without it.
        if (asked && !peek) void this.gesture.close();
        else if (peek && narrowWindow()) void this.gesture.narrowed(peek);
        else if (!peek) {
          // What the close's fallback needs once the page has read again (`paneClosed`).
          this.left = { origin: this.origin(), order: this.order() };
          this.order.set([]);
        } else {
          this.paneWidth.set(fitWidth(storedWidth(this.session.person()?.id), this.sheetWidth()));
          afterNextRender(() => this.findOrigin(peek), { injector: this.injector });
        }
      });
    });
    // The page's links, an epic's issues and Delivered by come with their own reads: while the pane shows an issue whose link is not found yet, each change of the page's DOM looks for it once more (one query), until it is found or the pane closes. A DOM observer, so nothing of Angular's render hooks joins `main`.
    const late =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            const peek = this.peek();
            if (peek && !this.origin()?.isConnected) this.findOrigin(peek);
            if (!peek || this.origin()?.isConnected) late?.disconnect();
          });
    effect(() => {
      if (this.peek() && !this.origin()?.isConnected)
        late?.observe(this.host, { childList: true, subtree: true });
    });
    inject(DestroyRef).onDestroy(() => late?.disconnect());
    // The link the pane shows is the current one, in the views' press fill (list.css), while it is open (review 5, point 14).
    effect((cleanup) => {
      const link = this.peek() ? this.origin() : null;
      if (!link) return;
      link.setAttribute('aria-current', 'true');
      cleanup(() => link.removeAttribute('aria-current'));
    });
    // The command menu's verbs for the issue on screen; "Loading DSP-14…" until the container is drawn.
    inject(CommandRegistry).provide(
      computed(
        () =>
          this.work()?.commands() ?? {
            subject: { key: this.key(), title: null },
            loading: true,
            verbs: [],
          },
      ),
      inject(DestroyRef),
    );
  }

  /** The command menu's Recent: the issue shown goes first, and again with what each change made of it (its title, its status). */
  protected remember(issue: Issue): void {
    this.shownIssue = issue;
    const { key, title, status } = issue;
    const { name, color, category } = status;
    rememberIssue(this.session.person()?.id, { key, title, status: { name, color, category } });
  }

  /** Deleted again by a restore's Undo: out of Recent, where the live page had put it back. */
  protected forget(key: string): void {
    forgetIssue(this.session.person()?.id, key);
  }

  /** Deleted from this page (deleted issues design, "Delete on the issue page"): out of Recent, the issue list, then the toast with Undo, which the root service runs since this page is gone by then. */
  protected async leave(key: string): Promise<void> {
    forgetIssue(this.session.person()?.id, key);
    const project = this.shownIssue?.projectKey ?? key.slice(0, key.lastIndexOf('-'));
    const left = await this.router.navigate(['/projects', project, 'issues']);
    if (!left) return;
    const shownOn = this.router.url;
    const undo = this.deletedIssues;
    this.toasts.show($localize`${key}:key: deleted.`, 'done', undefined, {
      label: $localize`Undo`,
      run: () => void undo.undoDelete(key, shownOn),
    });
  }

  private sheetWidth(): number {
    return this.host.closest('main')?.getBoundingClientRect().width ?? 0;
  }

  /** The marked link of `key` on the page, outside the pane. */
  private link(key: string): HTMLElement | null {
    const all = this.host.querySelectorAll<HTMLElement>(`a[data-peek="${CSS.escape(key)}"]`);
    return [...all].find((each) => !each.closest('[data-key-holder]')) ?? null;
  }

  /** The walk's order: the marked links of the opener's list (`data-peek-list`) as drawn; a key in Activity has no list and does not walk. */
  private freeze(link: HTMLElement): void {
    const list = link.closest('[data-peek-list]');
    this.order.set(
      list
        ? [...list.querySelectorAll<HTMLElement>('a[data-peek]')].map(
            (each) => each.dataset['peek'] ?? '',
          )
        : [],
    );
  }

  /** The opening link is where focus goes back to; after a reload or a pasted address it is looked for again on each render until the page draws it (its links, an epic's issues and Delivered by come with their own reads), and its list gives the walk's order (review 5, point 3). */
  private findOrigin(key: string): void {
    if (this.peek() !== key) return;
    const link = this.origin()?.dataset['peek'] === key ? this.origin() : this.link(key);
    if (!link) return;
    if (link !== this.origin()) this.origin.set(link);
    if (this.order().length === 0) this.freeze(link);
  }

  /** J and K walk the opener's list while the pane is open, with focus on a marked link or in the pane; Escape on the link closes it (design, "Keyboard"). */
  protected previewKeys(event: KeyboardEvent): void {
    const peek = this.peek();
    const target = event.target as Element | null;
    if (
      !peek ||
      !target?.closest?.('a[data-peek], app-issue-preview') ||
      !this.host.contains(target)
    )
      return;
    const step = walkKey(event, this.dialogs.openDialogs.length);
    if (step !== 0) {
      event.preventDefault();
      void this.walk(peek, step);
    } else if (event.key === 'Escape' && target.matches('a[data-peek]')) {
      event.preventDefault();
      void this.gesture.close();
    }
  }

  private async walk(from: string, step: 1 | -1): Promise<void> {
    const at = this.order().indexOf(from);
    if (at < 0) return;
    const next = this.order()[at + step];
    if (next === undefined) {
      announcePolitely(
        this.injector,
        step === 1
          ? $localize`${from}:key: is the last issue here.`
          : $localize`${from}:key: is the first issue here.`,
      );
      return;
    }
    const onLink = !!(document.activeElement as Element | null)?.matches?.('a[data-peek]');
    await this.gesture.walk(next);
    afterNextRender(
      () => {
        const link = this.link(next);
        if (link) this.origin.set(link);
        if (link && onLink) link.focus();
      },
      { injector: this.injector },
    );
  }

  /** The pane changed something (a link removed, a parent set, a status moved): the page reads its issue and links again, quietly (plan call 13). */
  protected paneChanged(): Promise<void> | undefined {
    return this.work()?.readAgain();
  }

  /** A pane that changed something closed (a delete in it sends no change of its own): read again once more. When its link went with that read (the previewed issue deleted) and focus with it, focus goes down the views' chain: the next link of its list as drawn, then the list's heading, then the page's h1, never the body (review 5). */
  protected async paneClosed(changed: boolean): Promise<void> {
    if (!changed) return;
    const { origin, order } = this.peek()
      ? { origin: this.origin(), order: this.order() }
      : this.left;
    const key = origin?.dataset['peek'];
    const heading = origin && listHeading(origin);
    await this.paneChanged();
    await new Promise<void>((done) => afterNextRender(done, { injector: this.injector }));
    const at = document.activeElement;
    if (this.peek() || origin?.isConnected || (at && at !== document.body)) return;
    const from = key ? order.indexOf(key) : -1;
    const next = [...order.slice(from + 1), ...order.slice(0, Math.max(0, from)).reverse()]
      .map((each) => this.link(each))
      .find((each) => !!each);
    if (next) next.focus();
    else if (heading?.isConnected) focusHeading(heading, () => heading);
    else focusHeading(this.host.querySelector<HTMLElement>('app-page') ?? this.host);
  }

  protected closePane(): void {
    void this.gesture.close();
  }

  /** The window narrowed under 900 px with the pane open: it closes by the close rule. */
  protected resized(): void {
    if (!this.peek()) return;
    if (narrowWindow()) void this.gesture.close();
    else this.paneWidth.set(fitWidth(storedWidth(this.session.person()?.id), this.sheetWidth()));
  }

  /** A plain click on a comment's time (plan decision 25): the address names the comment. */
  protected writeLink(id: string): void {
    this.location.replaceState(`/issues/${encodeURIComponent(this.key())}#comment-${id}`);
  }
}
