import {
  Component,
  DestroyRef,
  effect,
  signal,
  untracked,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EpicSummary, IssueListItem, Sprint } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { reducedMotion, reordering } from '../ui/atoms/reorder-motion';
import { BacklogList, type GroupChoice, type Moved } from './backlog-list';
import { NO_ISSUES_YET, doneWords, shareOf, shareWords } from './epic-share';
import type { GroupId } from './placement';

export const NO_EPIC_NAME = $localize`No epic`;
/** The name the epics' order goes by in a running reorder (`withReorderMotion`). */
export const EPICS_MOTION = 'epics';
const NOTHING_YET = $localize`No issues in this epic yet. Drag a row here, or use Move to on a row.`;
const ALL_IN_SPRINTS = $localize`Everything open of this epic is in a sprint.`;
const ALL_HAVE_EPICS = $localize`Every issue here has an epic.`;

/** One group of the backlog grouped by epic (epics design, "The web: the backlog, grouped by epic"; plan Task 3.3), drawn as `SprintCard` draws a sprint: a `BacklogList` (its id the group's, so its rows are the backlog's rows, its card the list's own surface) with the group's head in it. The head is one line: the grip (the pointer's, from 900 px on hover), the fold (an h3's button with `aria-expanded`, named by the epic, its key and its share in words) holding the chevron, the tag with its name hidden, the name as the heading and the key; then the share (a 72 px bar and "40% done", or "No issues yet") and a link to the epic's page. "No epic" has the fold only. A closed fold renders no rows; a group whose rows are not here yet shows skeleton rows, or "This group did not load." with Try again. The card's height eases when it changes (a fold, rows arriving, Show more), so the groups under it slide instead of jumping; instant under reduced motion. No colour marks the group but the tag's. Presentational: it emits `fold`, `retry`, its list's `moved` and `more`. */
@Component({
  selector: 'app-backlog-group',
  host: {
    '[attr.data-group]': 'id()',
    // Its own name while the epics' order slides (an epic moved between epics), so the group slides with it.
    '[style.view-transition-name]': 'sliding() ? foldId() : null',
  },
  imports: [BacklogList, EpicTag, Icon, IssueKey, LinkDirective, RouterLink],
  styleUrl: './backlog-group-drag.css',
  template: `
    @let epic = this.epic();
    @let rows = items();
    <app-backlog-list
      [id]="id()"
      [labelledBy]="foldId()"
      [items]="drawn() && rows ? rows : []"
      [sprints]="sprints()"
      [canPlan]="canPlan()"
      [dragOff]="dragOff()"
      [hasMore]="drawn() && hasMore()"
      [folded]="!drawn() || !rows"
      [epics]="true"
      [groups]="groups()"
      [groupName]="epic ? epic.title : noEpic"
      [wholeDrop]="!drawn() || !rows?.length"
      [emptyText]="drawn() && rows?.length === 0 ? emptyText() : null"
      (moved)="moved.emit($event)"
      (more)="more.emit()"
    >
      <!-- A row dropped on the head joins the epic keeping its place (epics design, "Moves, one rule"). -->
      <div listHead class="head" data-drop-whole>
        @if (epic) {
          <span class="grip" aria-hidden="true"><app-icon name="grip" [size]="14" /></span>
        } @else {
          <span class="spacer"></span>
        }
        <h3>
          <button
            type="button"
            class="fold"
            [id]="foldId()"
            [attr.aria-expanded]="open()"
            [attr.aria-label]="foldName()"
            [attr.aria-keyshortcuts]="epic && canPlan() ? shortcuts : null"
            data-lane-focus
            (click)="fold.emit()"
            (keydown)="stepKey($event)"
          >
            <app-icon class="chevron" name="chevron-down" [size]="14" />
            @if (epic) {
              <app-epic-tag [epic]="epic" name="hidden" />
            }
            <span class="name">{{ epic ? epic.title : noEpic }}</span>
            @if (epic) {
              <!-- A space between the name and the key, so the button's text reads as its name does. -->
              &ngsp;<app-issue-key class="key" [key]="epic.key" />
            }
          </button>
        </h3>
        @if (epic) {
          @if (share(); as share) {
            <span class="share">
              <span class="bar" aria-hidden="true"
                ><i class="done" [style.inline-size.%]="share.done"></i
                ><i class="moving" [style.inline-size.%]="share.inProgress"></i
              ></span>
              <span class="percent" aria-hidden="true">{{ doneWords(share) }}</span>
            </span>
          } @else {
            <span class="share none" aria-hidden="true">{{ noIssuesYet }}</span>
          }
          <a class="open" [routerLink]="['/issues', epic.key]" [attr.aria-label]="openName()"
            ><app-icon name="arrow-right" [size]="14"
          /></a>
        }
      </div>
      @if (drawn() && !rows) {
        <div listEmpty class="state" [attr.aria-busy]="!failed() || null">
          @if (failed()) {
            <p i18n>This group did not load.</p>
            <button type="button" appLink (click)="retry.emit()" i18n>Try again</button>
          } @else {
            @for (line of [0, 1]; track line) {
              <span class="line"><span class="wl-skeleton"></span></span>
            }
          }
        </div>
      }
    </app-backlog-list>
  `,
  styles: `
    /* Component tokens: the share's bar (72 px, 44 px below 640: epics design), the head's line, the grip's and the link's boxes, the skeleton's line. */
    :host {
      --share-bar: 72px;
      --share-bar-narrow: 44px;
      --share-line: 4px;
      --grip-w: 20px;
      --grip-h: 30px;
      --open-box: 30px;
      --sk-line: 12px;
      --sk-short: 40%;
      display: block;
      /* The clip while the height eases follows the card's corners. */
      border-radius: var(--radius-lane);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      min-block-size: var(--control-xxl);
      padding-inline-end: var(--space-6);
    }
    .grip,
    .spacer {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--grip-w);
      block-size: var(--grip-h);
      color: var(--text3);
      opacity: 0;
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    .head:hover .grip {
      opacity: 1;
    }
    h3 {
      flex: 1;
      min-inline-size: 0;
      margin: 0;
      font: inherit;
    }
    .fold {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      inline-size: 100%;
      block-size: var(--control-xl);
      padding: 0 var(--space-8) 0 var(--space-4);
      border: 0;
      border-radius: var(--radius-nav);
      background: none;
      color: var(--text);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .fold:hover {
      background: var(--hover);
    }
    .fold:focus-visible,
    .open:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset);
    }
    .chevron {
      flex: none;
      color: var(--text3);
      transition: transform var(--dur-base) var(--curve-out);
    }
    .fold[aria-expanded='false'] .chevron {
      transform: rotate(-90deg);
    }
    app-epic-tag {
      flex: none;
    }
    .name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: var(--fw-strong);
    }
    .key {
      flex: none;
    }
    .share {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      flex: none;
      padding-inline-start: var(--space-8);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .bar {
      display: flex;
      inline-size: var(--share-bar);
      block-size: var(--share-line);
      border-radius: var(--share-line);
      background: var(--strip-track);
      overflow: hidden;
    }
    .bar i {
      display: block;
      transition: inline-size var(--dur-slow) var(--curve-move);
    }
    .done {
      background: var(--st-done);
    }
    .moving {
      background: var(--st-progress);
    }
    .open {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--open-box);
      block-size: var(--open-box);
      border-radius: var(--radius-nav);
      color: var(--text3);
      transition: var(--transition-colors);
    }
    .open:hover {
      background: var(--hover);
      color: var(--text);
    }
    /* The arrow points out of the list, to the epic's page. */
    .open app-icon {
      transform: rotate(-45deg);
    }
    /* Rows on their way: two skeleton rows where the rows will stand; or why they did not come. */
    .state {
      display: flex;
      flex-direction: column;
      padding-inline: var(--space-12);
    }
    .line {
      display: flex;
      align-items: center;
      block-size: var(--control-xxl);
    }
    .line .wl-skeleton {
      inline-size: 100%;
      block-size: var(--sk-line);
    }
    .line + .line .wl-skeleton {
      inline-size: var(--sk-short);
    }
    .state p {
      margin: var(--space-4) 0 var(--space-2);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .state button {
      align-self: flex-start;
      margin-block-end: var(--space-12);
    }
    @media (width < 900px), (hover: none) {
      .grip,
      .spacer {
        display: none;
      }
    }
    /* Narrow: the chevron, the tag's glyph, the name and a shorter bar; the key and the percentage go (the fold's name still says both). */
    @media (width < 640px) {
      .key,
      .percent {
        display: none;
      }
      .bar {
        inline-size: var(--share-bar-narrow);
      }
    }
  `,
})
export class BacklogGroup {
  readonly id = input.required<GroupId>();
  /** The epic with its counts; null for "No epic". */
  readonly epic = input<EpicSummary | null>(null);
  /** The group's rows; null while they are not here (on their way, or failed). */
  readonly items = input<readonly IssueListItem[] | null>(null);
  readonly open = input(true);
  readonly failed = input(false);
  readonly hasMore = input(false);
  readonly sprints = input<readonly Pick<Sprint, 'number' | 'name' | 'state'>[]>([]);
  readonly canPlan = input(false);
  readonly dragOff = input(false);
  /** Every group in its order, for Move to (epics design). */
  readonly groups = input<readonly GroupChoice[] | null>(null);
  readonly fold = output<void>();
  /** Alt+ArrowUp (-1) or Alt+ArrowDown (1) on an epic's fold: the epic moves among the epics. */
  readonly step = output<-1 | 1>();
  readonly retry = output<void>();
  readonly moved = output<Moved>();
  readonly more = output<void>();
  protected readonly noEpic = NO_EPIC_NAME;
  protected readonly noIssuesYet = NO_ISSUES_YET;
  protected readonly doneWords = doneWords;
  protected readonly shortcuts = 'Alt+ArrowUp Alt+ArrowDown';
  protected readonly sliding = computed(() => reordering().has(EPICS_MOTION));
  private readonly list = viewChild.required(BacklogList);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private easing: Animation | null = null;
  /** A fold closing: its rows stay while the card eases to its head, then go. */
  protected readonly closing = signal(false);
  protected readonly drawn = computed(() => this.open() || this.closing());
  /** The next change of the card's height is the end of a close, already eased. */
  private settled = false;

  protected readonly foldId = computed(() => `wl-group-${this.id().slice('epic:'.length)}`);
  protected readonly share = computed(() => {
    const epic = this.epic();
    return epic ? shareOf(epic.children) : null;
  });
  /** "Driver app works offline… DSP-180, 40% done, 20% in progress"; "No epic". */
  protected readonly foldName = computed(() => {
    const epic = this.epic();
    if (!epic) return NO_EPIC_NAME;
    const share = this.share();
    const name = epic.title;
    const key = epic.key;
    const shared = share ? shareWords(share) : NO_ISSUES_YET;
    // The visible words first, as they read (name, then key): a name that holds them whole (WCAG 2.5.3, axe's label-content-name-mismatch).
    return $localize`${name}:name: ${key}:key:, ${shared}:share:`;
  });
  protected readonly openName = computed(() => {
    const key = this.epic()?.key ?? '';
    return $localize`Open ${key}:key:`;
  });
  /** No live issues at all, or none of them open and here (in sprints, or done). */
  protected readonly emptyText = computed(() => {
    const epic = this.epic();
    if (!epic) return ALL_HAVE_EPICS;
    const { todo, inProgress, done } = epic.children;
    return todo + inProgress + done ? ALL_IN_SPRINTS : NOTHING_YET;
  });

  constructor() {
    afterNextRender(() => this.easeHeight());
    let was: boolean | null = null;
    effect(() => {
      const open = this.open();
      untracked(() => {
        if (was && !open) this.close();
        else if (open && this.closing()) this.reopen();
        was = open;
      });
    });
  }

  /** Eases the card from its rows to its head, clipped, and only then takes the rows away; at once without motion. */
  private close(): void {
    const card = this.host.querySelector<HTMLElement>('app-backlog-list .card');
    const head = card?.querySelector<HTMLElement>('.head');
    if (!card || !head || !this.host.animate || reducedMotion() || reordering().size) return;
    const top = this.host.getBoundingClientRect().top;
    const to =
      head.getBoundingClientRect().bottom -
      top +
      parseFloat(getComputedStyle(card).paddingBlockEnd);
    this.closing.set(true);
    const easing = this.ease(this.host.offsetHeight, to, 'forwards');
    void easing.finished
      .catch(() => undefined)
      .then(() => {
        if (this.easing !== easing) return;
        this.settled = true;
        this.closing.set(false);
        afterNextRender(() => this.stopEasing(easing), { injector: this.injector });
      });
  }

  /** Opened again while it closed: the rows are still there, so the card eases back from where it is. */
  private reopen(): void {
    const from = this.host.getBoundingClientRect().height;
    const card = this.host.querySelector<HTMLElement>('app-backlog-list');
    this.closing.set(false);
    if (card) this.ease(from, card.offsetHeight);
  }

  private stopEasing(easing: Animation): void {
    if (this.easing !== easing) return;
    easing.cancel();
    this.easing = null;
    this.host.style.overflow = '';
  }

  /** The host's height from `from` to `to`, clipped meanwhile; replaces an easing still running. */
  private ease(from: number, to: number, fill: FillMode = 'none'): Animation {
    const style = getComputedStyle(this.host);
    this.easing?.cancel();
    this.host.style.overflow = 'clip';
    const easing = (this.easing = this.host.animate(
      { blockSize: [`${from}px`, `${to}px`] },
      {
        duration: parseFloat(style.getPropertyValue('--dur-base')) || 0,
        easing: style.getPropertyValue('--curve-move').trim() || 'ease',
        fill,
      },
    ));
    // Started now, not on the next frame: begun from a resize observer, a pending start would let one frame paint the new height first (a flicker of the groups below).
    easing.startTime = document.timeline.currentTime;
    if (fill === 'none')
      void easing.finished
        .catch(() => undefined)
        .finally(() => {
          if (this.easing === easing) this.host.style.overflow = '';
        });
    return easing;
  }

  protected stepKey(event: KeyboardEvent): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    if (!this.epic() || !this.canPlan()) return;
    event.preventDefault();
    this.step.emit(event.key === 'ArrowUp' ? -1 : 1);
  }

  /** Puts focus on the row `key` of this group; false when it does not hold it. */
  focusRow(key: string, on: 'link' | 'handle'): boolean {
    return this.list().focusRow(key, on);
  }

  /** Puts focus on the group's fold. */
  focusHeading(): void {
    this.list().focusHeading();
  }

  /** The card's height eases from where it was to where it is whenever its rows change it (a fold, rows arriving, Show more), clipped meanwhile, so the groups under it slide; not while a reorder slides rows (its own motion), not when the width changed (a resized window), and instant under reduced motion. */
  private easeHeight(): void {
    const card = this.host.querySelector<HTMLElement>('app-backlog-list');
    if (!card || typeof ResizeObserver !== 'function' || !this.host.animate) return;
    let height = card.offsetHeight;
    let width = card.offsetWidth;
    const observer = new ResizeObserver(() => {
      const [from, to] = [height, card.offsetHeight];
      const turned = card.offsetWidth !== width;
      height = to;
      width = card.offsetWidth;
      const settled = this.settled;
      this.settled = false;
      if (from === to || turned || settled || this.closing()) return;
      if (reordering().size || reducedMotion()) return;
      this.ease(from, to);
    });
    observer.observe(card);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }
}
