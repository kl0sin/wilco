import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { issueSchema, issueSearchSchema, projectPeopleSchema, searchHelp } from '@wilco/contracts';
import { filter, firstValueFrom } from 'rxjs';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import type { CommandOption, CommandStep, CommandVerb } from '../commands/command-registry';
import { CommandRegistry } from '../commands/command-registry';
import { SEARCH_DEBOUNCE_MS, SEARCH_LIMIT, readRecentIssues } from '../commands/recent-issues';
import { HelpStore } from '../help/help.store';
import { ViewsStore } from '../issues/views.store';
import { ProjectsStore } from '../projects/projects.store';
import { SessionStore } from '../session/session.store';
import { ideasOfProject, ideasPlaces } from '../session/ideas-places';
import { ThemeService } from '../theme/theme.service';
import { ClickChoice } from '../session/click-choice';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely, announcerId } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import type { IconName } from '../ui/atoms/icon';
import { openDialog } from '../ui/molecules/confirm-dialog';
import {
  CommandPanel,
  type CommandGlyph,
  type CommandGroupView,
  type CommandPanelView,
  type CommandRowView,
} from '../ui/molecules/command-panel';
import {
  normaliseQuery,
  parseKey,
  rank,
  scoreText,
  selectableWhilePending,
  steady,
  type GroupId,
  type Marks,
  type RankedGroups,
} from './command-rank';
import {
  assignedStep,
  issueRow,
  issueRowId,
  lookupRow,
  rootRows,
  withIssues,
  type IssueHit,
  type Lookup,
  type RootRow,
} from './command-rows';
import { currentUrl, projectKeyOf } from './current-url';
import { boardFree, projectShown } from './project-nav';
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
export const SAY_OPENED_MS = 500;
export const SAY_TYPED_MS = 300;
/** The veil always left below the card under 900 px, the on-screen keyboard open or not ("List cap under 900 px"). */
const VEIL_BELOW_PX = 120;
/** The words of New issue “…” shown on its row; the title takes up to 100 (the query's cap). */
const TITLE_SHOWN = 40;
/** The most help pages the menu lists (help prototype, recommendation 3). */
const HELP_SHOWN = 3;

/** A second step on the stack (design 2026-11-24, "The actions of the first version"): the step as it opened (its options never change under it), its own text and highlight, which Back gives back. */
interface Level {
  step: CommandStep;
  query: string;
  /** The option row the step selects with no text, or for text that still matches it: the way back of a confirm, else the step's own choice unless it was cleared (row 1 of an empty query). */
  preselect: string | null;
  selected: string | null;
  /** The menu's own step (Sign out): a refused commit closes by the plain-close rule. */
  own: boolean;
}

/** A step's options shown for its text: filtered by label and sub with the label tiers, ordered by score then by their place in the step; empty groups left out. */
interface ShownGroup {
  id: string;
  label: string;
  options: { option: CommandOption; marks: Marks }[];
}

/** The last answer of the title search, for the query it was asked with: its rows stay while they still match a longer query. A failed one keeps the rows it had. */
interface Answer {
  query: string;
  hits: readonly IssueHit[];
  /** It came back with as many rows as asked: there may be more. */
  full: boolean;
  failed: boolean;
}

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
      (back)="back()"
      (dismiss)="close()"
    />
    <span #countWords hidden i18n>{count(), plural,
      =0 {No results}
      =1 {1 result}
      other {{{ count() }} results}
    }</span>
    <span #stepWords hidden i18n
      >{count(), plural, =0 {No results} =1 {1 result} other {{{ count() }} results}
      }{locked(), plural,
        =0 {}
        =1 {, 1 {{ lockedWhy() }}}
        other {, {{ locked() }} {{ lockedWhy() }}}
      }</span
    >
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
  private readonly views = inject(ViewsStore);
  private readonly session = inject(SessionStore);
  private readonly theme = inject(ThemeService);
  private readonly click = inject(ClickChoice);
  private readonly toasts = inject(ToastService);
  private readonly help = inject(HelpStore);
  /** The guide's category names, read with the menu (HelpStore.words). */
  private readonly helpWords = signal<Awaited<ReturnType<HelpStore['words']>> | null>(null);
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly announcer = announcerId(this.injector);
  private readonly panel = viewChild.required(CommandPanel, { read: ElementRef });
  private readonly panelParts = viewChild.required(CommandPanel);
  private readonly countText = viewChild.required<ElementRef<HTMLElement>>('countWords');
  private readonly stepText = viewChild.required<ElementRef<HTMLElement>>('stepWords');
  private readonly url = currentUrl();
  private readonly closed = firstValueFrom(this.ref.closed).then(() => undefined);
  private done = false;
  /** The press under way started on the veil. */
  private pressed = false;
  private sayTimer: ReturnType<typeof setTimeout> | undefined;
  /** The sentence `sayTimer` will say is a step's entry (its label, note and counts). */
  private levelDue = false;

  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  protected readonly query = signal('');
  private readonly normal = computed(() => normaliseQuery(this.query()));
  /** The person moved the highlight with the arrows or a real pointer move: a vanished selection then selects nothing. */
  private readonly moved = signal(false);
  /** A search the query calls for is on its way, from the keystroke through the debounce to the answer. */
  private readonly pending = signal(false);
  private readonly answer = signal<Answer | null>(null);
  /** Issues assigned to… is reading the project's people before its step opens: the field shows the search's busy look meanwhile. */
  private readonly readingPeople = signal(false);
  private readonly lookup = signal<Lookup | null>(null);
  /** The height of the list and the message above it, kept as the list's minimum while a search is pending, so the card never shrinks before the answer (a miss's message goes while the next search runs); 0 once the query settles. */
  private readonly listMin = signal(0);
  /** Counts searches: an answer for an older query, or after the menu closed or entered a step, is dropped. */
  private searches = 0;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  /** The steps open over the root, the last one shown; empty at the root. */
  private readonly levels = signal<readonly Level[]>([]);
  private readonly top = computed(() => this.levels().at(-1) ?? null);
  /** The option whose commit is on its way while the menu waits for it (End the sprint, Sign out): every key, the veil, Back and Close are ignored meanwhile. */
  private readonly committing = signal<string | null>(null);
  /** Which side the view shown last came in from. */
  private readonly slide = signal<CommandPanelView['slide']>(null);
  /** The taller of the two lists' heights, kept while a step slides in or out (`--dur-base`). */
  private readonly hold = signal(0);
  private holdTimer: ReturnType<typeof setTimeout> | undefined;
  /** The top step's options for its text, in their groups. */
  private readonly stepGroups = computed<ShownGroup[]>(() => {
    const level = this.top();
    return level ? shownOptions(level.step, normaliseQuery(level.query)) : [];
  });
  /** The top step's options by row id, locked ones included. */
  private readonly stepOptions = computed(
    () =>
      new Map(
        (this.top()?.step.groups ?? []).flatMap((group) =>
          group.options.map((option) => [optionRowId(option.id), option] as const),
        ),
      ),
  );
  /** The option rows the highlight may land on, in list order. */
  private readonly stepIds = computed(() =>
    this.stepGroups().flatMap((group) =>
      group.options
        .filter(({ option }) => !option.locked)
        .map(({ option }) => optionRowId(option.id)),
    ),
  );
  private readonly lockedShown = computed(() =>
    this.stepGroups().flatMap((group) =>
      group.options.filter(({ option }) => option.locked).map(({ option }) => option),
    ),
  );
  protected readonly locked = computed(() => this.lockedShown().length);
  protected readonly lockedWhy = computed(() => this.lockedShown()[0]?.locked ?? '');
  private readonly projectKey = computed(() => {
    // As the sidebar's (`boardFree`): a project's own Ideas' addresses are its project's, the organisation's Ideas' (its list under its own key included) no project's (Ideas per project design, "The web", "Workspace › Ideas").
    const key = boardFree(projectKeyOf(this.url()), this.session);
    return projectShown(key, this.projects.projects(), this.projects.failed()) ? key : null;
  });
  /** The organisation's Ideas and its saved views, read once the menu opens. */
  private readonly ideas = computed(() => {
    const key = this.session.ideasBoard()?.key;
    if (key) untracked(() => void this.views.ensure(key));
    return key ? { key, views: this.views.views(key) } : null;
  });
  private readonly projectName = computed(() => {
    const key = this.projectKey();
    return this.projects.projects()?.find((project) => project.key === key)?.name ?? key;
  });
  /** The exact key the query names (a whole key, or a bare number in the current project), upper-cased; null for anything else. */
  private readonly exact = computed(() => parseKey(this.normal(), this.projectKey())?.key ?? null);
  private readonly clientRows = computed(() =>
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
      click: this.click.value(),
      recentIssues: readRecentIssues(this.session.person()?.id),
      views: this.projectKey() === null ? null : this.views.views(this.projectKey() ?? ''),
      ideas: this.ideas(),
      projectIdeas: ideasOfProject(ideasPlaces(this.session), this.projectKey() ?? '')?.key ?? null,
      ownIdeas: ideasPlaces(this.session)
        .filter((place) => place.parentKey !== null && !place.archived)
        .map((place) => place.parentKey!),
    }),
  );
  /** The client rows with the issues the lookup and the title search found, one row per key. */
  private readonly rows = computed(() => {
    const key = this.projectKey();
    const lookup = this.lookup();
    const found = lookup?.key === this.exact() ? lookupRow(lookup, key, 0) : null;
    const hits = (this.answer()?.hits ?? []).map((hit, at) =>
      issueRow(hit, key, { group: 'issues', order: at + 1, typedOnly: true }),
    );
    return withIssues(this.clientRows(), [...(found ? [found] : []), ...hits]);
  });
  /** The list for the query, ranked; for the same query, the rows shown keep their places when late rows land. */
  private readonly ranked = linkedSignal<{ query: string; now: RankedGroups }, RankedGroups>({
    source: () => ({
      query: this.normal(),
      now: rank(this.query(), this.rows(), this.exact()),
    }),
    // The empty list keeps its one fixed order: rows that change under it (the project list answering) are ranked again.
    computation: (now, before) =>
      steady(
        before && now.query && before.source.query === now.query ? before.value : null,
        now.now,
      ),
  });
  /** No row matched once the query was searched ("No match"): the message, and New issue “…” when it may be offered. */
  private readonly missed = computed(
    () => this.normal() !== '' && !this.pending() && this.ranked().length === 0,
  );
  /** The rows the menu adds after the ranking: "All matches in Dispatch" at the end of the Issues group, and New issue “…” on a miss. */
  private readonly extra = computed(() => ({ more: this.moreRow(), create: this.createRow() }));
  /** The guide's pages for the words (help prototype, recommendation 3): their own group, last (before New issue “…” when they answer a miss), at most three, then "Search help for “…”", from two characters typed once the guide's index is read (a question no page answers still gets the search, which offers the line for an assistant); never ranked with the rest, so they never push pages or issues down. */
  private readonly helpRows = computed<RootRow[]>(() => {
    const typed = this.query().trim().replace(/\s+/g, ' ');
    if (this.normal().length < 2) return [];
    const row = (id: string, order: number, view: Omit<RootRow['view'], 'id'>, url: string) => ({
      id,
      group: 'help' as const,
      kind: 'page' as const,
      order,
      text: view.label,
      ofCurrentProject: false,
      view: { id, ...view },
      run: { kind: 'navigate' as const, url },
    });
    const index = this.help.index();
    if (!index) return [];
    const pages = searchHelp(index.pages, typed)
      .slice(0, HELP_SHOWN)
      .map(({ page, matched }, at) => {
        const where = this.helpWords()?.[page.category].name ?? '';
        return row(
          `help-${page.path.replace('/', '-')}`,
          at,
          {
            kind: 'page',
            start: { kind: 'icon', name: 'book' },
            label: page.title,
            meta: matched ? `${where} · “${matched}”` : where,
          },
          `/help/${page.path}`,
        );
      });
    return [
      ...pages,
      row(
        'help-search',
        pages.length,
        {
          kind: 'page',
          start: { kind: 'icon', name: 'search' },
          label: $localize`Search help for “${typed}:words:”`,
        },
        `/help?${new URLSearchParams({ q: typed }).toString()}`,
      ),
    ];
  });
  private readonly byId = computed(
    () =>
      new Map(
        [
          ...this.rows(),
          ...Object.values(this.extra()).filter((row) => row !== null),
          ...this.helpRows(),
        ].map((row) => [row.id, row]),
      ),
  );
  /** The groups shown, with the extra rows in place. */
  private readonly shown = computed<RankedGroups>(() => {
    const { more, create } = this.extra();
    const groups = this.ranked().map((group) =>
      group.group === 'issues' && more
        ? { ...group, rows: [...group.rows, { row: more, score: 0, marks: [] }] }
        : group,
    );
    const made: RankedGroups = create
      ? [{ group: 'project', rows: [{ row: create, score: 0, marks: [] }] }]
      : [];
    const help = this.helpRows();
    const guide: RankedGroups = help.length
      ? [{ group: 'help', rows: help.map((row) => ({ row, score: 0, marks: [] as Marks })) }]
      : [];
    // A miss the guide answers is a question (help prototype, recommendation 3): its pages come before New issue “…”, so Enter opens the first.
    return help.length > 1 ? [...groups, ...guide, ...made] : [...groups, ...made, ...guide];
  });
  /** The rows the highlight may land on, in list order: locked rows are never selected, and are not results. */
  private readonly selectable = computed(() =>
    this.shown().flatMap((group) =>
      group.rows.filter(({ row }) => !row.locked).map(({ row }) => row.id),
    ),
  );
  protected readonly count = computed(() =>
    this.top() ? this.stepIds().length : this.selectable().length,
  );
  /** Row 1, when it may be selected: while a search is pending only a row that cannot leave the project ("No fast Enter away from the project"), and New issue “…” only where it opens the dialog in place. */
  private readonly first = computed(() => {
    const id = this.selectable()[0];
    const row = id === undefined ? undefined : this.byId().get(id);
    if (!row) return null;
    if (this.pending() && !selectableWhilePending(row, this.query())) return null;
    if (row.id === 'create' && row.run.kind === 'new-issue') return null;
    return row.id;
  });
  /** The exact key's lookup answered that it does not exist: nothing is selected until the person picks a row. */
  private readonly missing = computed(
    () => this.lookup()?.state === 'missing' && this.lookup()?.key === this.exact(),
  );
  /** The selected row's id. A new query selects row 1 (when it may be selected); a re-rank (late rows, the page's commands changed) keeps the row, and when it is gone, or nothing was selected, selects row 1, or nothing once the person moved the highlight or the key is missing. */
  private readonly selected = linkedSignal<
    { query: string; ids: readonly string[]; first: string | null; missing: boolean },
    string | null
  >({
    source: () => ({
      query: this.normal(),
      ids: this.selectable(),
      first: this.first(),
      missing: this.missing(),
    }),
    computation: (now, before) => {
      if (!before || before.source.query !== now.query) return now.first;
      if (before.value !== null && now.ids.includes(before.value)) return before.value;
      return untracked(this.moved) || now.missing ? null : now.first;
    },
  });

  protected readonly view = computed<CommandPanelView>(() =>
    this.top() ? this.stepView() : this.rootView(),
  );

  /** The field's label in a step: the breadcrumb, then the step's placeholder ("Move DSP-14 to › Done: Pick a resolution"). */
  private readonly stepLabel = computed(() => {
    const level = this.top();
    const crumbs = this.levels().map((each) => each.step.crumb);
    return level
      ? `${crumbs.join(' › ')}: ${level.step.placeholder}`
      : $localize`Search or jump to`;
  });

  /** The step's message: none of its options matches the text, or else its note. */
  private readonly stepMessage = computed(() => {
    const level = this.top();
    if (!level) return null;
    const typed = level.query.trim().replace(/\s+/g, ' ');
    if (typed && this.stepGroups().length === 0)
      return {
        text: $localize`No option matches “${typed}:query:”. Clear the text to see every choice.`,
      };
    return level.step.note ? { text: level.step.note } : null;
  });

  private stepView(): CommandPanelView {
    const level = this.top() as Level;
    const selected =
      level.selected !== null && this.stepIds().includes(level.selected) ? level.selected : null;
    const option = selected === null ? undefined : this.stepOptions().get(selected);
    const committing = this.committing();
    return {
      crumbs: this.levels().map((each) => each.step.crumb),
      fieldLabel: this.stepLabel(),
      placeholder: level.step.placeholder,
      query: level.query,
      groups: this.stepGroups().map((group) => ({
        id: group.id,
        label: group.label,
        rows: group.options.map(({ option, marks }) =>
          optionView(option, marks, committing === option.id),
        ),
      })),
      selected,
      message: this.stepMessage(),
      scope: level.step.scope,
      enterVerb: option ? (option.next ? 'next step' : option.link ? 'open' : 'choose') : null,
      escapeVerb: 'back',
      listMin: this.hold(),
      slide: this.slide(),
      busy: committing !== null,
    };
  }

  private rootView(): CommandPanelView {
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
      groups: this.shown().map((group) => this.groupView(group.group, group.rows)),
      selected,
      message: this.message()?.shown ?? null,
      // Titles and keys are searched in every project the person reads, the current project's first.
      scope: name
        ? $localize`Issues in every project, ${name}:project: first`
        : $localize`Issues in every project`,
      enterVerb: row ? enterVerb(row) : null,
      escapeVerb: this.query() ? 'clear' : 'close',
      listMin: Math.max(this.listMin(), this.hold()),
      slide: this.slide(),
      busy: this.pending() || this.readingPeople(),
    };
  }

  /** The message under the field, as shown and as said: the missing key, a miss, a failed search, or the wait with nothing to show. */
  private readonly message = computed<{ shown: CommandPanelView['message']; said: string } | null>(
    () => {
      // New issue “…” follows the miss's message, so it does not count as a row shown here.
      const shown = this.ranked().length > 0;
      const lookup = this.lookup();
      if (this.missing() && lookup) {
        // Drawn as the miss is: the key in the message's own words, the reason as its quiet line.
        const text = $localize`No ${lookup.key}:key:`;
        const detail = $localize`It does not exist, or you cannot see it.`;
        return { shown: { text, detail }, said: `${text}. ${detail}` };
      }
      if (shown) return null;
      if (this.pending())
        return { shown: { text: $localize`Searching every project…`, later: true }, said: '' };
      if (!this.missed()) return null;
      // The guide found pages for the words: its group answers, not "Nothing matches".
      if (this.helpRows().length > 1) return null;
      if (this.answer()?.query === this.normal() && this.answer()?.failed) {
        const text = $localize`Titles could not be searched. Keys still open issues.`;
        return { shown: { text }, said: text };
      }
      const typed = this.query().trim().replace(/\s+/g, ' ');
      return {
        shown: {
          text: $localize`Nothing matches “${typed}:query:”`,
          // One character runs no search (see `search`): the line says what would.
          detail:
            this.normal().length >= 2
              ? $localize`Issue titles and keys are searched in every project you can see.`
              : $localize`Type 2 or more characters to search issue titles and keys.`,
        },
        said: $localize`Nothing matches ${typed}:query:.`,
      };
    },
  );

  constructor() {
    void this.projects.ensure();
    void this.help.load();
    void this.help.words().then((words) => this.helpWords.set(words));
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
      clearTimeout(this.searchTimer);
      clearTimeout(this.holdTimer);
    });
  }

  /** A plain close: focus goes back to the opener, or when it is gone or hidden, to the first opener in sight. Not while a commit waits for its answer. */
  close(): void {
    if (!this.waiting()) this.finish(true);
  }

  /** A commit waits for its answer (End the sprint, Sign out): the launcher ignores Mod+K meanwhile. */
  waiting(): boolean {
    return this.committing() !== null;
  }

  protected type(value: string): void {
    if (this.waiting()) return;
    const level = this.top();
    if (level) {
      // New text keeps the step's own choice while it still matches, else selects the first option; in a confirm (a step with a way back) it selects nothing, so no Enter commits what the text happens to match.
      const ids = shownOptions(level.step, normaliseQuery(value)).flatMap((group) =>
        group.options
          .filter(({ option }) => !option.locked)
          .map(({ option }) => optionRowId(option.id)),
      );
      const keep = level.preselect !== null && ids.includes(level.preselect);
      const confirm = level.step.groups.some((group) => group.options.some((each) => each.back));
      this.updateTop({
        query: value,
        selected: keep || !value.trim() ? level.preselect : confirm ? null : (ids[0] ?? null),
      });
      this.sayCount(SAY_TYPED_MS);
      return;
    }
    const before = this.normal();
    const height = this.listHeight();
    this.query.set(value);
    this.moved.set(false);
    if (this.normal() !== before) this.search(height);
    this.sayCount(SAY_TYPED_MS);
  }

  /** Starts the search the query calls for: the title search from 2 characters, and the lookup of an exact key, both 150 ms after the last keystroke. Pending starts now, so no fast Enter leaves the project during the debounce; the list keeps the height it had (`height`) until the query settles. */
  private search(height: number): void {
    clearTimeout(this.searchTimer);
    const run = ++this.searches;
    const text = this.normal();
    const key = this.exact();
    const titles = text.length >= 2;
    if (!titles && key === null) {
      this.settle();
      return;
    }
    this.listMin.set(Math.max(this.pending() ? this.listMin() : 0, height));
    this.pending.set(true);
    // The key is a row at once, before its answer: a fast Enter opens it.
    if (key !== null && this.lookup()?.key !== key) this.lookup.set({ key, state: 'pending' });
    this.searchTimer = setTimeout(() => {
      const current = () => run === this.searches && !this.done;
      const asked: Promise<unknown>[] = [];
      if (titles)
        asked.push(
          trackPending(this.tasks, () =>
            this.api.get(
              `/issues?text=${encodeURIComponent(text)}&limit=${SEARCH_LIMIT}`,
              issueSearchSchema,
            ),
          ).then((result) => {
            if (!current()) return;
            const hits: readonly IssueHit[] = result.ok
              ? result.data.items
              : (this.answer()?.hits ?? []);
            this.answer.set({
              query: text,
              hits,
              full: result.ok && hits.length >= SEARCH_LIMIT,
              failed: !result.ok,
            });
          }),
        );
      if (key !== null)
        asked.push(
          trackPending(this.tasks, () => this.api.get(`/issues/${key}`, issueSchema)).then(
            (result) => {
              if (!current()) return;
              if (!result.ok) {
                this.lookup.set({ key, state: result.status === 404 ? 'missing' : 'failed' });
                return;
              }
              const project = result.data.projectKey;
              const name =
                this.projects.projects()?.find((each) => each.key === project)?.name ?? project;
              this.lookup.set({
                key,
                state: 'found',
                hit: { ...result.data, project: { key: project, name } },
              });
            },
          ),
        );
      void Promise.all(asked).then(() => {
        if (!current()) return;
        this.settle();
        this.sayCount(SAY_TYPED_MS);
      });
    }, SEARCH_DEBOUNCE_MS);
  }

  /** The query has settled: nothing is pending, and the list takes its own height. */
  private settle(): void {
    this.pending.set(false);
    this.listMin.set(0);
  }

  /** The list's height on screen, its cap included (not its content's, which may pass the cap), with the message above it ("Nothing matches…", a missing key); 0 while both are hidden. The waiting message lies over the list, so it adds nothing. */
  private listHeight(): number {
    const panel = this.panel().nativeElement as HTMLElement;
    const list = panel.querySelector<HTMLElement>('[role="listbox"]')?.offsetHeight ?? 0;
    const message =
      panel.querySelector<HTMLElement>('.message:not(.later):not(:empty)')?.offsetHeight ?? 0;
    return list + message;
  }

  /** Every key in the field (the panel's `keys`). Home, End and the page keys stay the field's, Tab the focus trap's; Mod+K is the launcher's. */
  protected key(event: KeyboardEvent): void {
    if (event.isComposing) return;
    // While a commit waits for its answer nothing is typed or chosen; Tab stays the focus trap's.
    if (this.waiting()) {
      if (event.key !== 'Tab') event.preventDefault();
      return;
    }
    const level = this.top();
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        this.move(event.key === 'ArrowDown' ? 1 : -1);
        return;
      case 'Enter':
        event.preventDefault();
        // A held or bounced Enter never acts, so the one that opened a step never commits in it; nor a modified one: Mod+Enter is the create of the dialog New issue opens, so the menu taking it would let the next Mod+Enter create.
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        if (level) {
          const option =
            level.selected === null ? undefined : this.stepOptions().get(level.selected);
          if (option && this.stepIds().includes(level.selected ?? '')) void this.pick(option);
          // The step's own sentence still due would land over this one: both are said, in order.
          else if (this.levelDue) this.sayCount(0, true, level.step.nothingSelected);
          else {
            clearTimeout(this.sayTimer);
            announcePolitely(this.injector, level.step.nothingSelected, () => !this.done);
          }
        } else if (this.selected() === null && this.pending())
          announcePolitely(this.injector, $localize`Still searching`, () => !this.done);
        else this.run(this.selected());
        return;
      case 'Escape':
        event.preventDefault();
        // At the root the text is cleared in the field at once, not at the next render: a key typed right after Escape starts the new text instead of joining the old.
        if (!level && this.query()) (event.target as HTMLInputElement).value = '';
        this.escape();
        return;
      case 'Backspace':
        // In an empty field of a step, Backspace goes back one step; never on a repeat, and never at the root.
        if (level && level.query === '' && !event.repeat) {
          event.preventDefault();
          this.back();
        }
        return;
    }
  }

  /** The Escape order: back one step, else clear the text, else a plain close. */
  private escape(): void {
    if (this.waiting()) return;
    if (this.top()) this.back();
    else if (this.query()) this.type('');
    else this.close();
  }

  protected choose(id: string): void {
    if (this.waiting()) return;
    if (this.top()) {
      const option = this.stepOptions().get(id);
      if (!option) return;
      this.updateTop({ selected: id });
      void this.pick(option);
      return;
    }
    this.selected.set(id);
    this.run(id);
  }

  protected point(id: string): void {
    if (this.waiting()) return;
    if (this.top()) {
      this.updateTop({ selected: id });
      return;
    }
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

  /** Escape with focus off the field (on Back or Close): the dialog does not close itself (`disableClose`), so the Escape order runs here. An Escape that ends a composition in the field is the input method's. */
  protected escapeOutsideField(event: Event): void {
    if (event.defaultPrevented || (event as KeyboardEvent).isComposing) return;
    event.preventDefault();
    this.escape();
  }

  /** The arrows: they wrap and skip locked rows. */
  private move(by: 1 | -1): void {
    const level = this.top();
    const ids = level ? this.stepIds() : this.selectable();
    if (ids.length === 0) return;
    const at = ids.indexOf((level ? level.selected : this.selected()) ?? '');
    const next = at < 0 ? (by > 0 ? 0 : ids.length - 1) : (at + by + ids.length) % ids.length;
    if (level) {
      this.updateTop({ selected: ids[next] ?? null });
      return;
    }
    this.selected.set(ids[next] ?? null);
    this.moved.set(true);
  }

  /** Back one step (Escape, Back, Backspace in an empty field, or a confirm's way back), with that level's text and highlight as they were. */
  protected back(): void {
    if (this.waiting() || this.levels().length === 0) return;
    this.change(() => this.levels.update((levels) => levels.slice(0, -1)), 'back');
  }

  /** Opens `step` over the level shown. A search still on its way is dropped: it never changes the step, and Back shows the root without it until a new search runs. `cleared`: the verb was row 1 of an empty query and is not Move, so a committing preselection is dropped; a confirm's way back is always preselected. */
  private enter(step: CommandStep, how: { cleared: boolean; own?: boolean }): void {
    clearTimeout(this.searchTimer);
    this.searches++;
    this.settle();
    const options = step.groups
      .flatMap((group) => group.options)
      .filter((option) => !option.locked);
    const asked = options.find((option) => option.id === step.preselect);
    const chosen = options.find((option) => option.back) ?? (how.cleared ? undefined : asked);
    const preselect = chosen ? optionRowId(chosen.id) : null;
    const level: Level = { step, query: '', preselect, selected: preselect, own: how.own ?? false };
    this.change(() => this.levels.update((levels) => [...levels, level]), 'forward');
  }

  /** Changes the level shown: the list keeps the taller of the two heights while the views slide, focus goes to the field (Back may have had it), and the new level is said once it has rendered. */
  private change(apply: () => void, slide: 'forward' | 'back'): void {
    this.hold.set(Math.max(this.hold(), this.listHeight()));
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.hold.set(0), this.slideTime());
    apply();
    this.slide.set(slide);
    this.panelParts().focusField(this.top()?.query ?? this.query());
    this.sayCount(SAY_TYPED_MS, true);
  }

  /** `--dur-base` in ms, the time a step takes to slide in; 0 when it cannot be read. */
  private slideTime(): number {
    const view = this.document.defaultView;
    const value = view
      ? view.getComputedStyle(this.document.documentElement).getPropertyValue('--dur-base').trim()
      : '';
    const time = parseFloat(value);
    if (Number.isNaN(time)) return 0;
    return value.endsWith('ms') ? time : time * 1000;
  }

  private updateTop(change: Partial<Pick<Level, 'query' | 'selected'>>): void {
    this.levels.update((levels) => {
      const top = levels.at(-1);
      return top ? [...levels.slice(0, -1), { ...top, ...change }] : levels;
    });
  }

  /** An option of the step shown. Its way back goes back one step, a next step opens over it, and a commit is the only way the menu changes data: at once with a plain close, or, for an option that waits, with the menu open and busy until the answer, then closing without giving focus back (the page or the sign-in page takes it), except for the menu's own Sign out refused, which is a plain close. The success sentence is said only when the commit answers that it saved. */
  private async pick(option: CommandOption): Promise<void> {
    if (option.locked || this.waiting()) return;
    if (option.back) {
      this.back();
      return;
    }
    if (option.next) {
      this.enter(option.next(), { cleared: false });
      return;
    }
    if (option.link) {
      void this.jump(option.link);
      return;
    }
    const commit = option.commit;
    if (!commit) return;
    const own = this.top()?.own ?? false;
    let saved: boolean;
    if (option.waits) {
      this.committing.set(option.id);
      // As a busy button does: the row's busy words are said once the wait has lasted.
      const busy = setTimeout(
        () =>
          announcePolitely(
            this.injector,
            option.busy ?? '',
            () => !this.done && this.committing() === option.id,
          ),
        BUSY_DELAY_MS,
      );
      saved = await commit().catch(() => false);
      clearTimeout(busy);
      this.committing.set(null);
      this.finish(!saved && own);
    } else {
      this.finish(true);
      saved = await commit().catch(() => false);
    }
    if (saved && option.said) announcePolitely(this.injector, option.said);
  }

  /** Sign out's confirm (design 2026-11-24, the actions table): Stay signed in first and selected, Sign out waits for the server; a refusal says the user menu's sentence in a toast. */
  private signOutStep(): CommandStep {
    return {
      crumb: $localize`Sign out of wilco?`,
      placeholder: $localize`Confirm`,
      scope: $localize`Signed in as ${this.session.person()?.name ?? ''}:name:`,
      note: $localize`Unsaved description and comment drafts on this browser are dropped.`,
      groups: [
        {
          label: '',
          options: [
            {
              id: 'stay',
              label: $localize`Stay signed in`,
              glyph: { kind: 'icon', name: 'chevron-left' },
              back: true,
            },
            {
              id: 'sign-out',
              label: $localize`Sign out`,
              glyph: { kind: 'icon', name: 'sign-out' },
              waits: true,
              busy: $localize`Signing out…`,
              commit: async () => {
                const signedOut = await this.session.signOut();
                if (!signedOut) this.toasts.show($localize`Could not sign out. Try again.`);
                return signedOut;
              },
            },
          ],
        },
      ],
      preselect: 'stay',
      nothingSelected: $localize`Choose Stay signed in or Sign out.`,
    };
  }

  /** Issues assigned to…: the project's people are read when the row is run (the menu holds none), with the disabled people who still hold issues there, as the Assignee filter reads them; then its step opens; a failure is said in a toast and the menu stays as it was. */
  private async assigned(key: string, name: string): Promise<void> {
    if (this.readingPeople()) return;
    this.readingPeople.set(true);
    const result = await trackPending(this.tasks, () =>
      this.api.get(`/projects/${encodeURIComponent(key)}/people?holders=1`, projectPeopleSchema),
    );
    this.readingPeople.set(false);
    if (this.done || this.top()) return;
    if (!result.ok) {
      this.toasts.show($localize`The people of ${name}:project: could not be loaded. Try again.`);
      return;
    }
    const me = this.session.person()?.id ?? null;
    this.enter(assignedStep({ key, name }, result.data, me), { cleared: false });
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
      case 'click':
        this.close();
        this.click.change(run.to);
        return;
      case 'navigate':
        void this.jump(run.url);
        return;
      case 'verb':
        if (run.verb.step) {
          // Row 1 of an empty query opens with nothing to commit selected, unless it is Move: ⌘K ↵ ↵ is learnt as Move.
          const first = this.normal() === '' && this.selectable()[0] === row.id;
          this.enter(run.verb.step(), { cleared: first && run.verb.id !== 'move' });
        } else this.verb(run.verb, run.title ?? null);
        return;
      case 'sign-out':
        this.enter(this.signOutStep(), { cleared: false, own: true });
        return;
      case 'assigned':
        void this.assigned(run.projectKey, run.projectName);
        return;
      case 'inert':
        return;
      case 'new-issue':
        // The Issues page of the project takes the request once it has loaded, and opens its dialog; a cancelled or failed jump drops it.
        this.registry.newIssueRequest.set({ projectKey: run.projectKey, title: run.title ?? null });
        void this.jump(`/projects/${run.projectKey}/issues`);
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
  private verb(verb: CommandVerb, title: string | null): void {
    this.finish(verb.id === 'copy');
    const returnTo = this.data.returnTo;
    void this.closed.then(() => verb.open?.({ title, returnTo }));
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

  /** Says the result count, or the message in its place, once the list has settled; a newer call replaces one still due, and a search still on its way says it when it lands. `level`: a step was entered or left, so the field's label comes first, then a step's note, then its counts with the locked options apart ("Move DSP-14 to: Pick a status. 3 results, 4 not allowed from Code review."). */
  private sayCount(after: number, level = false, then = ''): void {
    clearTimeout(this.sayTimer);
    this.levelDue = level;
    this.sayTimer = setTimeout(() => {
      this.levelDue = false;
      if (this.done || this.pending()) return;
      const step = this.top();
      const words = (element: ElementRef<HTMLElement>) =>
        element.nativeElement.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      let text: string;
      if (step && level)
        text = [`${this.stepLabel()}.`, step.step.note, `${words(this.stepText())}.`, then]
          .filter(Boolean)
          .join(' ');
      else if (step)
        text =
          (this.stepGroups().length ? '' : this.stepMessage()?.text) || words(this.countText());
      else {
        const said = this.message()?.said || words(this.countText());
        text = level ? `${this.stepLabel()}. ${said}` : said;
      }
      if (text) announcePolitely(this.injector, text, () => !this.done);
    }, after);
  }

  /** "All matches in Dispatch", at the end of the Issues group once the search answered: when the answer was full (there may be more), or a match of the current project is not in the group (the 7 were full, with rows shown before it landed among them). It opens the project's Issues list searched for the same words. */
  private moreRow(): RootRow | null {
    const key = this.projectKey();
    const answer = this.answer();
    if (
      key === null ||
      this.pending() ||
      !answer ||
      answer.failed ||
      answer.query !== this.normal()
    )
      return null;
    const shown = new Set(
      this.ranked()
        .find((group) => group.group === 'issues')
        ?.rows.map(({ row }) => row.id),
    );
    const hidden = answer.hits.some(
      (hit) => hit.key.startsWith(`${key}-`) && !shown.has(issueRowId(hit.key)),
    );
    if (!answer.full && !hidden) return null;
    const label = $localize`All matches in ${this.projectName()}:project:`;
    const text = this.query().trim().replace(/\s+/g, ' ');
    return {
      id: 'more',
      kind: 'page',
      group: 'issues',
      order: 0,
      text: label,
      ofCurrentProject: true,
      view: { id: 'more', kind: 'more', start: { kind: 'icon', name: 'issues' }, label },
      run: { kind: 'navigate', url: `/projects/${key}/issues?text=${encodeURIComponent(text)}` },
    };
  }

  /** New issue “…” on a miss ("No match"): only for free text (not a key, a bare number or a lookup) with a current project you may create in; it runs the page's New issue where the page has its button (selected), else the menu's own, which opens Issues (not selected). The title is the typed text as typed, up to 100 characters. */
  private createRow(): RootRow | null {
    const key = this.projectKey();
    if (!this.missed() || key === null || parseKey(this.normal(), key) !== null) return null;
    if (this.answer()?.query === this.normal() && this.answer()?.failed) return null;
    const own = this.clientRows().find((row) => row.id === 'verb-new-issue');
    if (!own || (own.run.kind !== 'verb' && own.run.kind !== 'new-issue')) return null;
    const title = this.query().trim().replace(/\s+/g, ' ').slice(0, 100);
    const words = title.length > TITLE_SHOWN ? `${title.slice(0, TITLE_SHOWN).trimEnd()}…` : title;
    const label = $localize`New issue “${words}:title:”`;
    const inPlace = own.run.kind === 'verb';
    return {
      id: 'create',
      kind: 'action',
      group: 'project',
      order: 0,
      text: label,
      ofCurrentProject: true,
      view: {
        id: 'create',
        kind: 'create',
        start: { kind: 'icon', name: 'plus' },
        label,
        ...(inPlace ? {} : { meta: $localize`Opens Issues in ${this.projectName()}:project:` }),
      },
      run: { ...own.run, title },
    };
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
      case 'issues':
        // "Issues in Dispatch" while every row is the current project's, "Issues" once others are there.
        return this.projectKey() !== null &&
          ranked.every(({ row }) => !row.issue || row.issue.inCurrentProject)
          ? $localize`Issues in ${this.projectName()}:project:`
          : $localize`Issues`;
      case 'recent':
        return $localize`Recent`;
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
      case 'help':
        return $localize`Help`;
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
  if (row.run.kind === 'inert') return null;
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
  const ref = openDialog<unknown, MenuData, CommandMenu>(injector.get(Dialog), CommandMenu, {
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
    // The menu's own close, which a waiting commit refuses; the dialog's only before the menu exists.
    close: () => (ref.componentInstance ? ref.componentInstance.close() : ref.close()),
    closed: firstValueFrom(ref.closed).then(() => undefined),
    waiting: () => ref.componentInstance?.waiting() ?? false,
  };
}

/** A step option's row id: unique in the panel, with no whitespace, apart from the root's ids. */
const optionRowId = (id: string) => `option-${id.replace(/\s+/g, '-')}`;

function shownOptions(step: CommandStep, query: string): ShownGroup[] {
  return step.groups
    .map((group, at) => ({
      id: `step-${at}`,
      label: group.label,
      options: group.options
        .map((option, order) => {
          const text = option.sub ? `${option.label} ${option.sub}` : option.label;
          const found = query ? scoreText(query, text) : { score: 0, marks: [] };
          return found && { option, order, score: found.score, marks: found.marks };
        })
        .filter((each) => each !== null)
        .sort((a, b) => b.score - a.score || a.order - b.order)
        .map(({ option, marks }) => ({ option, marks })),
    }))
    .filter((group) => group.options.length > 0);
}

/** One option as its row draws it: the target's glyph, the name and its quiet sub, the meta or, while it waits, its busy words; a chevron for a next step; a lock and the hidden reason for a locked one. */
function optionView(option: CommandOption, marks: Marks, busy: boolean): CommandRowView {
  return {
    id: optionRowId(option.id),
    kind: 'option',
    start: optionGlyph(option.glyph),
    label: option.label,
    marks: inLabel(marks, option.label.length),
    ...(option.sub ? { sub: option.sub } : {}),
    ...(busy
      ? { busy: true, meta: option.busy ?? '' }
      : option.meta
        ? { meta: option.meta }
        : option.daysLeft !== undefined
          ? { daysLeft: option.daysLeft }
          : {}),
    ...(option.next ? { chevron: true } : {}),
    ...(option.locked ? { locked: true, hidden: option.locked } : {}),
  };
}

/** A status glyph, a face at 20 px, or an icon; an option with none (a resolution) draws the check, as the styleguide's resolution step does. */
function optionGlyph(glyph: CommandOption['glyph']): CommandGlyph {
  switch (glyph?.kind) {
    case 'icon':
      return { kind: 'icon', name: glyph.name as IconName };
    case 'status':
      return glyph;
    case 'person':
      return { kind: 'person', person: glyph.person, size: 20 };
    case 'epic':
      return glyph;
    default:
      return { kind: 'icon', name: 'check' };
  }
}
