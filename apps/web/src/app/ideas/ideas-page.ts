import { Dialog } from '@angular/cdk/dialog';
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
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Refusal } from '../api/api-client';
import { CommandRegistry, type CommandVerb } from '../commands/command-registry';
import { opensOnKey } from '../commands/page-keys';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { IdeaAdder, type JustPut, type NewIdea } from './idea-adder';
import { IdeaGroups } from './idea-groups';
import { IdeaOpen } from './idea-open';
import { IdeasStore } from './ideas.store';

/** What a refused start says. */
function startRefusal(code: string): string {
  if (code === 'ideas_board_exists')
    return $localize`There is an Ideas board already. Reload the page to open it.`;
  if (code === 'key_taken' || code === 'conflict')
    return $localize`Another project already uses the key IDEA. Rename its key in its Settings, then start the board.`;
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

/**
 * The Ideas board's list (`/ideas`, ideas design, "The web: the list" and "The web: states"), its own route chunk: nothing of Ideas enters the initial bundle beyond the shell's share, and its host class is the chunk's marker for `scripts/initial-bundle.mjs`. One header in every state (its h1 stays the same element); then the board's state: loading (six skeleton rows in the list's card, which the rows then take, so nothing moves), no board (the start for the organisation's Owners and Admins), archived, failed (Try again, focused), empty, or the groups of rows (`app-idea-groups`), with the not-on-board line above the card and the truncated line under it. For people on the board the card's first line is the adder, and New idea (the orange button with C), C on the page and the command menu's New idea put focus in it. The session already says whether there is a board, whether it is archived and whether the person is on it, so the page takes its form at once and the answer changes only the rows: nothing offered to a reader, no card for a person with no board. Back from an idea puts the scroll and the focused row back (`openIdea`).
 */
@Component({
  selector: 'app-ideas-page',
  host: { class: 'wl-ideas-page', '(document:keydown)': 'key($event)' },
  imports: [
    RouterLink,
    ButtonDirective,
    Icon,
    KeyCap,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    IdeaAdder,
    IdeaGroups,
  ],
  template: `
    @let board = store.board();
    @let state = store.state();
    @let form = shown();
    <app-page>
      <app-page-header
        heading="Ideas"
        i18n-heading
        lead="What the business asked for, and how far each thing has come."
        i18n-lead
      >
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
            ><app-key-cap [key]="'C'" />
          </button>
        }
        @if (admin() && form !== 'none') {
          <a actions appButton="ghost" [routerLink]="settings()" i18n>Settings</a>
        }
      </app-page-header>
      @if (form === 'none') {
        <app-empty-state
          heading="No Ideas board yet"
          i18n-heading
          lead="It is where the business puts ideas and follows them to delivery."
          i18n-lead
        >
          @if (mayStart()) {
            <button type="button" appButton="accent" [busy]="starting()" (click)="start()" i18n>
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
      } @else {
        <!-- The Showing line's room (delivery 3), there from the start so the card never moves: for now it holds the line for a reader not on the board. -->
        <div class="lines">
          @if (reader()) {
            <p class="reader" i18n>
              You can read everything here; anyone on the board can add you to change it.
            </p>
          }
        </div>
        <div class="wl-card list">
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
          } @else if (board && board.items.length === 0) {
            <p class="none">
              <ng-container i18n>No ideas yet.</ng-container>
              @if (board.you.onBoard) {
                &ngsp;<ng-container i18n>Put the first one in above: what, then why.</ng-container>
              }
            </p>
          } @else {
            @if (!board) {
              <p role="status" class="tw:sr-only" i18n>Loading the ideas…</p>
            }
            <app-idea-groups [board]="board" [now]="now" (opened)="open($event)" />
          }
        </div>
        @if (board?.truncated) {
          <!-- Two messages, not one with the link inside: an i18n block holding an element would bring its runtime into the initial bundle. -->
          <p class="truncated">
            {{ truncatedLead }}
            <a [routerLink]="plainList()">{{ truncatedLink }}</a>
          </p>
        }
      }
    </app-page>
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
    .list app-page-state,
    .none {
      display: block;
      margin: 0;
      padding: var(--space-24) var(--space-20);
    }
    .none,
    .quiet,
    .reader,
    .truncated {
      color: var(--text3);
    }
    .reader,
    .truncated,
    .quiet,
    .refusal {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-body);
    }
    .lines {
      min-block-size: var(--lh-body);
      margin-block: calc(-1 * var(--space-12)) var(--space-12);
    }
    .truncated {
      margin-block-start: var(--space-12);
    }
    .truncated a {
      color: var(--text2);
    }
    .refusal {
      margin-block-start: var(--space-12);
      color: var(--danger-text);
    }
    @media (width < 640px) {
      .list {
        margin-inline: calc(-1 * var(--gutter-narrow));
        border-radius: 0;
      }
    }
  `,
})
export class IdeasPage {
  protected readonly store = inject(IdeasStore);
  private readonly session = inject(SessionStore);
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
  /** The organisation's Owners and Admins make projects. */
  protected readonly mayStart = computed(() => this.session.can('create', 'Project'));
  protected readonly settings = computed(
    () => `/projects/${this.store.board()?.project.key ?? 'IDEA'}/settings`,
  );
  protected readonly plainList = computed(
    () => `/projects/${this.store.board()?.project.key ?? 'IDEA'}`,
  );
  /** The board as far as it is known: the answer, else what the session says of it. */
  private readonly known = computed(() => {
    const board = this.store.board();
    if (board) return { onBoard: board.you.onBoard, archived: board.project.archived };
    return this.session.ideasBoard();
  });
  /** The page's form: no board, archived, or the list's card. While the read is on its way the session decides, so the answer never swaps the form under the page. */
  protected readonly shown = computed<'none' | 'archived' | 'list'>(() => {
    const state = this.store.state();
    if (state === 'none') return 'none';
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
  /** Puts an idea in, then brings its row into sight in its group; answers the refusal's sentence, or null. */
  protected readonly submit = async (idea: NewIdea): Promise<string | null> => {
    const result = await this.store.add(idea);
    if (!result.ok) return addRefusal(result.error);
    const key = result.data.key;
    // The groups take the board read again once it is drawn.
    await new Promise<void>((done) => afterNextRender(done, { injector: this.injector }));
    const group = this.groups()?.reveal(key) ?? '';
    this.just.set({ key, title: result.data.title, group });
    return null;
  };

  constructor() {
    // Back from an idea: the rows are the ones the store kept, so the scroll and the row's focus go back once they are drawn. Any other way in drops the spot.
    const back = inject(Router).currentNavigation()?.trigger === 'popstate';
    const spot = this.store.takeSpot();
    if (back && spot && this.store.board()) {
      afterNextRender(() => {
        window.scrollTo(0, spot.scrollY);
        this.title(spot.key)?.focus({ preventScroll: true });
      });
    } else this.store.pages.set({});
    void this.store.load();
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
    inject(CommandRegistry).provide(
      computed(() => ({ verbs: this.mayAdd() ? [verb] : [] })),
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

  /** New idea, C and the command menu's New idea: focus in the adder. */
  protected focusAdder(): void {
    this.adder()?.focus();
  }

  protected key(event: KeyboardEvent): void {
    if (!this.mayAdd() || !opensOnKey(event, this.dialogs.openDialogs.length)) return;
    event.preventDefault();
    this.focusAdder();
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
