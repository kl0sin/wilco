import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { IdeaList } from './idea-list';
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

/**
 * The Ideas board's list (`/ideas`, ideas design, "The web: the list" and "The web: states"), its own route chunk: nothing of Ideas enters the initial bundle beyond the shell's share, and its host class is the chunk's marker for `scripts/initial-bundle.mjs`. One header in every state (its h1 stays the same element); then the board's state: loading (six skeleton rows in the list's card, which the rows then take, so nothing moves), no board (the start for the organisation's Owners and Admins), archived, failed (Try again, focused), empty, or the rows, with the not-on-board line above the card and the truncated line under it. Back from an idea puts the scroll and the focused row back (`openIdea`).
 */
@Component({
  selector: 'app-ideas-page',
  host: { class: 'wl-ideas-page' },
  imports: [RouterLink, ButtonDirective, Page, PageHeader, PageState, EmptyState, IdeaList],
  template: `
    @let board = store.board();
    @let state = store.state();
    <app-page>
      <app-page-header
        heading="Ideas"
        i18n-heading
        lead="What the business asked for, and how far each thing has come."
        i18n-lead
      >
        @if (admin() && state !== 'none') {
          <a actions appButton="ghost" [routerLink]="settings()" i18n>Settings</a>
        }
      </app-page-header>
      @if (state === 'none') {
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
      } @else if (board?.project?.archived) {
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
          @if (board && !board.you.onBoard) {
            <p class="reader" i18n>
              You can read everything here; anyone on the board can add you to change it.
            </p>
          }
        </div>
        <div class="wl-card list">
          @if (state === 'failed' && !board) {
            <app-page-state
              kind="failed"
              message="The ideas did not load."
              i18n-message
              [busy]="retry.busy()"
              (retry)="tryAgain()"
            />
          } @else if (board && board.items.length === 0) {
            <p class="none" i18n>No ideas yet.</p>
          } @else {
            @if (!board) {
              <p role="status" class="tw:sr-only" i18n>Loading the ideas…</p>
            }
            <app-idea-list
              [rows]="board?.items ?? null"
              [columns]="columns()"
              [fields]="board?.fields ?? []"
              [statuses]="board?.statuses ?? []"
              [onBoard]="board?.you?.onBoard ?? false"
              [now]="now"
              (opened)="open($event)"
            />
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
  /** The view's columns a row draws: its columns less the grouping. */
  protected readonly columns = computed(() => {
    const view = this.store.board()?.view;
    return view ? view.columns.filter((column) => column !== view.group) : [];
  });

  constructor() {
    // Back from an idea: the rows are the ones the store kept, so the scroll and the row's focus go back once they are drawn. Any other way in drops the spot.
    const back = inject(Router).currentNavigation()?.trigger === 'popstate';
    const spot = this.store.takeSpot();
    if (back && spot && this.store.board()) {
      afterNextRender(() => {
        window.scrollTo(0, spot.scrollY);
        this.title(spot.key)?.focus({ preventScroll: true });
      });
    }
    void this.store.load();
    // A failed first read: focus goes to Try again, never the body.
    effect(() => {
      if (this.store.state() !== 'failed' || this.store.board()) return;
      afterNextRender(
        () => this.host.querySelector<HTMLButtonElement>('.list app-page-state button')?.focus(),
        { injector: this.injector },
      );
    });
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
