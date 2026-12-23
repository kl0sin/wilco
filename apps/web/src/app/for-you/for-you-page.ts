import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterEveryRender,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { IssueHints } from '../commands/issue-hints';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationStart, Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import type { ForYou, ForYouItem, ForYouWork, Issue } from '@wilco/contracts';
import { opensOnKey } from '../commands/page-keys';
import {
  PANE_WIDTH,
  PreviewGesture,
  SHEET_FOR_RESERVE,
  fitWidth,
  narrowWindow,
  paneTop,
  storedWidth,
  walkKey,
} from '../commands/preview-gesture';
import { IssuePreview } from '../issues/issue-preview';
import { ForYouProbe } from '../session/for-you-probe';
import { ForYouVisit } from '../session/for-you-visit';
import {
  actedLine,
  followSaid,
  followedLine,
  forYouWords,
  releaseWords,
} from '../session/for-you-words';
import { ideasPlaceWords, ideasPlaces } from '../session/ideas-places';
import { ForYouClient } from '../session/for-you.client';
import { SessionStore } from '../session/session.store';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { ToastService } from '../toasts/toast.service';
import { Retry } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ComingStrip } from './coming-strip';
import { ForYouDesk, walkOrder } from './for-you-desk';
import { ProjectsStore } from '../projects/projects.store';
import { Face } from '../ui/atoms/face';
import { ProjectTile } from '../ui/atoms/project-tile';
import { EmptyState } from '../ui/molecules/empty-state';

const NO_WORK: ForYouWork = { progress: [], next: [], waiting: [], blocked: [], done: [] };

/** Every row of a read, in no particular order. */
const itemsOf = (read: ForYou): ForYouItem[] => {
  const work = read.work ?? NO_WORK;
  return [
    ...read.needs,
    ...work.progress,
    ...work.next,
    ...work.waiting,
    ...work.blocked,
    ...work.done,
    ...read.follow,
  ];
};

/** A visit that began on a first look reads again from before any act, so a return shows what the first entry showed (the read's window starts at its horizon). */
const FIRST_LOOK = new Date(0).toISOString();
/** The address's key for the issue the pane shows (issue preview design, "The address"). */
const PEEK = 'peek';
/** What the pane stands under: the header and the since-line, so it covers neither. */
const PANE_UNDER = 'app-page-header, .since';

/**
 * For you (`/for-you`, the 2026-12-21 For you home design), its own route chunk: its host class is the chunk's marker for `scripts/initial-bundle.mjs`. One header in every state; under it, while the read is on its way, nothing until the app's busy delay and then the issue list's look of skeleton rows (the page state's delayed fade), or the failure with Try again (the sidebar's mark left as it was). Ready: the since-line ("Since your last look, …" or "This is your first look.") with the hint "J K move, ↵ opens", the strip of what is coming (under Needs you below 900 px) and the desk, one table of Needs you, my work in its groups and Moved on what you follow, each issue once, in the server's order, which stays for the visit: the desk is never read again while the page is shown. With no row in any group and nothing coming, the calm state: "Nothing needs you" alone. Once the whole read was drawn, the look is stamped with the read's own time, once per page entry, and the mark cleared. The visit (`ForYouVisit`) is kept for the app session: a return from an issue reads since its look, so Moved on what you follow stays, the rows keep the groups and places they were drawn in (new ones at the end of their group), and Show all stays pressed; a reload starts a new visit.
 *
 * The pane (plan delivery 2b): the page hosts the issue preview's pane exactly as the issue list does, unseeded (plan call 11). A plain click, Space or Alt-click on a row opens it (`?peek`), J and K walk the drawn order (`walkOrder`), Enter is the link's (the issue's page), Escape on a row or in the pane closes it by the preview's ladder; under 900 px there is no pane. Opening a row makes it quiet in place; an act in the pane turns its line into what the person did ("You commented at 09:41", "You sent it to Ready for QA at 09:42", "You changed it at 09:42"), kept for the visit; nothing moves, no toast, no read again; a status sent is said in the row's Status cell, the row staying in its group. Opening or closing the pane re-lays the desk, so the page scrolls by how far the clicked link moved (the scroll hold). R, on the page with the pane open, puts the caret in the pane's comment as "Write a comment" does; once that comment is posted focus goes to the pane's title, so J walks on.
 */
@Component({
  selector: 'app-for-you-page',
  imports: [
    Page,
    PageHeader,
    PageState,
    ForYouDesk,
    ComingStrip,
    RelativeTimePipe,
    KeyCap,
    IssuePreview,
    ButtonDirective,
    Icon,
    EmptyState,
    Face,
    ProjectTile,
    RouterLink,
  ],
  providers: [PreviewGesture],
  host: {
    class: 'wl-for-you',
    '(document:keydown)': 'keys($event); followKey($event); releaseKey($event)',
    '(window:resize)': 'resized()',
    '[style.--preview-at.px]': 'paneWidth()',
    '[style.--preview-top.px]': 'paneAt()',
  },
  template: `
    <app-page>
      <app-page-header [heading]="words.title" [lead]="words.lead" />
      @let state = retry.busy() ? 'failed' : shown();
      @switch (state) {
        @case ('loading') {
          <app-page-state look="framed" kind="loading" message="Loading For you…" i18n-message>
            <div class="wl-card skeleton">
              @for (width of skeleton; track $index) {
                <div class="sk-row">
                  <span class="wl-skeleton sk-head"></span>
                  <span class="wl-skeleton" [style.inline-size]="width"></span>
                </div>
              }
            </div>
          </app-page-state>
        }
        @case ('failed') {
          <app-page-state
            look="framed"
            kind="failed"
            [message]="words.failed"
            [busy]="retry.busy()"
            (retry)="tryAgain()"
          />
        }
        @case ('ready') {
          @let read = answer();
          @if (read && !clear()) {
            <div class="since" [class.paned]="!!peek()">
              @if (look(); as look) {
                <p class="showing" i18n>
                  Since your last look,
                  <time [attr.datetime]="look">{{ look | relativeTime }}</time>.
                </p>
              } @else {
                <p class="showing">{{ words.firstLook }}</p>
              }
              <!-- The issue list's hint: the keys say themselves to the eye; the rows and the pane carry their own names. -->
              <span class="hint" aria-hidden="true">
                <app-key-cap [key]="'J'" /><app-key-cap [key]="'K'" />
                <span i18n="key hint on For you">move,</span>
                <app-key-cap [key]="'↵'" />
                <span i18n="key hint on For you">opens</span>
              </span>
            </div>
            <!-- The strip and the desk keep clear of the docked pane together, and the pane starts on their top. -->
            <div class="desk wl-fade-in" data-pane-onto [class.reserve]="reserve()">
              @if (!narrow() && coming()) {
                <app-coming-strip [coming]="read.coming!" />
              }
              <app-for-you-desk
                [read]="read"
                [me]="me()"
                [peek]="peek()"
                [touched]="touched()"
                [said]="said()"
                [statusNow]="statusNow()"
                [showAll]="showAll()"
                [firstLook]="!look()"
                [narrow]="narrow()"
                [placeOf]="placeOfItem"
                (release)="releaseRow($event)"
                (showAllNext)="showAllNext()"
              />
            </div>
          } @else {
            <!-- All clear (empty-states take A): the person's own face on the stage, the rings and the people, no pulses (nothing goes out), and the way to their projects. -->
            <app-empty-state
              fill
              scene="calm"
              class="calm"
              heading="Nothing needs you"
              i18n-heading
              lead="Mentions, reviews and issues given to you show here."
              i18n-lead
            >
              @if (person(); as me) {
                <app-face art [person]="me" [size]="40" decorative />
              }
              @if (projects().length > 0) {
                <div ways class="mine">
                  <h3 class="mine-h" i18n>Your projects</h3>
                  <ul>
                    @for (project of projects(); track project.id) {
                      <li>
                        <a [routerLink]="['/projects', project.key]"
                          ><app-project-tile [project]="project" [size]="24" />{{ project.name }}</a
                        >
                      </li>
                    }
                  </ul>
                </div>
              }
            </app-empty-state>
          }
        }
      }
      <!-- The issue preview's pane, after the rows, as the issue list hosts it (issue preview design, "The pane"): its chunk asked for once the page is idle, drawn when an issue is previewed and kept, so it runs its own close. -->
      @defer (when peek(); prefetch on idle) {
        <app-issue-preview
          [key]="peek()"
          [frame]="'pane'"
          [walk]="walkable()"
          [idea]="peekIsIdea()"
          [origin]="origin()"
          [under]="under"
          (shown)="drew($event)"
          (changed)="patch($event)"
          (commented)="commented($event)"
          (followed)="followed($event.key, $event.following)"
          (released)="released($event.key, $event.released)"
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
    :host {
      display: block;
    }
    .since {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-4) var(--space-16);
      margin: calc(var(--space-12) * -1) 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .showing {
      margin: 0;
    }
    .hint {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      color: var(--text3);
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    /* With the pane open only its own hint shows ("J K walk"): this one fades, nothing moves. */
    .paned .hint {
      opacity: 0;
    }
    .hint app-key-cap + span {
      margin-inline-end: var(--space-6);
    }
    @media (hover: none) {
      .hint {
        display: none;
      }
    }
    /* While the pane is open the strip and the desk end a gap short of it (none on a sheet under 700, where the pane lies over the rows), as the issue list's card. */
    .desk.reserve {
      margin-inline-end: calc(var(--preview-at) - var(--sheet-pad) + var(--space-24));
    }
    .desk > app-coming-strip {
      margin-block-end: var(--space-24);
    }
    .mine-h {
      margin: 0 0 var(--space-4);
      color: var(--text3);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-regular);
    }
    .mine ul {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--space-8) var(--space-20);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .mine a {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      color: var(--text);
      font-weight: var(--fw-semibold);
      text-decoration: none;
    }
    @media (hover: hover) {
      .mine a:hover {
        text-decoration: underline;
        text-underline-offset: var(--link-offset);
      }
    }
    .skeleton {
      display: grid;
      gap: var(--space-20);
      padding: var(--space-20);
    }
    .sk-row {
      display: grid;
      gap: var(--space-8);
    }
    .sk-row .wl-skeleton {
      block-size: var(--space-10);
    }
    .sk-head {
      inline-size: 40%;
    }
    /* The pane's empty surface while its chunk is on its way, as the issue list's: docked as the pane will be, with its Close. */
    .pane-waiting {
      --preview-edge: inset 1px 0 0 var(--hairline);
      position: fixed;
      z-index: var(--z-sticky);
      inset-block: var(--preview-top, var(--sheet-inset)) var(--sheet-inset);
      inset-inline-end: var(--sheet-inset);
      inline-size: var(--preview-at);
      display: flex;
      justify-content: flex-end;
      align-items: flex-start;
      box-sizing: border-box;
      padding: var(--space-10);
      border-radius: 0 0 var(--radius-sheet) 0;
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
export class ForYouPage {
  private readonly client = inject(ForYouClient);
  private readonly visit = inject(ForYouVisit);
  private readonly probe = inject(ForYouProbe);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly gesture = inject(PreviewGesture);
  private readonly dialogs = inject(Dialog);
  private readonly now = inject(NOW);
  private readonly toasts = inject(ToastService);
  /** What the person did on a row during the visit, by key, said in place of its reason. */
  protected readonly said = signal<ReadonlyMap<string, string>>(new Map());
  /** The rows whose follow toggle is on its way. */
  private readonly following = new Set<string>();
  /** The rows whose release is on its way. */
  private readonly releasing = new Set<string>();
  /** The rows released during the visit, and whether they were not opened before it, for Undo. */
  private readonly unopened = new Map<string, boolean>();
  /** The pane's frame, once drawn: X on a row with the pane open is its issue's, released by the frame itself. */
  private readonly preview = viewChild(IssuePreview);
  private readonly session = inject(SessionStore);
  private readonly projectList = inject(ProjectsStore);
  protected readonly person = this.session.person;
  /** The all-clear stage's way on: up to four of the person's projects, as the shell's list has them (Ideas boards and archived ones left out). */
  protected readonly projects = computed(() =>
    (this.projectList.projects() ?? [])
      .filter((project) => project.kind !== 'ideas' && project.archivedAt === null)
      .slice(0, 4),
  );
  /** An idea's place, named when the person reads more than one Ideas (Ideas per project design, "For you"). */
  protected readonly placeOfItem = (item: ForYouItem): string | null =>
    item.issue.kind === 'idea'
      ? ideasPlaceWords(ideasPlaces(this.session), item.issue.projectKey)
      : null;
  protected readonly me = computed(() => this.person()?.id ?? '');
  protected readonly words = forYouWords;
  protected readonly retry = new Retry();
  protected readonly state = signal<'loading' | 'failed' | 'ready'>('loading');
  protected readonly answer = signal<ForYou | null>(null);
  /** Something is coming for the person's open work: the strip has a fact. */
  protected readonly coming = computed(() => {
    const coming = this.answer()?.coming;
    return !!coming && coming.sprints.length + coming.releases.length + coming.requests.length > 0;
  });
  /** All clear: no row in any group and nothing coming. */
  protected readonly clear = computed(() => {
    const read = this.answer();
    return this.state() === 'ready' && !!read && itemsOf(read).length === 0 && !this.coming();
  });
  /** A phone (under 900 px, where the app has no pane): the strip stands under Needs you. */
  protected readonly narrow = signal(narrowWindow());
  /** "Show all your next work" was pressed during the visit. */
  protected readonly showAll = signal(false);
  /** The status the pane last saved on a row, by key: its Status cell says it in place. */
  protected readonly statusNow = signal<ReadonlyMap<string, { name: string; color: string }>>(
    new Map(),
  );
  /** The page's state as drawn: all clear waits in the loading state until the person's projects are known (or failed), so the stage comes once, with its ways, and nothing under it moves. */
  protected readonly shown = computed(() =>
    this.clear() && this.projectList.projects() === null && !this.projectList.failed()
      ? 'loading'
      : this.state(),
  );
  /** The visit's look: the one the first entry of this app session found (null: a first look). */
  protected readonly look = signal<string | null>(null);
  protected readonly skeleton = ['72%', '58%', '66%', '48%'];
  /** The look is stamped once per page entry. */
  private stamped = false;

  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });
  /** The issue the pane shows (`?peek`); none below 900 px, where a row leads to the page. */
  protected readonly peek = computed(() => this.params().get(PEEK));
  /** The walk's order: the desk's rows as drawn, which stay for the visit. */
  private readonly order = computed(() => {
    const read = this.answer();
    return read ? walkOrder(read, this.showAll()) : [];
  });
  protected readonly walkable = computed(() => {
    const peek = this.peek();
    return peek !== null && this.order().includes(peek);
  });
  protected readonly peekIsIdea = computed(() => this.item(this.peek())?.issue.kind === 'idea');
  /** The rows opened or acted on during the visit, each with the line of the person's last act. */
  protected readonly touched = signal<ReadonlyMap<string, string | null>>(new Map());
  /** The row focus goes back to: the one that opened the pane, or the one a walk moved to. */
  protected readonly origin = signal<HTMLElement | null>(null);
  protected readonly reserve = signal(false);
  protected readonly paneWidth = signal<number>(PANE_WIDTH.start);
  protected readonly paneAt = signal<number | null>(null);
  protected readonly under = PANE_UNDER;
  /** Each issue's status as the pane last drew it before an act (its first drawing since the pane came to it, then each confirmed save), to tell a status sent from another change: someone else's move since the read is not the person's. */
  private readonly drawn = new Map<string, string>();
  /** The keys the pane just came to: their next drawing is the server's answer, before any save of this opening redraws it. */
  private readonly arriving = new Set<string>();
  /** The key whose comment R opened: once it is posted, focus goes to the pane's title. */
  private replying: string | null = null;
  /** The link a gesture opened the pane from (a table row's or the strip's), for the scroll hold. */
  private clicked: HTMLElement | null = null;
  /** The key the pane showed at the last change of the address. */
  private shownPeek: string | null = null;
  /** Where the row stood when the person left For you with its issue open in the pane or on its own page, on Back to this entry only (findOrigin). */
  private left: { key: string; top: number } | null = null;
  /** R pressed before the pane drew its comment row (its Activity comes after the header, later on a busy machine): the key and where focus stood, so the row's first drawing answers it, unless the pane walked on or focus moved meanwhile. */
  private pendingReply: { key: string; from: Element | null } | null = null;
  /** Room at the page's end for the scroll hold, in px, while the pane is open. */
  private room = 0;

  constructor() {
    // What these rows say of each issue, for its skeleton (`IssueHints`).
    const hints = inject(IssueHints);
    effect(() => {
      const read = this.answer();
      if (read) hints.note(itemsOf(read).map((item) => item.issue));
    });
    void this.load();
    // The all-clear stage offers the person's projects: the shell's list, asked for once if no page has yet.
    effect(() => {
      if (this.clear()) untracked(() => void this.projectList.ensure());
    });
    // The pane (issue preview design, "The address"): below 900 px a ?peek goes to the issue's page with For you under it; otherwise the row it opens turns quiet, the card keeps clear of the pane, and focus goes back to the row on close.
    effect(() => {
      const peek = this.peek();
      const order = this.order();
      untracked(() => {
        const was = this.shownPeek;
        this.shownPeek = peek;
        if (peek && narrowWindow()) {
          void this.gesture.narrowed(peek);
          return;
        }
        // Opening or closing the pane re-lays the desk: the link it was opened from, or the row of the key that was open, stays under the hand.
        const clicked = this.clicked;
        this.clicked = null;
        if (!peek && was) {
          this.holdAt(this.row(was));
          history.scrollRestoration = 'auto';
        } else if (peek && !was) this.holdAt(clicked);
        if (!peek) {
          this.reserve.set(false);
          // Back to For you left for a row's issue page (Enter, or a tap): once the rows are drawn, the row stands where it stood, focused.
          const left = this.left;
          if (left && order.includes(left.key))
            afterNextRender(() => this.findOrigin(left.key), { injector: this.injector });
          return;
        }
        this.arriving.add(peek);
        if (order.includes(peek)) this.touch(peek);
        this.fit();
        afterNextRender(() => this.findOrigin(peek), { injector: this.injector });
      });
    });
    const remove = this.gesture.install(
      this.host,
      () => this.peek(),
      (link) => {
        this.clicked = link;
        this.origin.set(link);
        // Closing goes back in the history to this entry: the hold keeps the row, not the browser's own restoring of the scroll from before the pane, which the re-lay makes wrong.
        if (this.peek() === null) history.scrollRestoration = 'manual';
      },
    );
    // Leaving For you for another page with the pane open, or for a row's issue page (Enter, or a tap; below 900 px the pane's ?peek goes there too): where that row stands, so Back puts it there again (findOrigin) rather than where focusing it would scroll it (review-foryou minor 6; review-phone, Enter and Back). Every entry takes the place; any way in but Back drops it.
    const router = inject(Router);
    const left = this.visit.takeLeft();
    if (router.currentNavigation()?.trigger === 'popstate') this.left = left;
    const leaving = router.events.subscribe((event) => {
      if (!(event instanceof NavigationStart)) return;
      const path = (url: string) => url.split(/[?#]/)[0];
      if (path(event.url) === path(router.url)) return;
      const opened = /^\/issues\/([^/?#]+)/.exec(event.url)?.[1];
      const key =
        this.shownPeek && !narrowWindow()
          ? this.shownPeek
          : opened
            ? decodeURIComponent(opened)
            : null;
      const row = key === null ? null : this.row(key);
      if (key !== null && row) this.visit.leave(key, row.getBoundingClientRect().top);
    });
    inject(DestroyRef).onDestroy(() => {
      leaving.unsubscribe();
      remove();
      // Leaving with the pane open: the browser restores the scroll of the pages after this one again.
      history.scrollRestoration = 'auto';
    });
    afterEveryRender(() => this.replyWhenDrawn(), { injector: this.injector });
  }

  private async load(): Promise<void> {
    const held = this.visit.since();
    const result = await this.client.read(
      held === undefined ? undefined : (held ?? FIRST_LOOK),
      this.visit.began(),
    );
    if (!result.ok) {
      this.state.set('failed');
      return;
    }
    this.visit.remember(result.data.look, result.data.readAt);
    this.look.set(this.visit.since() ?? null);
    this.touched.set(new Map(this.visit.touched()));
    this.showAll.set(this.visit.showAll());
    const work = result.data.work ?? NO_WORK;
    const { needs, follow, ...kept } = this.visit.keep({
      needs: result.data.needs,
      follow: result.data.follow,
      ...work,
    });
    this.answer.set({ ...result.data, needs, follow, work: kept });
    this.state.set('ready');
    if (this.stamped) return;
    this.stamped = true;
    // The whole read is on the screen: the look takes the read's own time, then the mark goes.
    afterNextRender(
      () => void this.client.look(result.data.readAt).then(() => this.probe.cleared()),
      { injector: this.injector },
    );
  }

  /** F (For you design, "Keyboard"): Follow or Stop following the issue of the focused row, outside every field, menu and dialog; the row says so in place and the toast offers Undo. (With the pane, the open issue's F is the pane's own.) */
  protected followKey(event: KeyboardEvent): void {
    const row = (event.target as Element | null)?.closest?.('tr[data-for-you]');
    // With the pane open, F is the open issue's; else the focused row's.
    const key = this.peek() ?? row?.getAttribute('data-for-you');
    if (!key || !opensOnKey(event, this.dialogs.openDialogs.length, 'f', this.host)) return;
    event.preventDefault();
    void this.toggleFollow(key);
  }

  private async toggleFollow(key: string): Promise<void> {
    if (this.following.has(key)) return;
    this.following.add(key);
    try {
      const now = await this.client.readFollow(key);
      const done = now.ok ? await this.client.toggleFollow(key, now.data) : { ok: false as const };
      if (!done.ok) {
        this.toasts.show(this.words.notChanged);
        return;
      }
      this.followed(key, done.after.following);
      this.toasts.show(followSaid(key, done.after.following), 'done', undefined, {
        label: this.words.undo,
        run: () => void this.followBack(key, done.undo),
      });
    } finally {
      this.following.delete(key);
    }
  }

  /** The toast's Undo: the old choice put back and the row's reason with it; focus back on the row, never the body. */
  private async followBack(key: string, state: 'follow' | 'stop' | 'default'): Promise<void> {
    const result = await this.client.follow(key, state);
    if (result.ok) {
      this.said.update((said) => {
        const next = new Map(said);
        next.delete(key);
        return next;
      });
      this.toasts.show(followSaid(key, result.data.following), 'done');
    } else this.toasts.show(this.words.notChanged);
    afterNextRender(() => this.row(key)?.focus(), { injector: this.injector });
  }

  /** The row of `key` says the person followed or stopped following it, in place (from F here, and from the pane's own toggle). */
  followed(key: string, following: boolean): void {
    this.said.update((said) => new Map(said).set(key, followedLine(following)));
  }

  /** X (For you design, "Keyboard"): Nothing to answer on the open issue in the pane, else the focused row, outside every field, menu and dialog, only where a mention of the person waits; otherwise nothing happens. (With focus in the pane, X is the pane's own.) */
  protected releaseKey(event: KeyboardEvent): void {
    const row = (event.target as Element | null)?.closest?.('tr[data-for-you]');
    const key = this.peek() ?? row?.getAttribute('data-for-you');
    if (!key || !this.waitsOn(key)) return;
    if (!opensOnKey(event, this.dialogs.openDialogs.length, 'x', this.host)) return;
    event.preventDefault();
    void this.releaseRow(key);
  }

  /** A mention waits on the person on the row of `key`, and they have not acted on it during the visit. */
  private waitsOn(key: string): boolean {
    return !!this.item(key)?.waits && (this.touched().get(key) ?? null) === null;
  }

  /** Nothing to answer on a row (X, or its button): with the pane open on it, the frame releases it (its comment's button and toast are its own); else here, with the toast and Undo. The row says so in place; focus never on the body. */
  protected async releaseRow(key: string): Promise<void> {
    if (this.releasing.has(key) || !this.waitsOn(key)) return;
    if (key === this.peek() && this.preview()?.release()) return;
    this.releasing.add(key);
    try {
      const done = await this.client.release(key);
      if (!done.ok) {
        // Already answered elsewhere: nothing waits, and nothing failed.
        if (done.error.code !== 'nothing_waits') this.toasts.show(this.words.notChanged);
        return;
      }
      this.released(key, true);
      this.focusRow(key);
      this.toasts.show(releaseWords.toast(key), 'done', undefined, {
        label: this.words.undo,
        run: () => void this.releaseBack(key, done.data.previous),
      });
    } finally {
      this.releasing.delete(key);
    }
  }

  /** The toast's Undo: the mention waits again, the row's reason back; focus on the row. */
  private async releaseBack(key: string, previous: string | null): Promise<void> {
    const result = await this.client.undoRelease(key, previous);
    if (result.ok) this.released(key, false);
    else this.toasts.show(this.words.notChanged);
    // As F's Undo: focus on the row, never the body or the toast that leaves.
    afterNextRender(() => this.row(key)?.focus(), { injector: this.injector });
  }

  /** The row of `key` says the person said there was nothing to answer, in place (here, or in the pane), or waits again after Undo. */
  protected released(key: string, released: boolean): void {
    if (!this.item(key)) return;
    if (released) {
      this.unopened.set(key, !this.touched().has(key));
      this.touch(key, releaseWords.line(this.clock()));
      return;
    }
    // Undo puts the row back as it was: opened during the visit or not.
    if (this.unopened.get(key)) this.visit.forget(key);
    else this.visit.touch(key, null);
    this.unopened.delete(key);
    this.touched.set(new Map(this.visit.touched()));
  }

  /** After the row's button left: focus on the row's link when it fell to the body. */
  private focusRow(key: string): void {
    afterNextRender(
      () => {
        const at = document.activeElement;
        if (at && at !== document.body && at.isConnected) return;
        this.row(key)?.focus();
      },
      { injector: this.injector },
    );
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.load());
  }

  private item(key: string | null) {
    const read = this.answer();
    return key === null || !read ? undefined : itemsOf(read).find((each) => each.issue.key === key);
  }

  /** Show all your next work: kept for the visit. */
  protected showAllNext(): void {
    this.visit.showAllNext();
    this.showAll.set(true);
  }

  /** The scroll hold (2026-12-21 For you home design, "The pane open"): `link`'s top now, before the pane re-lays the page, and after the render the page scrolls by how far it moved; focus stays where it is. Where the page's end would stop the scroll short (a page the window holds whole), the page keeps room at its end while the scroll stands on it, and none once the pane closes where it was. */
  private holdAt(link: HTMLElement | null): void {
    if (!link?.isConnected) {
      if (!this.peek()) this.roomAtEnd(0);
      return;
    }
    const before = link.getBoundingClientRect().top;
    afterNextRender(() => this.keepAt(link, before), { injector: this.injector });
  }

  /** Scrolls the page so that `link`'s top is `before` px from the window's top again, with the room at the page's end that the scroll needs. */
  private keepAt(link: HTMLElement, before: number): void {
    if (!link.isConnected) return;
    const moved = link.getBoundingClientRect().top - before;
    const page = document.documentElement;
    // Room enough for any scroll first: the page's height is then its content's plus the room, never the window's.
    const ample = this.room + page.clientHeight + Math.abs(moved);
    this.roomAtEnd(ample);
    if (moved !== 0) window.scrollBy(0, moved);
    // Then only the room the scroll stands on; at the page's top, none.
    const need = window.scrollY + page.clientHeight - (page.scrollHeight - ample);
    this.roomAtEnd(window.scrollY > 0 && need > 1 ? Math.ceil(need) : 0);
  }

  private roomAtEnd(px: number): void {
    this.room = Math.max(0, px);
    this.host.style.paddingBlockEnd = this.room ? `${this.room}px` : '';
  }

  /** A row opened during the visit, with the line of the person's act on it when there is one. */
  private touch(key: string, line?: string): void {
    this.visit.touch(key, line);
    this.touched.set(new Map(this.visit.touched()));
  }

  /** The time of an act just made, as the row says it ("09:41"). */
  private clock(): string {
    const now = this.now();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  /** A change the pane's save answered (For you design, "What an act in the pane does to the row"): the row of the issue it carries says "You sent it to …" when its status is another than the one the row last showed, else "You changed it at …". */
  protected patch(issue: Issue): void {
    const item = this.item(issue.key);
    if (!item) return;
    const was = this.drawn.get(issue.key) ?? item.issue.status.name;
    this.drawn.set(issue.key, issue.status.name);
    // The row's Status cell says the status in place: it stays in its group for the visit.
    const shown = this.statusNow().get(issue.key)?.name ?? item.issue.status.name;
    if (issue.status.name !== shown)
      this.statusNow.update((now) =>
        new Map(now).set(issue.key, { name: issue.status.name, color: issue.status.color }),
      );
    const time = this.clock();
    this.touch(
      issue.key,
      actedLine(
        issue.status.name === was
          ? { kind: 'changed', time }
          : { kind: 'sent', time, status: issue.status.name },
      ),
    );
  }

  /** The pane drew an issue: the first drawing since it came to the key is what the person saw before acting (later ones are a save's own, drawn before its answer). */
  protected drew(issue: Issue): void {
    if (this.arriving.delete(issue.key)) this.drawn.set(issue.key, issue.status.name);
  }

  /** A comment posted in the pane: its row says "You commented at …"; one R opened puts focus on the pane's title. */
  protected commented(key: string): void {
    if (this.item(key)) this.touch(key, actedLine({ kind: 'commented', time: this.clock() }));
    if (this.replying !== key) return;
    this.replying = null;
    afterNextRender(
      () => {
        const title = this.host.querySelector<HTMLElement>(
          'app-issue-preview app-issue-title .title',
        );
        if (!title) return;
        if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
        title.focus();
      },
      { injector: this.injector },
    );
  }

  /** J and K walk while the pane is open, with focus on a row or in the pane; Escape on a row closes it; R on the page answers in the pane (For you design, "Keyboard"). */
  protected keys(event: KeyboardEvent): void {
    const peek = this.peek();
    const target = event.target as Element | null;
    if (!peek) return;
    if (opensOnKey(event, this.dialogs.openDialogs.length, 'r', this.host)) {
      event.preventDefault();
      this.reply(peek);
      return;
    }
    if (!target?.closest?.('a[data-peek], app-issue-preview') || !this.host.contains(target))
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

  /** R: the pane's "Write a comment", as the Comment verb opens it; an open composer takes the caret. Pressed before the pane drew its comment row, it waits for it (`pendingReply`); nothing while the pane offers no comment. */
  private reply(key: string): void {
    const composer = this.host.querySelector('app-issue-preview app-comment-composer');
    const write = composer?.querySelector<HTMLElement>('button.write');
    const field = composer?.querySelector<HTMLElement>('[contenteditable="true"], textarea');
    if (!write && !field) {
      // No row yet: kept for its drawing. A row without Write a comment (a Viewer, an archived project) answers no R.
      if (!composer) this.pendingReply = { key, from: document.activeElement };
      return;
    }
    this.replying = key;
    if (write) write.click();
    else field?.focus();
  }

  /** A kept R, once the pane's comment row is drawn: answered out of this render, since Write a comment draws its field with a render of its own. */
  private replyWhenDrawn(): void {
    const pending = this.pendingReply;
    if (!pending) return;
    if (pending.key !== this.peek() || document.activeElement !== pending.from) {
      this.pendingReply = null;
      return;
    }
    if (!this.host.querySelector('app-issue-preview app-comment-composer')) return;
    this.pendingReply = null;
    queueMicrotask(() => this.reply(pending.key));
  }

  /** The next or previous row of the drawn order, focus on it (the pane is unseeded, so focus left in it could fall to the body while it loads); at an edge, said. */
  private async walk(from: string, step: 1 | -1): Promise<void> {
    const at = this.order().indexOf(from);
    // The pane on an issue that is not a row (a pasted address, a row gone): no walk, as the issue list's.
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
    await this.gesture.walk(next);
    afterNextRender(
      () => {
        const row = this.row(next);
        if (!row) return;
        this.origin.set(row);
        row.focus();
      },
      { injector: this.injector },
    );
  }

  /** The table row's link of `key`, never the strip's, which links some of the same keys. */
  private row(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(
      `tr[data-for-you="${CSS.escape(key)}"] a[data-peek]`,
    );
  }

  /** The open row is where focus goes back to; opened by a reload, a pasted address or Back, focus goes there now. Back to For you left with the pane open, or for the row's issue page, puts the row where it stood in the window. */
  private findOrigin(key: string): void {
    const row = this.row(key);
    if (!row) return;
    this.origin.set(row);
    const at = document.activeElement;
    // The page's heading holds the focus the app gave it after the move (app.ts) while the rows were on their way: the row takes it from there.
    if (at && at !== document.body && at !== this.host.querySelector('h1')) return;
    const left = this.left;
    this.left = null;
    if (left?.key !== key) return row.focus();
    row.focus({ preventScroll: true });
    this.keepAt(row, left.top);
  }

  protected closePane(): void {
    void this.gesture.close();
  }

  /** The window narrowed under 900 px with the pane open: it closes by the close rule; the card's clearance follows the sheet. */
  protected resized(): void {
    this.narrow.set(narrowWindow());
    if (!this.peek()) return;
    if (narrowWindow()) void this.gesture.close();
    else this.fit();
  }

  private fit(): void {
    const sheet = this.host.closest('main');
    const width = sheet?.getBoundingClientRect().width ?? 0;
    this.reserve.set(width >= SHEET_FOR_RESERVE);
    this.paneWidth.set(fitWidth(storedWidth(this.person()?.id), width));
    this.paneAt.set(paneTop(sheet, PANE_UNDER));
  }
}
