import { Dialog } from '@angular/cdk/dialog';
import {
  ApplicationRef,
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
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ideaMatches, type BoardField, type IdeaFilters, type Issue } from '@wilco/contracts';
import type { Refusal } from '../api/api-client';
import { CommandRegistry, type CommandVerb } from '../commands/command-registry';
import { opensOnKey } from '../commands/page-keys';
import { PreviewGesture, narrowWindow, paneTop, walkKey } from '../commands/preview-gesture';
import { IssuePreview } from '../issues/issue-preview';
import { announcePolitely } from '../ui/atoms/announce';
import { FOOT_LINES } from '../session/for-you.client';
import { ToastService } from '../toasts/toast.service';
import { nextFor, nextForYouVerb, nothingElse } from '../session/for-you-words';
import { ForYouClient } from '../session/for-you.client';
import { ADDER, IdeasStart, ideasOfProject, ideasPlaces, parentOf } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { ProjectsStore } from '../projects/projects.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { LinkDirective } from '../ui/atoms/link';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader, TitleCrumb } from '../ui/molecules/page-header';
import { ViewCrumb, ViewLine, viewTitle, type OpenView } from '../issues/view-line';
import { VIEW_WORDS } from '../issues/view-words';
import { ViewsStore } from '../issues/views.store';
import { PageState } from '../ui/molecules/page-state';
import { Segmented } from '../ui/molecules/segmented';
import { Briefing } from './briefing';
import { sectionNameOf } from './briefing-sections';
import { IdeaActs } from './idea-acts';
import { IdeaAdder, type JustPut, type NewIdea } from './idea-adder';
import {
  filterParams,
  hasFilters,
  ideaGone,
  ideaGoneSentence,
  ideaViewQuery,
  readFilters,
  showingSentence,
  withoutIdeaGone,
} from './idea-filters';
import { IdeaGroups } from './idea-groups';
import { IdeaOpen, type IdeaFrom } from './idea-open';
import { IdeasFilterBar, type IdeaFilterChange } from './ideas-filter-bar';
import { IdeasShowing } from './ideas-showing';
import { IdeasStore } from './ideas.store';
import { IdeaViews, sameView } from './idea-views';
import { ViewMenus } from './view-menus';
import { LiveUpdates } from '../live/live-updates';

/** What a refused start says. */
function startRefusal(code: string): string {
  if (code === 'ideas_board_exists')
    return $localize`There is an Ideas board already. Reload the page to open it.`;
  if (code === 'project_key_taken')
    return $localize`Another project already uses the key IDEA. Start the board from New project with the Ideas template and another key.`;
  return $localize`The board could not be started. Try again.`;
}

/** What a refused idea says under the adder; its text stays. */
function addRefusal(error: Refusal): string {
  if (error.code === 'forbidden')
    return $localize`Only people on the board put ideas in. Anyone on it can add you.`;
  if (error.code === 'project_archived')
    return $localize`The Ideas board is archived: nothing can be put in until it is unarchived.`;
  if (error.code === 'offline')
    return $localize`The idea was not put in: there is no connection. Try again.`;
  return $localize`The idea was not put in. Try again.`;
}

/** The row's inline padding and the shares its state zone and gutter take (idea-row.ts: 20; the zone 42 % between 340 and 420, the gutter 6 % between 32 and 64), for the pane's fit. */
const ROW = { pad: 20, zone: [0.42, 340, 420], gutter: [0.06, 32, 64] } as const;
const clamp = ([share, least, most]: readonly [number, number, number], of: number) =>
  Math.min(most, Math.max(least, share * of));

/** The width the issue preview's pane takes over the Ideas rows' state zone (issue preview design, "On the Ideas list"): its left edge in the middle of the gutter before the zone, its right edge the sheet's; null when that is under 420 or over 760, where the idea's page opens instead. `list` is the box the rows span (the list's card, or Briefing's panel, whose rows would span the same). */
export function ideaPaneWidth(
  list: { left: number; right: number },
  sheetRight: number,
): number | null {
  const inner = list.right - list.left - 2 * ROW.pad;
  const zoneLeft = list.right - ROW.pad - clamp(ROW.zone, inner);
  const width = Math.round(sheetRight - zoneLeft + clamp(ROW.gutter, inner) / 2);
  return fitted(width);
}

/** Briefing's reading column, its padding included (briefing.ts `--brief-width`), centred in its panel. */
const BRIEF_WIDTH = 800;

/** The pane's width beside Briefing (polish 2, point 1): it lies over the room right of the reading column only, never narrowing it, so the column keeps its measure and place and a clicked title holds still; that room up to 760, or null under 420, where the idea's page opens instead. `panel` is Briefing's tab panel. */
export function briefPaneWidth(
  panel: { left: number; right: number },
  sheetRight: number,
): number | null {
  const width = panel.right - panel.left;
  const column = panel.left + (width + Math.min(BRIEF_WIDTH, width)) / 2;
  return fitted(Math.min(Math.round(sheetRight - column), 760));
}

/** The pane fits from 420 to 760 px; otherwise the idea's page opens instead. */
const fitted = (width: number): number | null => (width >= 420 && width <= 760 ? width : null);

/** What the issue preview's pane stands under on the list and in Briefing (issue preview design, "The pane"): the header with its filter bar, Group, Sort and Columns, and the Showing line with the view's line. */
const PANE_UNDER = 'app-page-header, app-ideas-showing';

/**
 * The Ideas board's list (`/ideas`, ideas design, "The web: the list" and "The web: states"), its own route chunk: nothing of Ideas enters the initial bundle beyond the shell's share, and its host class is the chunk's marker for `scripts/initial-bundle.mjs`. One header in every state (its h1 stays the same element); then the board's state: loading (six skeleton rows in the list's card, which the rows then take, so nothing moves), no board (the start for the organisation's Owners and Admins), archived, failed (Try again, focused), empty, or the groups of rows (`app-idea-groups`), with the truncated line under it. Under the header, the filter bar (`app-ideas-filter-bar`) and the Showing line (`app-ideas-showing`, the not-on-board line on it) come with the page; the filters live in the address and are applied here to the one read (`ideaMatches`), nothing sent, so an emptied group is not drawn and nothing matching says so with Clear filters. For people on the board the card's first line is the adder, and New idea (the orange button with C), C on the page and the command menu's New idea put focus in it. The session already says whether there is a board, whether it is archived and whether the person is on it, so the page takes its form at once and the answer changes only the rows: nothing offered to a reader, no card for a person with no board. Back from an idea puts the scroll and the focused row back (`openIdea`).
 */
@Component({
  selector: 'app-ideas-page',
  host: {
    class: 'wl-ideas-page',
    '(document:keydown)': 'key($event)',
    '[style.--preview-at.px]': 'paneWidth()',
    '[style.--preview-top.px]': 'paneAt()',
  },
  providers: [
    IdeaActs,
    IdeaViews,
    PreviewGesture,
    // The rows' foot lines, read with the board by its own key (For you design, "The foot line on the work").
    { provide: FOOT_LINES, useFactory: () => inject(IdeasStore).lines },
  ],
  imports: [
    RouterLink,
    ButtonDirective,
    Icon,
    KeyCap,
    LinkDirective,
    IdeasShowing,
    Page,
    PageHeader,
    TitleCrumb,
    ViewLine,
    ViewCrumb,
    PageState,
    EmptyState,
    IdeaAdder,
    IdeaGroups,
    IdeasFilterBar,
    Segmented,
    Briefing,
    ViewMenus,
    IssuePreview,
  ],
  template: `
    @let board = store.board();
    @let state = store.state();
    @let form = shown();
    @if (state === 'missing') {
      <!-- A project the person cannot read, its Ideas included, is the app's "Project not found", as for a key that does not exist: the address stays and nothing names it (Ideas per project design, "Not found"). -->
      <app-page>
        <app-page-state
          kind="missing"
          heading="Project not found"
          i18n-heading
          message="There is no project with this key, or you cannot see it."
          i18n-message
        >
          <a action appLink routerLink="/" i18n>All projects</a>
        </app-page-state>
      </app-page>
    } @else {
      <app-page>
        <app-page-header [lead]="lead()" [class.waiting]="lead() === ''">
          @if (lead() === '') {
            <!-- A project's Ideas before the place is known: the lead's line kept, empty and with no hairline, so the header does not grow when the answer names it; the body draws nothing meanwhile. -->
            <p lead class="lead-room" aria-hidden="true">&nbsp;</p>
          }
          @if (viewOpen()) {
            <app-view-crumb appTitleCrumb [label]="viewWords.page('ideas')" [link]="listLink()" />
          }
          <h1 heading class="wl-page-title">{{ heading() }}</h1>
          @if (form === 'list') {
            <app-segmented
              actions
              label="Read as"
              i18n-label
              [options]="tabOptions"
              [value]="tab()"
              (valueChange)="switchTab($event)"
            />
          }
          @if (mayAdd()) {
            <button
              actions
              type="button"
              appButton="accent"
              size="md"
              class="new"
              [attr.aria-keyshortcuts]="'C'"
              (click)="focusAdder()"
            >
              <app-icon name="plus" /><ng-container i18n>New idea</ng-container
              ><app-key-cap bare [key]="'C'" />
            </button>
          }
          @if ((admin() && form !== 'none') || mayAdd()) {
            <!-- Settings and Members, one group: below 640 px it takes its own line, the first word on the page's gutter, as the backlog's controls wrap. -->
            <span actions class="links">
              @if (admin() && form !== 'none') {
                <a appButton="ghost" size="md" [routerLink]="settings()" i18n>Settings</a>
              }
              @if (mayAdd()) {
                <a appButton="ghost" size="md" [routerLink]="members()" i18n>Members</a>
              }
            </span>
          }
          @if (form === 'list') {
            <app-ideas-filter-bar
              ngProjectAs="[filters]"
              [filters]="filters()"
              [board]="board"
              [keep]="keep()"
              [people]="acts.people()"
              (changed)="change($event)"
              (wanted)="acts.wantPeople()"
            />
          }
          @if (form === 'list' && board && !brief()) {
            <app-idea-view-menus
              ngProjectAs="[filters]"
              [board]="board"
              [add]="views.add"
              [saveOptions]="views.saveOptions"
              (changed)="views.change($event)"
              (added)="showField($event)"
            />
          }
        </app-page-header>
        @if (form === 'none' && placeName(); as name) {
          <!-- A project without its own Ideas (never started, or archived by Undo): its Admin starts them here (Ideas per project design, "/projects/DSP/ideas without Ideas"). -->
          <app-empty-state
            fill
            [scene]="mayStart() ? 'first' : 'calm'"
            [heading]="noIdeas(name)"
            lead="It is where the business puts ideas and follows them to delivery."
            i18n-lead
          >
            @if (mayStart()) {
              <button type="button" appButton="ink" size="md" [busy]="starting()" (click)="start()">
                {{ startLabel(name) }}
              </button>
              @if (refusal(); as refusal) {
                <p class="refusal" role="alert">{{ refusal }}</p>
              }
            }
          </app-empty-state>
        } @else if (form === 'none' && routeKey() === null) {
          <!-- No Ideas board yet (empty-states take A, first use): the stage, with the pulses for the Admin who starts it. -->
          <app-empty-state
            fill
            [scene]="mayStart() ? 'first' : 'calm'"
            heading="No Ideas board yet"
            i18n-heading
            lead="It is where the business puts ideas and follows them to delivery."
            i18n-lead
          >
            @if (mayStart()) {
              <button
                type="button"
                appButton="ink"
                size="md"
                [busy]="starting()"
                (click)="start()"
                i18n
              >
                Start the Ideas board
              </button>
              @if (refusal(); as refusal) {
                <p class="refusal" role="alert">{{ refusal }}</p>
              }
            } @else {
              <p class="quiet" i18n>An Admin of the organisation starts it.</p>
            }
          </app-empty-state>
        } @else if (form === 'archived') {
          <app-empty-state
            heading="The Ideas board is archived."
            i18n-heading
            lead="Its ideas stay as they were until it is unarchived."
            i18n-lead
          >
            @if (admin()) {
              <a appButton="line" [routerLink]="settings()" i18n>Open its settings</a>
            } @else {
              <p class="quiet" i18n>An Admin of Ideas can unarchive it.</p>
            }
          </app-empty-state>
        } @else if (form === 'list') {
          <!-- The Showing line, there with the page so the card never moves; a reader not on the board is told so on it. -->
          <app-ideas-showing
            [text]="sentence()"
            [spoken]="spoken()"
            [revision]="filterKey()"
            [clearable]="filtered() && !noMatch()"
            [reader]="reader()"
            [mine]="!brief() && ownView()"
            [onBoard]="board?.you?.onBoard === true"
            (clear)="clear()"
            (resetView)="views.reset()"
            (makeDefault)="views.makeDefault()"
          >
            @if (viewKey(); as viewKey) {
              <app-view-line
                [page]="'ideas'"
                [projectKey]="viewKey"
                [projectName]="viewWords.theBoard"
                [mayPlan]="mayAdd()"
                [view]="openView()"
                [filtered]="viewQuery() !== ''"
                [gone]="gone().length > 0"
                [query]="viewQuery()"
                [kept]="keptQuery()"
              />
            }
          </app-ideas-showing>
          <div
            role="tabpanel"
            [id]="tabs()?.tabPanelId('list')"
            [attr.aria-labelledby]="tabs()?.tabId('list')"
            [hidden]="brief()"
          >
            @if (!brief()) {
              <div class="wl-card list" data-pane-onto>
                @if (mayAdd()) {
                  <app-idea-adder [submit]="submit" [just]="just()" (opened)="openJust($event)" />
                }
                @if (state === 'failed' && !board) {
                  <app-page-state
                    kind="failed"
                    message="The ideas did not load."
                    i18n-message
                    [busy]="retry.busy()"
                    (retry)="tryAgain()"
                  />
                } @else if (noMatch()) {
                  <p class="none">
                    <ng-container i18n>No idea matches these filters.</ng-container>&ngsp;<button
                      type="button"
                      appLink
                      (click)="clear()"
                      i18n
                    >
                      Clear filters
                    </button>
                  </p>
                } @else if (board && board.items.length === 0) {
                  <p class="none">
                    <ng-container i18n>No ideas yet.</ng-container>
                    @if (board.you.onBoard) {
                      &ngsp;<ng-container i18n
                        >Put the first one in above: what, then why.</ng-container
                      >
                    }
                  </p>
                } @else {
                  @if (!board) {
                    <p role="status" class="tw:sr-only" i18n>Loading the ideas…</p>
                  }
                  <app-idea-groups
                    [board]="shownBoard()"
                    [now]="now"
                    [openKey]="peek()"
                    (opened)="open($event)"
                  />
                }
              </div>
              @if (board?.truncated) {
                <!-- Two messages, not one with the link inside: an i18n block holding an element would bring its runtime into the initial bundle. -->
                <p class="truncated">
                  {{ truncatedLead }}
                  @if (plainList(); as plain) {
                    <a [routerLink]="plain">{{ truncatedLink }}</a>
                  }
                </p>
              }
            }
          </div>
          <div
            role="tabpanel"
            [id]="tabs()?.tabPanelId('brief')"
            [attr.aria-labelledby]="tabs()?.tabId('brief')"
            [hidden]="!brief()"
          >
            @if (brief()) {
              @if (state === 'failed' && !board) {
                <app-page-state
                  class="brief-failed"
                  kind="failed"
                  message="The ideas did not load."
                  i18n-message
                  [busy]="retry.busy()"
                  (retry)="tryAgain()"
                />
              } @else if (shownBoard(); as shown) {
                <!-- Deferred inside the route: Briefing's chunk loads when it is opened. -->
                @defer (on immediate) {
                  <app-briefing
                    [board]="shown"
                    [now]="now"
                    [openKey]="peek()"
                    (opened)="openBriefed($event)"
                    (rest)="rest($event)"
                  >
                    @if (noMatch()) {
                      <p empty class="none">
                        <ng-container i18n>No idea matches these filters.</ng-container
                        >&ngsp;<button type="button" appLink (click)="clear()" i18n>
                          Clear filters
                        </button>
                      </p>
                    } @else if (shown.items.length === 0) {
                      <p empty class="none" i18n>No ideas yet.</p>
                    }
                    @if (mayAdd()) {
                      <app-idea-adder
                        foot
                        class="boxed"
                        [submit]="submit"
                        [just]="just()"
                        (opened)="openJust($event)"
                      />
                    }
                  </app-briefing>
                }
              } @else {
                <p role="status" class="tw:sr-only" i18n>Loading the ideas…</p>
              }
            }
          </div>
        }
        <!-- The issue preview's pane over the rows' state zone (issue preview design, "On the Ideas list"), after both tabs so the list and Briefing share it: its chunk asked for once the page is idle, kept once drawn, so it runs its own close. -->
        @defer (when peek(); prefetch on idle) {
          <app-issue-preview
            [key]="peek()"
            [frame]="'pane'"
            [idea]="peekIsIdea()"
            [fitted]="paneWidth()"
            [walk]="walkable()"
            [origin]="origin()"
            [originRow]="originRow()"
            [under]="under"
            (changed)="patch($event)"
            (closed)="closedPane()"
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
    }
  `,
  styles: `
    /* The list's one card (the prototype's .lcard): no card inside it. */
    .list {
      overflow: hidden;
      padding-block-end: var(--space-8);
    }
    .new {
      gap: var(--space-8);
    }
    /* The prototype's find field (196 px), so the filters and Group, Sort and Columns share one line at 1440. */
    app-ideas-filter-bar {
      --filter-text-width: 196px;
    }
    .list app-page-state,
    .none {
      display: block;
      margin: 0;
      padding: var(--space-24) var(--space-20);
    }
    .none,
    .quiet,
    .truncated {
      color: var(--text3);
    }
    .truncated,
    .quiet,
    .refusal {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-body);
    }
    .truncated {
      margin-block-start: var(--space-12);
    }
    .truncated a {
      color: var(--text2);
    }
    .refusal {
      flex-basis: 100%;
      margin-block-start: 0;
      color: var(--danger-text);
    }
    /* In Briefing the quiet lines stand in its column, under its heading. */
    app-briefing .none {
      margin-block-start: var(--space-32);
      padding: 0;
    }
    .brief-failed {
      display: block;
      margin-block-start: var(--space-24);
    }
    /* The lead's line while the place is on its way, its hairline gone. */
    app-page-header.waiting {
      --context-rule: 0px;
    }
    .lead-room {
      margin: 0;
    }
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
    }
    /* The pane's empty surface while its chunk is on its way (issue preview design call 45): docked as the pane will be, with its Close. */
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
    @media (width < 640px) {
      /* Its own line, the ghost's padding pulled back so "Settings" starts on the gutter as the controls above it do. */
      .links {
        flex-basis: 100%;
        gap: 0;
        margin-inline-start: calc(-1 * var(--space-14));
      }
      .list {
        margin-inline: calc(-1 * var(--gutter-narrow));
        border-radius: 0;
      }
    }
  `,
})
export class IdeasPage {
  protected readonly store = inject(IdeasStore);
  protected readonly acts = inject(IdeaActs);
  protected readonly views = inject(IdeaViews);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly session = inject(SessionStore);
  private readonly path = toSignal(this.route.paramMap, { requireSync: true });
  /** The key the address names (`/projects/:key/ideas`), null on `/ideas`. */
  private readonly addressKey = computed(() => this.path().get('key'));
  /** The project the address names, null on the organisation's Ideas: at `/ideas`, and under its own key (`/projects/IDEA/ideas`, where Workspace › Ideas sends its row and the old addresses; Ideas per project design, "Workspace › Ideas"), the same page. */
  protected readonly routeKey = computed(() => {
    const key = this.addressKey();
    return key === this.session.ideasBoard()?.key ? null : key;
  });
  /** The project's own Ideas as the session names it (Ideas per project design, "The page"): by the project's key, or by the Ideas' own; null on `/ideas`, and for a project without live Ideas. */
  private readonly place = computed(() => {
    const key = this.routeKey();
    if (key === null) return null;
    const places = ideasPlaces(this.session);
    return (
      ideasOfProject(places, key) ??
      places.find((each) => each.key === key && each.parentKey !== null) ??
      null
    );
  });
  /** The board's place, as `IdeasStore.at`: null for the organisation's, else the Ideas' key once known, else the address's. */
  private readonly at = computed(() => {
    const key = this.routeKey();
    return key === null ? null : (this.place()?.key ?? key);
  });
  /** The project the page is of: the parent of a project's Ideas; null on the organisation's. */
  protected readonly projectKey = computed(() => this.place()?.parentKey ?? this.routeKey());
  /** The person's project, from the shell's project list: its name and role while it has no Ideas. */
  private readonly project = computed(() => {
    const key = this.projectKey();
    return key === null
      ? null
      : (this.projects.projects()?.find((each) => each.key === key) ?? null);
  });
  /** The project's name, from an answer (the board's, the session's, the project list's), never from the address. */
  protected readonly placeName = computed(
    () =>
      (this.routeKey() === null
        ? null
        : (this.store.board()?.project.name ?? this.place()?.name ?? this.project()?.name)) ?? null,
  );
  protected readonly lead = computed(() => {
    const name = this.placeName();
    return this.routeKey() === null
      ? $localize`What the business asked for, and how far each thing has come.`
      : name === null
        ? ''
        : $localize`What ${name}:project: is weighing, before it becomes work.`;
  });
  /** The list's own address, a saved view's crumb. */
  protected readonly listLink = computed(() => {
    const key = this.projectKey() ?? this.addressKey();
    return key === null ? ['/ideas'] : ['/projects', key, 'ideas'];
  });
  protected noIdeas(name: string): string {
    return $localize`${name}:project: has no Ideas yet`;
  }
  protected startLabel(name: string): string {
    return $localize`Start Ideas for ${name}:project:`;
  }
  /** A saved view is asked for in the address: what it keeps is kept, found or not (views design, "A view on Ideas keeps what it cannot find"). */
  protected readonly keep = computed(() => this.params().get('view') !== null);
  /** The address's filters, read against the board once it is there (ideas design, "Filters"). */
  protected readonly filters = computed<IdeaFilters>(
    () => readFilters(this.params(), this.store.board(), this.keep()),
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );
  private readonly savedViews = inject(ViewsStore);
  protected readonly viewWords = VIEW_WORDS;
  /** The key whose views these are: the organisation's Ideas' (the answer's, else the session's), or a project's, whose list holds its Ideas' views (Ideas per project design, "The web"). */
  protected readonly viewKey = computed(() =>
    this.routeKey() === null
      ? (this.store.board()?.project.key ?? this.session.ideasBoard()?.key ?? null)
      : this.projectKey(),
  );
  /** The saved view the address has open: undefined while the board's views are on their way, 'removed' when they do not hold the id. */
  protected readonly openView = computed((): OpenView => {
    const id = this.params().get('view');
    if (id === null) return null;
    const key = this.viewKey();
    const list = key === null ? [] : this.savedViews.views(key);
    // A list that could not be read: the page as with no view, never "removed".
    if (list === null) return key !== null && this.savedViews.failed(key) ? null : undefined;
    return list.find((view) => view.id === id && view.page === 'ideas') ?? 'removed';
  });
  protected readonly viewOpen = computed(() => {
    const view = this.openView();
    return view && view !== 'removed' ? view : null;
  });
  /** The view's name, the heading while it is open; none while the list is on its way, so a pasted view link never shows "Ideas" and then jumps. */
  protected readonly heading = computed(() => {
    const view = this.openView();
    return view === undefined ? '' : view && view !== 'removed' ? view.name : $localize`Ideas`;
  });
  /** The filters as a view keeps them (never the text, the tab or the display), and those values the board no longer has. */
  protected readonly viewQuery = computed(() => ideaViewQuery(this.filters()));
  protected readonly gone = computed(() => ideaGone(this.filters(), this.store.board()));
  protected readonly keptQuery = computed(() =>
    ideaViewQuery(withoutIdeaGone(this.filters(), this.gone())),
  );
  protected readonly filtered = computed(() => hasFilters(this.filters()));
  /** The filters the line describes: a change of them says the line again even when its words stay ("by your filters"); a row changed in place or moved says nothing. */
  protected readonly filterKey = computed(() => JSON.stringify(this.filters()));
  /** The board with the ideas the filters let through, filtered here, nothing sent: the groups, and Briefing, read this one. */
  protected readonly shownBoard = computed(() => {
    const board = this.store.board();
    if (!board || !this.filtered()) return board;
    const filters = this.filters();
    return {
      ...board,
      items: board.items.filter((row) => ideaMatches(row, filters, board.fields)),
    };
  });
  /** The view's line follows what is true: the person has a view of their own and it is not the board's default, so Reset and Make default would each change something. */
  protected readonly ownView = computed(() => {
    const board = this.store.board();
    return !!board?.view.mine && !sameView(board.view, board.boardView);
  });
  /** Filters let no idea of a board that has some through. */
  protected readonly noMatch = computed(() => {
    const board = this.store.board();
    return !!board && board.items.length > 0 && this.shownBoard()?.items.length === 0;
  });
  /** The Showing line's sentence, never a number. */
  protected readonly sentence = computed(() => {
    const names = new Map<string, string>();
    for (const row of this.store.board()?.items ?? [])
      if (row.owner) names.set(row.owner.id, row.owner.name);
    for (const person of this.acts.people() ?? []) names.set(person.id, person.name);
    if (this.viewOpen() && this.gone().length > 0)
      return ideaGoneSentence(this.filters(), this.gone());
    return showingSentence(this.filters(), this.store.board(), names);
  });
  /** What a change says when nothing matches: the card's sentence. */
  protected readonly spoken = computed(() =>
    this.noMatch() ? $localize`No idea matches these filters.` : null,
  );
  private readonly bar = viewChild(IdeasFilterBar);
  /** List | Briefing (ideas design, "The header"): the address's `tab=brief` is Briefing; the same read, the same filters, nothing sent on switching. */
  protected readonly brief = computed(() => this.params().get('tab') === 'brief');
  protected readonly tab = computed(() => (this.brief() ? 'brief' : 'list'));
  protected readonly tabOptions = [
    { value: 'list', label: $localize`List` },
    { value: 'brief', label: $localize`Briefing` },
  ];
  protected readonly tabs = viewChild(Segmented);
  private readonly projects = inject(ProjectsStore);
  private readonly starter = inject(IdeasStart);
  private readonly opener = inject(IdeaOpen);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly now = inject(NOW)();
  protected readonly retry = new Retry();
  protected readonly truncatedLead = $localize`This list holds the first open ideas in our order.`;
  protected readonly truncatedLink = $localize`Every idea is in the plain list.`;
  protected readonly starting = signal(false);
  protected readonly refusal = signal<string | null>(null);

  /** The board's Admins: its answer says so; the organisation's Owners and Admins are Admins everywhere, so their Settings is there before the answer and the header never grows under the page. */
  protected readonly admin = computed(
    () =>
      this.store.board()?.you.admin === true ||
      this.session.role() === 'Owner' ||
      this.session.role() === 'Admin',
  );
  /** The organisation's Owners and Admins make the organisation's board; a project's Admins start its own (Ideas per project design, "Switching on"). */
  protected readonly mayStart = computed(() => {
    if (this.routeKey() === null) return this.session.can('create', 'Project');
    const project = this.project();
    return project?.role === 'Admin' && project.archivedAt === null;
  });
  /** The board's own key before its answer: the organisation's `IDEA`, a project's Ideas' once the session names it. */
  private readonly boardKey = computed(
    () => this.store.board()?.project.key ?? (this.routeKey() === null ? 'IDEA' : this.at()),
  );
  protected readonly settings = computed(() => `/projects/${this.boardKey()}/settings`);
  /** Anyone on the board adds people to it (ideas design, "On the board"), on its Members page; a project's Ideas follows its project's. */
  protected readonly members = computed(
    () => `/projects/${this.projectKey() ?? this.store.board()?.project.key ?? 'IDEA'}/members`,
  );
  /** The plain list of every idea, the board's issue list; none for a project's Ideas, whose own key leads back to this page (Ideas per project design, "The Ideas' own key"). */
  protected readonly plainList = computed(() => {
    const key = this.boardKey();
    return key === null || parentOf(ideasPlaces(this.session), key) !== null
      ? null
      : `/projects/${key}/issues`;
  });
  /** The board as far as it is known: the answer, else what the session says of it. */
  private readonly known = computed(() => {
    const board = this.store.board();
    if (board) return { onBoard: board.you.onBoard, archived: board.project.archived };
    return this.routeKey() === null ? this.session.ideasBoard() : this.place();
  });
  /** The page's form: no board, archived, or the list's card. While the read is on its way the session decides, so the answer never swaps the form under the page. */
  protected readonly shown = computed<'none' | 'archived' | 'list'>(() => {
    const state = this.store.state();
    if (state === 'none' || state === 'missing') return 'none';
    const known = this.known();
    if (!this.store.board() && state === 'loading' && known === null) return 'none';
    return known?.archived ? 'archived' : 'list';
  });
  /** People on the board put ideas in; while the read is on its way, those the session says are (ideas design, "The web: states"). Never in a failed read's card. */
  protected readonly mayAdd = computed(
    () =>
      this.shown() === 'list' &&
      (this.store.board() !== null || this.store.state() === 'loading') &&
      this.known()?.onBoard === true,
  );
  /** A reader not on the board is told so above the card, from the start. */
  protected readonly reader = computed(() => this.known()?.onBoard === false);
  /** The idea just put in, said under the adder. */
  protected readonly just = signal<JustPut | null>(null);
  private readonly adder = viewChild(IdeaAdder);
  private readonly groups = viewChild(IdeaGroups);
  private readonly dialogs = inject(Dialog);
  private readonly toasts = inject(ToastService);
  private readonly forYou = inject(ForYouClient);
  private readonly gesture = inject(PreviewGesture);
  private readonly app = inject(ApplicationRef);
  /** The idea the preview shows (`?peek`, issue preview design, "The address"). */
  protected readonly peek = computed(() => this.params().get('peek'));
  /** The pane shows an idea of the board (not an issue followed inside it from Delivered by): its head says "Open the idea". */
  protected readonly peekIsIdea = computed(() => {
    const board =
      this.store.board()?.project.key ??
      (this.routeKey() === null ? this.session.ideasBoard()?.key : this.place()?.key);
    return !!board && !!this.peek()?.startsWith(`${board}-`);
  });
  /** The pane's width over the state zone, measured at opening and whenever the sheet's size changes; null where it does not fit. */
  protected readonly paneWidth = signal<number | null>(null);
  /** What the pane stands under, so it covers none of the header's and the Showing line's controls and nothing above the rows moves when it opens. */
  protected readonly under = PANE_UNDER;
  /** The pane's top, for the waiting pane drawn before the frame's chunk lands. */
  protected readonly paneAt = signal<number | null>(null);
  /** The title focus goes back to, and its row (Tab from any of its controls goes into the pane). */
  protected readonly origin = signal<HTMLElement | null>(null);
  protected readonly originRow = computed(
    () => this.origin()?.closest<HTMLElement>('li[data-key]') ?? null,
  );
  /** The titles as drawn when the pane opened, across groups and in Briefing's reading order: the walk's order until it closes (design, "Walking"). */
  private readonly order = signal<string[]>([]);
  /** The pane's opening, waiting for Briefing's titles to be drawn. */
  private settling: (() => void) | null = null;
  protected readonly walkable = computed(() => {
    const peek = this.peek();
    return peek !== null && this.order().includes(peek);
  });
  /** Puts an idea in, then brings its row into sight in its group; answers the refusal's sentence, or null. */
  protected readonly submit = async (idea: NewIdea): Promise<string | null> => {
    const result = await this.store.add(idea);
    if (!result.ok) return addRefusal(result.error);
    const key = result.data.key;
    // The groups take the board read again once it is drawn.
    await new Promise<void>((done) => afterNextRender(done, { injector: this.injector }));
    const shown = this.shownBoard();
    const group =
      (this.brief() ? shown && sectionNameOf(shown, key) : this.groups()?.reveal(key)) ?? '';
    this.just.set({ key, title: result.data.title, group });
    return null;
  };

  constructor() {
    // Another person's idea or change shows as it happens (live updates design: the Ideas board's ideas are issues of its Ideas project): a nudge for that project reads the board again, quietly. The stream's `ready` is the return-to-tab read.
    // Watched once, from the start: watching anew drops the read a nudge owed, and a nudge during the first read is read once it answered (a quiet read waits for the one on its way). Until the board names its project (the address's key may be its parent's), every project's nudge asks; one with no board to read reads nothing.
    const store = this.store;
    const unwatch = inject(LiveUpdates).watch(
      {
        get project() {
          return store.board()?.project.key ?? null;
        },
      },
      async () => {
        if (store.state() === 'loading' || store.board()) await store.load(store.at(), true);
      },
    );
    inject(DestroyRef).onDestroy(unwatch);
    viewTitle(() => {
      const view = this.viewOpen();
      return view ? $localize`${view.name}:name: · Ideas – wilco` : null;
    });
    // With a view in the address the page asks for the board's views itself: it does not wait on the sidebar.
    effect(() => {
      const key = this.viewKey();
      const asked = this.keep();
      untracked(() => (asked && key !== null ? void this.savedViews.ensure(key) : undefined));
    });
    // Back from an idea: the rows are the ones the store kept, so the scroll and the row's focus go back once they are drawn. Any other way in drops the spot.
    const back = inject(Router).currentNavigation()?.trigger === 'popstate';
    const spot = this.store.takeSpot();
    if (back && spot && this.store.board()) {
      afterNextRender(() => {
        window.scrollTo(0, spot.scrollY);
        this.title(spot.key)?.focus({ preventScroll: true });
      });
    } else this.store.pages.set({});
    void this.store.load(this.at());
    // Another place in the same page (one project's Ideas to another's): its board is read; the one before is never drawn for it.
    let place = this.at();
    effect(() => {
      const at = this.at();
      if (at === place) return;
      place = at;
      untracked(() => void this.store.load(at));
    });
    // Started from Settings (`IdeasStart`): the caret in the adder once it is drawn.
    if (inject(Router).currentNavigation()?.extras.state?.[ADDER]) {
      const wait = effect(() => {
        const adder = this.adder();
        if (!adder || !this.mayAdd()) return;
        wait.destroy();
        afterNextRender(() => adder.focus(), { injector: this.injector });
      });
    }
    // The issue preview (issue preview design, "On the Ideas list"): a click, Space or Alt-click on a title asks `openIdea`, which previews while the pane fits; below 900 px, or where it does not fit, a `?peek` leads to the idea's page with the list under it.
    this.opener.fits = () => this.fit() !== null;
    inject(DestroyRef).onDestroy(() => (this.opener.fits = () => false));
    // The sheet changes with the window and the sidebar: the pane follows the zone, or closes where it no longer fits.
    const watch =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resized());
    afterNextRender(() => watch?.observe(this.host.closest('main') ?? this.host), {
      injector: this.injector,
    });
    inject(DestroyRef).onDestroy(() => watch?.disconnect());
    const remove = this.gesture.install(
      this.host,
      () => this.peek(),
      (link) => this.origin.set(link),
      true,
      (link, how) => this.opener.openIdea(link.dataset['peek']!, fromOf(link), how),
    );
    inject(DestroyRef).onDestroy(remove);
    effect(() => {
      const peek = this.peek();
      const shown = this.store.board() !== null;
      untracked(() => {
        this.settling = null;
        if (!peek) {
          this.order.set([]);
          return;
        }
        if (!shown) return;
        const settle = () => {
          if (this.peek() !== peek) return;
          if (narrowWindow() || !this.opener.fits()) {
            void this.gesture.narrowed(peek);
            return;
          }
          // Briefing's chunk lands after the board (a reload, a pasted address): its titles give the walk's order once drawn, on a later render (review 5).
          this.settling = null;
          if (this.brief() && !this.host.querySelector('app-briefing a[data-peek]')) {
            this.settling = settle;
            return;
          }
          if (this.order().length === 0)
            this.order.set(this.titles().map((each) => each.dataset['peek']!));
          // The opener a gesture used stays the origin (the adder's "Just put in" or a row's title); a reload or a pasted address takes the row's title.
          const title = this.titleOf(peek);
          if (title && this.origin()?.dataset['peek'] !== peek) this.origin.set(title);
          const at = document.activeElement;
          if (title && (!at || at === document.body)) title.focus();
        };
        afterNextRender(settle, { injector: this.injector });
      });
    });
    // Briefing's titles drawn after the board (a DOM observer, so nothing of Angular's render hooks joins `main`).
    const drawn =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            if (!this.settling || !this.host.querySelector('app-briefing a[data-peek]')) return;
            drawn?.disconnect();
            this.settling?.();
          });
    effect(() => {
      if (this.peek()) drawn?.observe(this.host, { childList: true, subtree: true });
      else drawn?.disconnect();
    });
    inject(DestroyRef).onDestroy(() => drawn?.disconnect());
    // New idea in the command menu, exactly while the page offers it: it puts focus in the adder, as C does.
    const verb: CommandVerb = {
      id: 'new-idea',
      label: $localize`New idea`,
      synonyms: $localize`add, put in, create, suggest, idea`
        .split(',')
        .map((word) => word.trim())
        .filter(Boolean),
      icon: 'plus',
      keys: 'C',
      open: () => this.focusAdder(),
    };
    const next = nextForYouVerb((from) => void this.nextForYou(from));
    inject(CommandRegistry).provide(
      computed(() => ({
        verbs: [
          ...(this.mayAdd() ? [verb] : []),
          // Next for you once the list is there to walk.
          ...(this.shown() === 'list' && this.store.board() ? [next] : []),
        ],
      })),
      inject(DestroyRef),
    );
    // A failed first read: focus goes to Try again, never the body.
    effect(() => {
      if (this.store.state() !== 'failed' || this.store.board()) return;
      afterNextRender(
        () => this.host.querySelector<HTMLButtonElement>('.list app-page-state button')?.focus(),
        { injector: this.injector },
      );
    });
  }

  /** A field added from Columns: its empty slot named on every row for this visit, and a list or person field's menu open on the first row (a person's once the board's people are in, so it never opens empty and then fills). */
  protected async showField(field: BoardField): Promise<void> {
    this.acts.fresh.set(field.id);
    if (field.type !== 'select' && field.type !== 'user') return;
    if (field.type === 'user') await this.acts.wantPeople();
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`li[data-key] [data-slot="${CSS.escape(field.id)}"] button`)
          ?.click(),
      { injector: this.injector },
    );
  }

  /** New idea, C and the command menu's New idea: focus in the adder. */
  protected focusAdder(): void {
    this.adder()?.focus();
  }

  protected key(event: KeyboardEvent): void {
    if (this.previewKeys(event)) return;
    if (opensOnKey(event, this.dialogs.openDialogs.length, 'n')) {
      event.preventDefault();
      void this.nextForYou();
      return;
    }
    // A preview's frame has no C (issue preview design, "Keyboard"): asked as a part outside every frame.
    if (!this.mayAdd() || !opensOnKey(event, this.dialogs.openDialogs.length, 'c', this.host))
      return;
    event.preventDefault();
    this.focusAdder();
  }

  /** The bar's filters into the address, the rest of the query kept; one history entry per gesture. */
  protected change({ filters, push }: IdeaFilterChange): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: filterParams(filters, this.store.board()),
      queryParamsHandling: 'merge',
      replaceUrl: !push,
    });
  }

  /** Clear filters, a gesture of its own, which leaves the saved view; focus goes to the find field, which outlives the change. */
  protected async clear(): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...filterParams({}, this.store.board()), view: null },
      queryParamsHandling: 'merge',
    });
    afterNextRender(() => this.bar()?.focusText(), { injector: this.injector });
  }

  /** A tab chosen: one history entry, the rest of the address kept; the board is not read again. */
  protected switchTab(tab: string): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'brief' ? 'brief' : null },
      queryParamsHandling: 'merge',
    });
  }

  /** "The rest of Later is in the list": the list, that group open, focus on its head. */
  protected async rest(key: string): Promise<void> {
    this.store.fold(key, true);
    await this.switchTab('list');
    await new Promise<void>((done) => afterNextRender(done, { injector: this.injector }));
    this.host.querySelector<HTMLElement>(`section[data-group="${key}"] .fold`)?.focus();
  }

  /** The pane's width for the list as it is drawn now, kept for the frame; null where it does not fit. */
  private fit(): number | null {
    const panel = this.host.querySelector('[role="tabpanel"]:not([hidden])');
    const main = this.host.closest('main');
    const box = main?.getBoundingClientRect();
    // While the sidebar's fold glides, the page is drawn moved inside the sheet, which already has its new size: the sheet's right is taken in the page's frame, so the width is the one the page will have when it lands.
    const moved = box
      ? (main?.querySelector('.wl-page')?.getBoundingClientRect().left ?? box.left) - box.left
      : 0;
    const sheet = box && { right: box.right + moved };
    // The zone as the list draws it (the gutter from the idea's column to it); in Briefing, or with no zone drawn, as the rows would draw it across the panel.
    const zone = panel?.querySelector('app-idea-row:not(.no-state) app-idea-state');
    const idea = zone?.parentElement?.querySelector('.idea');
    let width: number | null = null;
    if (zone && idea && sheet) {
      const left = zone.getBoundingClientRect().left;
      width = fitted(Math.round(sheet.right - (left + idea.getBoundingClientRect().right) / 2));
    } else if (panel && sheet) {
      const drawn = panel.getBoundingClientRect();
      width = this.brief() ? briefPaneWidth(drawn, sheet.right) : ideaPaneWidth(drawn, sheet.right);
    }
    this.paneWidth.set(width);
    this.paneAt.set(paneTop(this.host.closest('main'), PANE_UNDER));
    return width;
  }

  /** The openers drawn now, in reading order: the rows' titles across open groups, or Briefing's titles, and the adder's "Just put in". */
  private titles(): HTMLElement[] {
    const seen = new Set<string>();
    return [
      ...this.host.querySelectorAll<HTMLElement>('[role="tabpanel"]:not([hidden]) a[data-peek]'),
    ].filter((each) => !seen.has(each.dataset['peek']!) && !!seen.add(each.dataset['peek']!));
  }

  /** The opener of `key` focus goes back to: its row's title, else Briefing's or the adder's link. */
  private titleOf(key: string): HTMLElement | null {
    const links = [
      ...this.host.querySelectorAll<HTMLElement>(
        `[role="tabpanel"]:not([hidden]) a[data-peek="${CSS.escape(key)}"]`,
      ),
    ];
    return links.find((each) => each.matches('a.title')) ?? links[0] ?? null;
  }

  /** J and K walk the ideas while the pane is open, with focus on a row or in the pane; Escape on a row closes it (design, "Keyboard"). The rows' own keys (the arrows, U, Enter) are left as they are. */
  private previewKeys(event: KeyboardEvent): boolean {
    const peek = this.peek();
    const target = event.target as Element | null;
    if (
      !peek ||
      !target?.closest?.('a[data-peek], app-issue-preview, li[data-key]') ||
      !this.host.contains(target)
    )
      return false;
    const step = walkKey(event, this.dialogs.openDialogs.length);
    if (step !== 0) {
      event.preventDefault();
      void this.walk(peek, step);
      return true;
    }
    // On a row, its title or one of its own controls (Update, the health, a field's closed select); a row's composer takes its own Escape.
    const onRow =
      target.matches('a[data-peek]') ||
      (target.matches('li[data-key] button') && !target.closest('app-update-composer'));
    if (event.key === 'Escape' && onRow) {
      event.preventDefault();
      void this.gesture.close();
      return true;
    }
    return false;
  }

  private async walk(from: string, step: 1 | -1): Promise<void> {
    const order = this.order();
    const at = order.indexOf(from);
    if (at < 0) return;
    const next = order[at + step];
    if (next === undefined) {
      announcePolitely(
        this.injector,
        step === 1
          ? $localize`That is the last idea here.`
          : $localize`That is the first idea here.`,
      );
      return;
    }
    await this.walkTo(next);
  }

  /** N, "Next for you" (For you design, "The foot line on the work"): the next idea with a foot line after the open one or the focused one, in the list's order as drawn, opened in the pane when it is open, else its title focused; past the last, the toast with Open to For you, focus kept where it was. */
  protected async nextForYou(origin: HTMLElement | null = null): Promise<void> {
    const peek = this.peek();
    const at = origin ?? (document.activeElement as HTMLElement | null);
    const from =
      peek ??
      at?.closest?.<HTMLElement>('a[data-peek]')?.dataset['peek'] ??
      at?.closest?.<HTMLElement>('li[data-key]')?.dataset['key'] ??
      null;
    const next = nextFor(
      this.titles().map((each) => each.dataset['peek'] ?? ''),
      this.store.lines(),
      from,
    );
    if (next === null) {
      this.toasts.show(nothingElse, 'done', ['/for-you']);
      if (origin?.isConnected) origin.focus();
      return;
    }
    // N passes the issue in the frame: it counts as opened even when the frame had not drawn it yet.
    if (peek) this.forYou.seen(peek);
    if (peek && this.order().includes(next)) await this.walkTo(next);
    else this.titleOf(next)?.focus();
  }

  /** The open pane on `next`: focus follows on the titles, the title kept as the one to go back to. */
  private async walkTo(next: string): Promise<void> {
    const onTitle = !!(document.activeElement as Element | null)?.matches?.('a[data-peek]');
    await this.gesture.walk(next);
    afterNextRender(
      () => {
        const title = this.titleOf(next);
        if (title) this.origin.set(title);
        if (title && onTitle) title.focus();
      },
      { injector: this.injector },
    );
  }

  /** A change made in the pane: the row's title, owner and fields at once (design call 41). */
  protected patch(issue: Issue): void {
    this.store.patch(issue);
  }

  /** The pane closed, its writes answered: once every request of the page has its answer too (an update posted, work attached), the board is read again, so the state zones under the pane say what changed. */
  protected async closedPane(): Promise<void> {
    await this.app.whenStable();
    if (this.peek() === null) await this.store.load();
  }

  protected closePane(): void {
    void this.gesture.close();
  }

  /** The sheet changed with the pane open (the window, the sidebar): it follows the zone, and closes by the close rule under 900 px or where it no longer fits. */
  protected resized(): void {
    // Only once the pane opened (its walk's order taken): a pasted address that does not fit goes to the idea's page by the opening's own rule.
    if (!this.peek() || this.order().length === 0) return;
    if (narrowWindow() || !this.opener.fits()) void this.gesture.close();
  }

  protected openBriefed(key: string): void {
    void this.opener.openIdea(key, 'briefing');
  }

  protected openJust(key: string): void {
    void this.opener.openIdea(key, 'added');
  }

  protected open(key: string): void {
    void this.opener.openIdea(key, 'list');
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load());
  }

  protected async start(): Promise<void> {
    if (this.starting()) return;
    this.starting.set(true);
    this.refusal.set(null);
    const key = this.projectKey();
    const name = this.placeName();
    if (key !== null && name !== null) {
      // A project's own: the page opens again on its Ideas with the caret in the adder.
      const refused = await this.starter.start({ key, name });
      this.starting.set(false);
      this.refusal.set(refused);
      return;
    }
    const result = await this.store.start();
    this.starting.set(false);
    if (!result.ok) {
      this.refusal.set(startRefusal(result.error.code));
      return;
    }
    // The button went with the empty state: focus goes to the page's heading, never the body.
    afterNextRender(() => focusHeading(this.host), { injector: this.injector });
  }

  private title(key: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`li[data-key="${key}"] a.title`);
  }
}

/** Where a title stands: Briefing, the adder's "Just put in", or a row of the list. */
function fromOf(link: HTMLElement): IdeaFrom {
  if (link.closest('app-briefing')) return 'briefing';
  return link.closest('app-idea-adder') ? 'added' : 'list';
}
