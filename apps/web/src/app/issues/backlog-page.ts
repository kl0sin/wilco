import { Dialog } from '@angular/cdk/dialog';
import { Location, NgTemplateOutlet } from '@angular/common';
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
  input,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { OPEN_SPRINTS_CAP, type IssueListItem, type Place, type Sprint } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
import { addDays, daysBetween, daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { CommandRegistry, type CommandVerb } from '../commands/command-registry';
import {
  NewIssueButton,
  newIssueVerb,
  type NewIssueCreated,
  type NewIssueSubmit,
} from './new-issue';
import { BacklogGroup } from './backlog-group';
import { BacklogList, motionName, type Moved } from './backlog-list';
import { readClosed, readView, rememberClosed, rememberView } from './backlog-view';
import {
  PLAN_MESSAGES,
  backSentence,
  moveSentence,
  undoMessage,
  undoMovedAlready,
  undoNotSaved,
  undoWithdrawn,
} from './backlog-messages';
import {
  BacklogStore,
  type BacklogView,
  type PlanOutcome,
  type SprintOutcome,
} from './backlog.store';
import { IssueList } from './issue-list';
import {
  groupOf,
  inBacklog,
  isGroup,
  movable,
  NO_EPIC,
  placeForDrop,
  type GroupId,
  type ListId,
} from './placement';
import { PointerDrag, type DragDrop } from './pointer-drag';
import { mayWork } from '../session/project-role';
import { SprintCard } from './sprint-card';
import { openSprintDialog, type SprintAnswer, type SprintDialogMode } from './sprint-dialog';
import { QuietMeter } from './quiet-meter';
import { TypeTiles } from './type-tiles';

/** Below the split the panes stack and drag is off (plan decision 31). */
const SPLIT = '(width < 900px)';
const CONFLICT = $localize`This sprint changed while you were editing. Your change was not saved.`;
const NOT_RUNNING = $localize`This sprint is no longer running. The sprints were loaded again.`;
const TEN = $localize`Ten sprints are planned. Plan more when one ends.`;
const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;
const UNDO = $localize`Undo`;
/** The leads (epics design): today's in a project with no epic-level type; One list's and the grouped view's where there is one; and the grouped view's when the project has no epic yet. */
const LEAD = $localize`Your order: what is on top is worked on next.`;
const LEAD_ONE = $localize`Your order: the first issue is worked on next; epics set the order of the groups.`;
const LEAD_GROUPED = $localize`By epic, in the epics’ order; inside each, your order. The top is not always what is next.`;
const LEAD_NO_EPICS = $localize`No epics yet. New issue with the type Epic makes one.`;
const VIEWS: readonly { view: BacklogView; label: string }[] = [
  { view: 'grouped', label: $localize`Grouped by epic` },
  { view: 'one', label: $localize`One list` },
];

/** The Undo of one drag (undo design): the server puts back what the drag wrote, named by the drag's own request (`drag`'s `move`); the rest is for the screen and the sentences. */
interface BacklogUndo {
  key: string;
  /** The list it was in, and where in it: after the row above it, or the top. */
  from: ListId;
  place: Place;
  above: string | null;
  /** The list the drag put it in. */
  to: ListId;
  drag?: Promise<PlanOutcome>;
  /** The drag was answered: a read that no longer shows the row in `to` takes the offer back. */
  answered?: boolean;
}
const words = (list: string) =>
  list
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);

/** The backlog page (`/projects/:key/backlog`, plan Task 12, backlog-c frames 01 to 10): the container. It loads the project's backlog and open sprints through its own `BacklogStore`, shows them in two panes under the one heading, creates issues with the New issue dialog (a new issue goes to the bottom of the backlog: plan decision 9) and turns the store's outcomes into toasts and announcements (design system 7.2). Who may plan follows the role in the project and an archive, as on the issue pages (`mayWork`). */
@Component({
  selector: 'app-backlog-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LinkDirective,
    Icon,
    Page,
    PageHeader,
    PageState,
    Banner,
    NewIssueButton,
    IssueList,
    BacklogList,
    BacklogGroup,
    SprintCard,
    ButtonDirective,
    TypeTiles,
    QuietMeter,
  ],
  providers: [BacklogStore],
  templateUrl: './backlog-page.html',
  styleUrl: './backlog-page.css',
})
export class BacklogPage {
  readonly key = input.required<string>();
  protected readonly store = inject(BacklogStore);
  private readonly toasts = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly appRef = inject(ApplicationRef);
  /** Below the split (900 px): drag off, Move to is the way. */
  protected readonly narrow = signal(false);
  private readonly lists = viewChildren(BacklogList);
  private readonly cards = viewChildren(SprintCard);
  private readonly groupCards = viewChildren(BacklogGroup);
  /** The view chosen in this browser (the switch's pressed button); what is shown is the store's `view`. */
  protected readonly chosen = signal<BacklogView>(readView());
  /** The closed folds of this project, remembered in this browser. */
  private readonly closed = signal<ReadonlySet<GroupId>>(new Set());
  protected readonly views = VIEWS;
  /** One list while the epics did not load. */
  protected readonly pressed = computed(() => (this.store.epicsFailed() ? 'one' : this.chosen()));
  /** Grouped by epic shown; before the first load, the view chosen. */
  protected readonly grouped = computed(() =>
    this.store.state() === 'ready' ? this.store.view() === 'grouped' : this.chosen() === 'grouped',
  );
  protected readonly lead = computed(() => {
    if (this.store.project() && !this.epics()) return LEAD;
    if (!this.grouped()) return LEAD_ONE;
    const epics = this.store.epics();
    return epics && !epics.items.length && epics.nextCursor === null ? LEAD_NO_EPICS : LEAD_GROUPED;
  });
  /** Each epic's group in the epics' order, then "No epic": its rows (null while not here), its fold, whether it failed and has more. */
  protected readonly groups = computed(() => {
    const lists = this.store.lists();
    const cursors = this.store.cursors();
    const failed = this.store.failedGroups();
    const closed = this.closed();
    const epics = this.store.epics()?.items ?? [];
    return [...epics.map((epic) => ({ id: groupOf(epic), epic })), { id: NO_EPIC, epic: null }].map(
      ({ id, epic }) => ({
        id,
        epic,
        items: lists.get(id) ?? null,
        open: !closed.has(id),
        failed: failed.has(id),
        hasMore: (cursors.get(id) ?? null) !== null,
      }),
    );
  });
  private readonly dialog = inject(Dialog);
  private readonly confirmDialog = inject(ConfirmDialog);
  /** The page left (a dialog may close after it). */
  private left = false;
  /** The drag the toast's Undo puts back: only the last drag's, and only while the toast offers it (every later move takes it back). */
  private undoable: BacklogUndo | null = null;
  /** "Skip to sprints" as this page's own address, so a middle click or Copy link keeps to the backlog (a bare fragment resolves against the base, `/`). */
  protected readonly skipHref = computed(() =>
    this.location.prepareExternalUrl(
      `/projects/${encodeURIComponent(this.key())}/backlog#wl-sprints-pane`,
    ),
  );
  protected readonly retry = new Retry();
  /** Planning needs the right to work in the project, and no archive (M7 decision 17): New issue and, later, the handles, Move to and the sprint actions follow it. */
  protected readonly mayPlan = computed(() => mayWork(this.store.project()));
  /** The project has an epic-level type: the rows name their epics (epics design). */
  protected readonly epics = computed(
    () => this.store.project()?.types.some((type) => type.level === 'epic') ?? false,
  );
  /** The dialog creates through the store: the new row goes to the bottom of the backlog when its last page is loaded (plan decision 9). */
  protected readonly submit: NewIssueSubmit = (body) => this.store.add(body);
  protected readonly backlog = computed(() => this.store.lists().get('backlog') ?? []);
  /** Each open sprint with the one before it, its rows and whether it has more. */
  protected readonly sprintLists = computed(() => {
    const lists = this.store.lists();
    const cursors = this.store.cursors();
    const sprints = this.store.sprints()?.sprints ?? [];
    return sprints.map((sprint, i) => ({
      sprint,
      previous: sprints[i - 1] ?? null,
      items: lists.get(sprint.number) ?? [],
      hasMore: (cursors.get(sprint.number) ?? null) !== null,
    }));
  });
  /** Ten open sprints: "Plan next sprint" gives way to the sentence that says why (plan decisions 13, 34). */
  protected readonly full = computed(
    () => (this.store.sprints()?.sprints.length ?? 0) >= OPEN_SPRINTS_CAP,
  );
  protected readonly ten = TEN;
  /** "Sprint 14 ended on Thu 26 Nov.", for seven days after it ended (sprint frame 16). */
  protected readonly ended = computed(() => {
    const list = this.store.sprints();
    const last = list?.lastEnded;
    if (!list || !last || addDays(last.endDate, 7) < list.today) return null;
    const day = formatDay(last.endDate);
    return $localize`${last.name}:name: ended on ${day}:day:.`;
  });

  /** The header's New issue, shown while the person may add issues; the command menu opens it. */
  private readonly newIssue = viewChild(NewIssueButton);

  constructor() {
    // The command menu offers what the page shows: New issue and the Plan button exactly while they show, and End the sprint while a sprint runs.
    inject(CommandRegistry).provide(
      computed(() => ({
        verbs: this.mayPlan() ? [newIssueVerb(this.newIssue), ...this.sprintVerbs()] : [],
      })),
      inject(DestroyRef),
    );
    let drag: PointerDrag<IssueListItem, ListId> | null = null;
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      drag?.destroy();
    });
    afterNextRender(() => (drag = new PointerDrag(this.host, this.dragHooks())), {
      injector: this.injector,
    });
    if (typeof matchMedia === 'function') {
      const query = matchMedia(SPLIT);
      this.narrow.set(query.matches);
      const follow = (event: MediaQueryListEvent) => this.narrow.set(event.matches);
      query.addEventListener('change', follow);
      inject(DestroyRef).onDestroy(() => query.removeEventListener('change', follow));
    }
    // A read that no longer shows the row in the list the drag put it in takes the toast's Undo back and says so: the server would refuse it.
    effect(() => {
      const lists = this.store.lists();
      untracked(() => {
        const back = this.undoable;
        if (!back?.answered || this.folded(back.to)) return;
        if ((lists.get(back.to) ?? []).some((item) => item.key === back.key)) return;
        this.withdrawUndo(back, undoWithdrawn(back.key));
      });
    });
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another project: a Try again still on its way for the last one no longer holds this one.
        this.retry.forget();
        const closed = readClosed(key);
        this.closed.set(new Set(closed));
        void this.store.load(key, { view: this.chosen(), closed });
      });
    });
  }

  /** Moves issues and says what went wrong (plan decision 27): a refused move puts the lists back as the server has them, and its sentence is a toast; a move given up says nothing. The rows' drag, Alt+Arrow and Move to call it (plan Task 13). */
  async move(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome> {
    const outcome = await this.store.place(keys, to, place);
    if (!outcome.ok && outcome.reason !== 'dropped')
      this.toasts.show(PLAN_MESSAGES[outcome.reason]);
    return outcome;
  }

  /** A move asked for on a list (plan decisions 29, 30): a drag says where the row went in a toast with Undo (undo design, the board's pattern), Alt+Arrow and Move to by the announcer, and take back the Undo of the drag before. Alt+Arrow and Move to slide the rows of the lists it touches and keep focus on the moved row (its link after Alt+Arrow, its handle in its new list after Move to, or that list's heading when the row landed past its loaded rows); a drop does neither (the drag flies the row into its slot and focuses it there), except onto the folded active sprint, which shows no row: focus goes to its heading. A refused move is put back and the lists are read again: focus goes to the moved row if a list still shows it, else to the heading of the list it was in (after a drop, only when focus went with the row). Nothing is focused once the page has gone. */
  protected async moved({ keys, from, to, place, how }: Moved): Promise<void> {
    const key = keys[0] ?? '';
    const sprint = this.store.sprints()?.sprints.find((each) => each.number === to);
    const sentence = moveSentence(key, from === to, place, sprint?.name ?? null);
    const on = how === 'step' ? 'link' : 'handle';
    let outcome: Promise<PlanOutcome>;
    if (how === 'drag') {
      const back = keys.length === 1 ? this.undoOf(key, from, to) : null;
      this.undoable = back;
      this.toasts.show(
        sentence,
        'done',
        undefined,
        back ? { label: UNDO, run: () => void this.undo(back) } : undefined,
      );
      outcome = this.move(keys, to, place);
      if (back) back.drag = outcome;
      void outcome.then((done) => {
        if (this.undoable !== back || !back || !done.ok) return;
        // A drag that wrote nothing has nothing to put back.
        if (done.move === undefined) this.withdrawUndo(back);
        else back.answered = true;
      });
      // The folded sprint shows no row to go with: focus goes to its heading, as after Move to, unless the pointer put it somewhere.
      if (sprint?.state === 'active')
        afterNextRender(
          () => {
            const focused = document.activeElement;
            if (!this.left && (!focused || focused === document.body)) this.focusListHeading(to);
          },
          { injector: this.injector },
        );
    } else {
      this.undoable = null;
      this.toasts.withdraw();
      announcePolitely(this.injector, sentence);
      outcome = Promise.resolve({ ok: true });
      await withReorderMotion(
        () => {
          outcome = this.move(keys, to, place);
          afterNextRender(
            () => {
              if (!this.focusRow(key, on)) this.focusListHeading(to);
            },
            { injector: this.injector },
          );
        },
        this.appRef,
        reducedMotion(),
        [...new Set([motionName(from), motionName(to)])],
      );
    }
    if ((await outcome).ok || this.left) return;
    afterNextRender(
      () => {
        // A drop leaves focus where the pointer put it, unless it went with the row (on the row, which the rollback moves, or dropped to the page).
        const active = document.activeElement;
        if (
          how === 'drag' &&
          active &&
          active !== document.body &&
          !active.closest(`li[data-key="${key}"]`)
        )
          return;
        if (!this.focusRow(key, on)) this.focusListHeading(from);
      },
      { injector: this.injector },
    );
  }

  /** Where the row `key` is before it moves from `from` to `to`: the open row above it in its list, or the top. */
  private undoOf(key: string, from: ListId, to: ListId): BacklogUndo {
    const open = movable(this.store.lists().get(from) ?? []);
    const above = open[open.findIndex((item) => item.key === key) - 1]?.key ?? null;
    return { key, from, to, above, place: above === null ? { at: 'top' } : { after: above } };
  }

  /** The active sprint's list, which the backlog folds: it shows no row. */
  private folded(id: ListId): boolean {
    return this.store.sprints()?.sprints.find((each) => each.number === id)?.state === 'active';
  }

  /** Takes a standing Undo back: the toast keeps its sentence (or says `why`), and focus on its button goes to the row. */
  private withdrawUndo(back: BacklogUndo, why?: string): void {
    this.undoable = null;
    if (this.toasts.current()?.action?.label !== UNDO) return;
    const held = !!document.activeElement?.closest('app-toasts');
    if (why) this.toasts.show(why, 'done');
    else this.toasts.withdraw();
    if (held) this.focusAfter(back.key, back.to);
  }

  /** Undo in a drag's toast (undo design): the row shows back where it was at once, and the store sends the drag's own move after it, so the server puts back exactly what the drag wrote, or refuses when anything changed since. A row a list already shows elsewhere sends nothing. Said in a toast either way, with focus on the row's handle in its old place (the button it had is gone), or its list's heading. */
  private async undo(back: BacklogUndo): Promise<void> {
    if (this.undoable !== back || !back.drag) return;
    this.undoable = null;
    const { key, from, to } = back;
    if (!this.folded(to) && !(this.store.lists().get(to) ?? []).some((item) => item.key === key)) {
      this.toasts.show(undoMovedAlready(key));
      this.focusAfter(key, to);
      return;
    }
    const name = inBacklog(from)
      ? null
      : (this.store.sprints()?.sprints.find((each) => each.number === from)?.name ?? null);
    this.toasts.show(backSentence(key, from === to, back.above, name), 'done');
    const drag = back.drag;
    let outcome: Promise<Awaited<ReturnType<BacklogStore['undo']>>> = Promise.resolve({ ok: true });
    await withReorderMotion(
      () => {
        outcome = this.store.undo(key, from, back.place, drag);
        this.focusAfter(key, from);
      },
      this.appRef,
      reducedMotion(),
      [...new Set([motionName(from), motionName(to)])],
    );
    const done = await outcome;
    if (this.left) return;
    if (done.ok) {
      // Out of the folded sprint, which shows no row: the lists are read so it shows where it went back.
      if (![...this.store.lists().values()].flat().some((item) => item.key === key)) {
        await this.store.refresh();
        if (!this.left) this.focusAfter(key, from);
      }
      return;
    }
    if (done.reason === 'dropped') return;
    if (done.reason === 'not_saved') {
      // Nothing changed: the same Undo is offered again with "Try again".
      this.undoable = back;
      this.toasts.show(undoNotSaved(key), 'failure', undefined, {
        label: UNDO,
        run: () => void this.undo(back),
      });
    } else
      this.toasts.show(
        undoMessage(done.reason, 'backlog', key, {
          ...(done.sprint ? { sprint: done.sprint } : {}),
          ...(done.epic ? { epic: done.epic } : {}),
        }),
      );
    this.focusAfter(key, from);
  }

  /** After the next render, focus on the row `key`'s handle wherever a list shows it, else on the heading of `fallback`. */
  private focusAfter(key: string, fallback: ListId): void {
    afterNextRender(
      () => {
        if (!this.left && !this.focusRow(key, 'handle')) this.focusListHeading(fallback);
      },
      { injector: this.injector },
    );
  }

  /** What the page's drag asks (`PointerDrag`, the board's language): the rows the lists show, the lists their zones stand for, whether a pick-up may start (a person who may plan, from 900 px), how far the lifted row leans, and where a drop goes. */
  private dragHooks() {
    return {
      card: (key: string) =>
        [...this.store.lists().values()].flat().find((item) => item.key === key),
      status: (id: string): ListId | undefined =>
        id === 'backlog'
          ? 'backlog'
          : this.store.sprints()?.sprints.find((sprint) => String(sprint.number) === id)?.number,
      accepts: () => true,
      enabled: () => this.mayPlan() && !this.narrow(),
      reduced: reducedMotion,
      lifted: () => undefined,
      dropped: (drop: DragDrop<IssueListItem, ListId>) => this.dropped(drop),
      landed: () => undefined,
      render: () => this.appRef.tick(),
      tilt: 0.5,
      handle: 'app-backlog-handle',
    };
  }

  /** A drop: after the open row above its preview at release, else before the one below it, else at `index` of the target's open rows (done rows are no slot), so lists read again during the flight do not shift it; at the bottom of the folded active sprint, which shows none; nothing for a release outside every list, a return, or a drop where the row was. */
  protected dropped({
    card,
    to,
    index,
    within,
    previousIndex,
    outside,
    above,
    below,
  }: DragDrop<IssueListItem, ListId>): void {
    if (outside || (within && index === previousIndex)) return;
    const lists = this.store.lists();
    const from = [...lists].find(([, items]) => items.some((item) => item.key === card.key))?.[0];
    if (from === undefined) return;
    const folded =
      this.store.sprints()?.sprints.find((each) => each.number === to)?.state === 'active';
    const open = movable(lists.get(to) ?? []).filter((item) => item.key !== card.key);
    const shows = (key?: string): key is string => open.some((item) => item.key === key);
    const place: Place = folded
      ? { at: 'bottom' }
      : shows(above)
        ? { after: above }
        : shows(below)
          ? { before: below }
          : placeForDrop(open, Math.min(index, open.length));
    void this.moved({ keys: [card.key], from, to, place, how: 'drag' });
  }

  /** Focus on the row `key` wherever a list shows it. */
  private focusRow(key: string, on: 'link' | 'handle'): boolean {
    return (
      this.lists().some((list) => list.focusRow(key, on)) ||
      this.groupCards().some((group) => group.focusRow(key, on)) ||
      this.cards().some((card) => card.focusRow(key, on))
    );
  }

  /** Focus on the heading of the list `id`; on the sprints' heading when that sprint's card is gone (it ended meanwhile). */
  private focusListHeading(id: ListId): void {
    const holder =
      id === 'backlog'
        ? this.lists().find((list) => list.id() === id)
        : isGroup(id)
          ? this.groupCards().find((group) => group.id() === id)
          : this.cards().find((card) => card.sprint().number === id);
    if (holder) holder.focusHeading();
    else this.host.querySelector<HTMLElement>('#wl-sprints-pane')?.focus();
  }

  /** The command menu's sprint verbs, for a person who may plan (design 2026-11-24, the actions table): Plan a sprint or Plan next sprint with the words of the button the sprint pane shows, exactly while it shows one, opening the page's dialog; End the sprint, found only by its phrases, as a confirm whose way back, Keep it running, comes first and is selected, and whose end waits for the page's `endNow`. */
  private sprintVerbs(): CommandVerb[] {
    const list = !this.retry.busy() && this.store.state() === 'ready' ? this.store.sprints() : null;
    if (!list) return [];
    const verbs: CommandVerb[] = [];
    if (!this.full())
      verbs.push({
        id: 'plan-sprint',
        label: list.sprints.length ? $localize`Plan next sprint` : $localize`Plan a sprint`,
        synonyms: words($localize`plan a sprint, plan next sprint, new sprint, sprint`),
        icon: 'sprint',
        open: () => void this.planSprint({ fromMenu: true }),
      });
    const sprint = list.sprints.find((each) => each.state === 'active');
    if (sprint) {
      const name = sprint.name;
      const label = $localize`End ${name}:name: now`;
      verbs.push({
        id: 'end-sprint',
        label: $localize`End ${name}:name: now…`,
        synonyms: [],
        icon: 'sprint',
        // The sprint card's words: "Last day" on its last day, else its working days left.
        ...(list.today === sprint.endDate
          ? { meta: $localize`Last day` }
          : { daysLeft: daysLeft(list.today, sprint.endDate) }),
        typedOnly: {
          phrases: [
            label,
            ...words(
              $localize`end the sprint, end sprint, finish sprint, complete sprint, close sprint`,
            ),
          ],
        },
        step: () => ({
          crumb: $localize`End ${name}:name: now?`,
          placeholder: $localize`Confirm`,
          scope: $localize`${name}:name: ends on ${formatDay(sprint.endDate)}:day:`,
          note: this.endBody(sprint),
          groups: [
            {
              label: '',
              options: [
                {
                  id: 'keep',
                  label: $localize`Keep it running`,
                  glyph: { kind: 'icon', name: 'chevron-left' },
                  back: true,
                },
                {
                  id: 'end',
                  label,
                  glyph: { kind: 'icon', name: 'sprint' },
                  waits: true,
                  busy: $localize`Ending the sprint…`,
                  commit: () => this.endNow(sprint),
                },
              ],
            },
          ],
          preselect: 'keep',
          nothingSelected: $localize`Choose Keep it running or End ${name}:name: now.`,
        }),
      });
    }
    return verbs;
  }

  /** "Plan a sprint" or "Plan next sprint" (plan decision 13): the first names its first day (the next Monday proposed), a later one begins the day after the last open sprint ends and keeps its length when that is whole weeks. From the command menu the dialog ignores the menu's Enter (`fromMenu`). */
  protected async planSprint(how: { fromMenu?: true } = {}): Promise<void> {
    const list = this.store.sprints();
    if (!list) return;
    const last = list.sprints.at(-1) ?? null;
    const days = last ? daysBetween(last.startDate, last.endDate) + 1 : 14;
    const weeks = days % 7 === 0 && days / 7 >= 1 && days / 7 <= 4 ? days / 7 : 2;
    const highest = Math.max(
      0,
      ...list.sprints.map((sprint) => sprint.number),
      list.lastEnded?.number ?? 0,
    );
    let planned = false;
    await this.openDialog(
      { mode: 'plan', chainedAfter: last, weeks, nextNumber: highest + 1, today: list.today },
      async (body) => {
        const outcome = await this.store.planSprint(body);
        planned = outcome.ok;
        return outcome;
      },
      how,
    );
    // The new card is what a sighted person sees: a screen reader hears it.
    const name = this.store.sprints()?.sprints.at(-1)?.name;
    if (planned && name && !this.left)
      announcePolitely(this.injector, $localize`${name}:name: is planned.`);
  }

  /** "Edit sprint" or Edit (plan decision 14): name, goal and the last day of any open sprint; the first day only of the first sprint when it has not begun. */
  protected async editSprint(sprint: Sprint): Promise<void> {
    const list = this.store.sprints();
    if (!list) return;
    const index = list.sprints.findIndex((each) => each.number === sprint.number);
    await this.openDialog(
      {
        mode: 'edit',
        sprint,
        first: index === 0 && sprint.state === 'planned',
        later: index < list.sprints.length - 1,
        today: list.today,
      },
      (body) =>
        this.store.changeSprint(sprint.number, body as Parameters<BacklogStore['changeSprint']>[1]),
    );
  }

  private async openDialog(
    mode: SprintDialogMode,
    send: (body: Parameters<BacklogStore['planSprint']>[0]) => Promise<SprintOutcome>,
    how: { fromMenu?: true } = {},
  ): Promise<void> {
    await openSprintDialog(this.dialog, {
      ...mode,
      ...(how.fromMenu ? { fromMenu: how.fromMenu } : {}),
      submit: async (body) => this.answer(await send(body)),
    });
    // The button that opened it may be gone (ten sprints now, or the sprint ended): focus goes to the sprints' heading.
    if (this.left) return;
    refocusAfterRender(this.injector, this.host, () => this.host.querySelector('#wl-sprints-pane'));
  }

  /** What the dialog does with an outcome: closes on success; keeps what was typed and says each refused field or the conflict; closes and says the rest as a toast (the page was read again). */
  private answer(outcome: SprintOutcome): SprintAnswer {
    if (outcome.ok) return null;
    switch (outcome.reason) {
      case 'invalid':
        return { fields: outcome.fields };
      case 'not_saved':
        return { message: PLAN_MESSAGES.not_saved };
      case 'dropped':
        return null;
      case 'conflict':
        if (outcome.code === 'version_conflict') return { message: CONFLICT };
        this.toasts.show(outcome.code === 'too_many_sprints' ? TEN : PLAN_MESSAGES.gone);
        return null;
      default:
        this.toasts.show(PLAN_MESSAGES[outcome.reason]);
        return null;
    }
  }

  /** "End sprint now" (plan decision 15), after the confirm (focus starts on Cancel): the running sprint ends today, its unfinished issues move to the next sprint, which begins today, or back to the backlog. The confirm stays open with "End sprint" busy until the answer (sprint frame 15), and while it is open a second end asks nothing (`ConfirmDialog` asks one question at a time). */
  protected async endSprint(sprint: Sprint): Promise<void> {
    const name = sprint.name;
    let outcome: SprintOutcome | null = null;
    const yes = await this.confirmDialog.confirm({
      heading: $localize`End ${name}:name: now?`,
      body: this.endBody(sprint),
      action: $localize`End sprint`,
      tone: 'default',
      busyLabel: $localize`Ending the sprint…`,
      run: async () => (outcome = await this.sendEnd(sprint)),
    });
    const done = outcome as SprintOutcome | null;
    if (!yes || !done) return;
    this.afterEnd(done);
  }

  /** Ends the sprint now, from the command menu's confirm (plan decision 1): the store call, then what the page's own confirm does after it; answers whether it ended. */
  protected async endNow(sprint: Sprint): Promise<boolean> {
    return this.afterEnd(await this.sendEnd(sprint));
  }

  /** Where the end sends the unfinished issues: the confirm's body, and the menu's note. */
  private endBody(sprint: Sprint): string {
    const next = this.store.sprints()?.sprints.find((each) => each.startDate > sprint.startDate);
    return next
      ? $localize`Unfinished issues move to ${next.name}:next:, and ${next.name}:next: begins today.`
      : $localize`Unfinished issues go back to the backlog.`;
  }

  private sendEnd(sprint: Sprint): Promise<SprintOutcome> {
    return this.store.endSprint(sprint.number);
  }

  /** After an end, ended or refused: a refusal's toast; then, its card gone with it, focus on the sprints' heading and what happened said. */
  private afterEnd(done: SprintOutcome): boolean {
    if (!done.ok && done.reason !== 'dropped' && done.reason !== 'invalid') {
      this.toasts.show(
        done.reason === 'conflict'
          ? done.code === 'sprint_not_active'
            ? NOT_RUNNING
            : PLAN_MESSAGES.gone
          : PLAN_MESSAGES[done.reason],
      );
    }
    if (this.left) return done.ok;
    refocusAfterRender(this.injector, this.host, () => this.host.querySelector('#wl-sprints-pane'));
    const said = this.ended();
    if (done.ok && said) announcePolitely(this.injector, said);
    return done.ok;
  }

  /** A created issue is named in a toast with its link (it may sit on a page of the backlog not loaded: plan decision 34); placed in a sprint, the lists are read again quietly so it shows there. */
  protected created({ key, sprint, sprintFailed }: NewIssueCreated): void {
    if (sprint !== null) void this.store.refresh();
    this.toasts.show(
      sprintFailed ?? $localize`Created ${key}:key:.`,
      sprintFailed ? 'failure' : 'done',
      ['/issues', key],
    );
  }

  /** A lost right or an archive closed the dialog: the store read the project again, so the button is gone; focus goes to the heading. */
  protected readonly refused = (message: string): void => {
    refocusAfterRender(this.injector, this.host);
    this.toasts.show(message);
  };

  protected async more(list: ListId): Promise<void> {
    const loaded = await this.store.more(list);
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }

  /** The view switch: remembered in this browser, then shown without the loading state. */
  protected choose(view: BacklogView): void {
    if (view === this.chosen() && view === this.store.view()) return;
    this.chosen.set(view);
    rememberView(view);
    void this.store.switchView(view);
  }

  /** "The epics did not load." and Try again: the grouped view read again, quietly. */
  protected retryEpics(): void {
    void this.store.switchView(this.chosen());
  }

  /** A fold opened or closed, remembered for this project; an opened group's rows are read unless it has them. */
  protected toggleFold(id: GroupId): void {
    const closed = new Set(this.closed());
    const opening = closed.delete(id);
    if (!opening) closed.add(id);
    this.closed.set(closed);
    rememberClosed(this.key(), closed);
    if (opening) void this.store.unfold(id);
    else this.store.fold(id);
  }

  protected retryGroup(id: GroupId): void {
    void this.store.retry(id);
  }

  protected async moreEpics(): Promise<void> {
    if ((await this.store.moreEpics()) === false) this.toasts.show(MORE_FAILED);
  }

  /** "Skip to sprints" (plan decision 32): focus on the sprint pane's heading, past every backlog row. */
  protected skip(event: Event): void {
    event.preventDefault();
    this.host.querySelector<HTMLElement>('#wl-sprints-pane')?.focus();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }
}
