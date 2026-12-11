import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { groupIdeas, sortIdeas, type IdeaGroup, type IdeasBoard } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { IdeaActs } from './idea-acts';
import { IdeaList } from './idea-list';
import { groupHead } from './idea-words';
import { IdeasStore } from './ideas.store';

/** A group shows twelve ideas, and twelve more for each "Show more" (ideas design, "Groups"). */
export const PAGE = 12;

/**
 * The list's groups (ideas design, "Groups"; the prototype's `.gh` and `.lmore`): the rows in the view's sort, grouped by the view's grouping through `groupIdeas`, Shipped and Not doing always last. A head is the backlog's fold head at the prototype's measures (an h2 holding the fold's button with `aria-expanded`, the chevron turning, the name in the display face at 21/24) with the group's sentence in `--text3`: no count, no share, no line. A closed group draws no rows; folds are kept per browser by the store, Shipped and Not doing closed at first. A group shows twelve rows, then "Show more" (no number) for twelve more, focus going to the first new row; an opened Shipped or Not doing group ends with the way to its older ideas in the plain list. Rows that come into sight fade in. ↑ and ↓ on a title go to the title above or below, across heads, so each row stays one tab stop. While the board is on its way, a head's room over six skeleton rows.
 */
@Component({
  selector: 'app-idea-groups',
  imports: [RouterLink, Icon, LinkDirective, IdeaList],
  template: `
    @if (board(); as board) {
      @for (group of groups(); track group.key) {
        <section class="group" [attr.data-group]="group.key">
          @if (group.name) {
            <div class="gh">
              <h2>
                <button
                  type="button"
                  class="fold"
                  [attr.aria-expanded]="group.open"
                  (click)="fold(group.key, !group.open)"
                >
                  <app-icon class="chevron" name="chevron-down" [size]="14" /><span class="gname">{{
                    group.name
                  }}</span>
                </button>
              </h2>
              @if (group.sentence) {
                <span class="gsay">{{ group.sentence }}</span>
              }
            </div>
          }
          @if (group.open) {
            <app-idea-list
              [rows]="group.rows"
              [columns]="columns()"
              [fields]="board.fields"
              [people]="board.people"
              [statuses]="board.statuses"
              [onBoard]="board.you.onBoard"
              [now]="now()"
              [fresh]="fresh()"
              [openKey]="openKey()"
              (opened)="opened.emit($event)"
            />
            @if (group.more) {
              <div class="lmore">
                <button type="button" appLink (click)="more(group.key)" i18n>Show more</button>
              </div>
            } @else if (group.older) {
              <div class="lmore older">
                <a
                  appLink
                  [routerLink]="'/projects/' + board.project.key + '/issues'"
                  [queryParams]="{ status: group.older }"
                  i18n
                  >Older ideas are in the plain list</a
                >
              </div>
            }
          }
        </section>
      }
    } @else {
      <div class="gh-room" aria-hidden="true"></div>
      <app-idea-list [rows]="null" />
    }
  `,
  styles: `
    /* The prototype's .gh (24 px above a head, 14 above the first; 8 under it), .fold (34 high), .gname, .gsay and .lmore (44 high, a full-width hairline over it). */
    :host {
      --gh-pad: var(--space-24) var(--space-20) var(--space-8) var(--space-14);
      --gh-first: var(--space-14);
      --gh-below: var(--space-8);
      --fold-height: 34px;
      --more-height: var(--control-xxl);
      --gname-size: 21px;
      --gname-tracking: 0.005em;
      --more-rule: inset 0 1px 0 var(--hairline);
      display: block;
    }
    .gh {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-12);
      padding: var(--gh-pad);
    }
    .group:first-child .gh {
      padding-block-start: var(--gh-first);
    }
    /* A head's room while the rows are on their way: the first skeleton row stands where the first row will. */
    .gh-room {
      block-size: calc(var(--gh-first) + var(--fold-height) + var(--gh-below));
    }
    h2 {
      margin: 0;
      font: inherit;
    }
    .fold {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      block-size: var(--fold-height);
      padding: 0 var(--space-10) 0 var(--space-6);
      border: 0;
      border-radius: var(--radius-nav);
      background: none;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .fold:hover {
      background: var(--hover);
    }
    .fold:focus-visible {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset-inset);
    }
    .chevron {
      flex: none;
      color: var(--text3);
      transition: transform var(--dur-base) var(--curve-out);
    }
    .fold[aria-expanded='false'] .chevron {
      transform: rotate(-90deg);
    }
    .gname {
      font-family: var(--font-display);
      font-size: var(--gname-size);
      line-height: var(--space-24);
      font-weight: var(--fw-display);
      letter-spacing: var(--gname-tracking);
    }
    .gsay {
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .lmore {
      display: flex;
      align-items: center;
      block-size: var(--more-height);
      padding: 0 var(--space-12) 0 var(--space-20);
      box-shadow: var(--more-rule);
    }
    @media (width < 640px) {
      :host {
        --gh-pad: var(--space-20) var(--space-16) var(--space-6) var(--space-10);
        --gh-below: var(--space-6);
      }
      .lmore {
        padding-inline-start: var(--space-16);
      }
    }
  `,
})
export class IdeaGroups {
  /** The board as `GET /ideas` answers it; null while it is on its way. */
  readonly board = input.required<IdeasBoard | null>();
  readonly now = input<Date>(new Date(0));
  /** The idea the preview shows, its row in the press fill. */
  readonly openKey = input<string | null>(null);
  /** A title opened by a plain click: the page's `openIdea`. */
  readonly opened = output<string>();
  private readonly store = inject(IdeasStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly acts = inject(IdeaActs, { optional: true });
  /** Rows just come into sight, which fade in. */
  protected readonly fresh = signal<ReadonlySet<string>>(new Set());

  /** The view's columns a row draws: its columns less the grouping. */
  protected readonly columns = computed(() => {
    const view = this.board()?.view;
    return view ? view.columns.filter((column) => column !== view.group) : [];
  });
  private readonly grouped = computed<IdeaGroup[]>(() => {
    const board = this.board();
    if (!board) return [];
    const names = new Map((this.acts?.people() ?? []).map((person) => [person.id, person.name]));
    const sorted = sortIdeas(board.items, board.view.sort, board.fields, names);
    return groupIdeas(sorted, board.view.group, board.fields, board.statuses, names);
  });
  protected readonly groups = computed(() => {
    const board = this.board();
    if (!board) return [];
    const closed = this.store.closed();
    const pages = this.store.pages();
    const done = board.statuses.filter((status) => status.category === 'done');
    return this.grouped().map((group) => {
      const head =
        group.key === 'all'
          ? { name: '', sentence: null }
          : groupHead(group, board.view.group, board.fields);
      const shown = PAGE * (1 + (pages[group.key] ?? 0));
      const older =
        group.key === 'shipped' ? done.slice(0, 1) : group.key === 'not_doing' ? done.slice(1) : [];
      return {
        key: group.key,
        ...head,
        open: !head.name || !closed.has(group.key),
        rows: group.items.slice(0, shown),
        more: group.items.length > shown,
        older: older.length ? older.map((status) => status.name) : null,
      };
    });
  });

  /** Brings an idea just put in into sight: its group opened if closed, shown though past its group's pages, fading in. Answers its group's name, for "Just put in: …, under …". */
  reveal(key: string): string | null {
    const group = this.grouped().find((each) => each.items.some((row) => row.key === key));
    if (!group) return null;
    const at = group.items.findIndex((row) => row.key === key);
    if (this.store.closed().has(group.key)) this.store.fold(group.key, true);
    const page = Math.floor(at / PAGE);
    if (page > (this.store.pages()[group.key] ?? 0))
      this.store.pages.update((pages) => ({ ...pages, [group.key]: page }));
    this.fresh.set(new Set([key]));
    return this.groups().find((each) => each.key === group.key)?.name ?? null;
  }

  protected fold(key: string, open: boolean): void {
    this.store.fold(key, open);
    if (open)
      this.fresh.set(
        new Set(
          this.groups()
            .find((g) => g.key === key)
            ?.rows.map((r) => r.key),
        ),
      );
  }

  protected more(key: string): void {
    const before = this.groups().find((group) => group.key === key)?.rows.length ?? 0;
    this.store.pages.update((pages) => ({ ...pages, [key]: (pages[key] ?? 0) + 1 }));
    const rows = this.groups().find((group) => group.key === key)?.rows ?? [];
    const first = rows[before]?.key;
    this.fresh.set(new Set(rows.slice(before).map((row) => row.key)));
    // The button may be gone with the last page: focus goes to the first new row, never the body.
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`li[data-key="${first}"] a.title`)?.focus(),
      { injector: this.injector },
    );
  }

  constructor() {
    // Captured before a control's own keys: ↑ and ↓ on an owner's or a field's select move between rows, never open it (Enter and Space do).
    const listener = (event: KeyboardEvent) => this.key(event);
    this.host.addEventListener('keydown', listener, { capture: true });
  }

  /**
   * The rows' keyboard (ideas design, "The web: states"): each row is one tab stop, its title; ← and → move between the row's own controls (the title, the owner, each shown field, the health, Update), ↑ and ↓ to the same control of the row above or below, across group heads (the title where that row has no such control); Alt+↑ and Alt+↓ on a title move the idea in our order within its group, for people on the board and only while the sort is our order.
   */
  private key(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>('li[data-key]');
    if (!row || !target.matches(CONTROLS) || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    if (!arrows.includes(event.key)) return;
    if (event.altKey) {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        this.reorder(event, row.dataset['key']!, event.key === 'ArrowUp');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const controls = [...row.querySelectorAll<HTMLElement>(CONTROLS)];
      controls[controls.indexOf(target) + (event.key === 'ArrowRight' ? 1 : -1)]?.focus();
      return;
    }
    const rows = [...this.host.querySelectorAll<HTMLElement>('li[data-key]')];
    const next = rows[rows.indexOf(row) + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    const column = columnOf(target);
    const same = [...next.querySelectorAll<HTMLElement>(CONTROLS)].find(
      (each) => columnOf(each) === column,
    );
    (same ?? next.querySelector<HTMLElement>('a.title'))?.focus();
  }

  private reorder(event: KeyboardEvent, key: string, up: boolean): void {
    const board = this.board();
    const acts = this.acts;
    if (!acts || !board?.you.onBoard || board.view.sort !== 'rank') return;
    if (!(event.target as HTMLElement).matches('a.title')) return;
    event.preventDefault();
    event.stopPropagation();
    // Read once the moves before it have slid, so a second press moves on from where the first left the row.
    acts.queue(() => {
      const group = this.groups().find((each) => each.rows.some((row) => row.key === key));
      if (!group) return;
      const at = group.rows.findIndex((row) => row.key === key);
      const neighbour = group.rows[at + (up ? -1 : 1)];
      if (!neighbour) {
        acts.edge(key, up, group.name || null, !up && group.more);
        return;
      }
      return acts.move(key, up ? { before: neighbour.key } : { after: neighbour.key });
    });
  }
}

/** A row's own controls, in their order: the title, the owner's and the fields' selects, the health, Update. */
const CONTROLS = 'a.title, .facts button[aria-haspopup="listbox"], button.health, button.update';

/** Which control of its row an element is, for ↑ and ↓: the title, the health, Update, or the slot of the owner or a field. */
function columnOf(control: HTMLElement): string {
  if (control.matches('a.title')) return 'title';
  if (control.matches('button.health')) return 'health';
  if (control.matches('button.update')) return 'update';
  return control.closest<HTMLElement>('[data-slot]')?.dataset['slot'] ?? 'title';
}
