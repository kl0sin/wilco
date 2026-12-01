import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  ApplicationRef,
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ProjectView } from '@wilco/contracts';
import { VIEW_WORDS, ViewsStore } from '../issues/views.store';
import { announcePolitely } from '../ui/atoms/announce';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { MENU_POSITIONS_START, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { reducedMotion, reordering, withReorderMotion } from '../ui/atoms/reorder-motion';
import { lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { SessionStore } from '../session/session.store';
import { currentUrl } from './current-url';
import { savedViews, type SavedViewRow } from './project-views';

/** How many view rows show before "More views". */
export const VIEWS_FOLDED = 5;
/** The motion group of the view rows (reorder-motion). */
const VIEWS_MOTION = 'views';

/** The view a sidebar address has open (`view`), whatever the page. */
export function viewInUrl(url: string): string | null {
  return new URL(url, 'http://wilco.invalid').searchParams.get('view');
}

/** A place's saved views in the sidebar (design 2026-11-30-wilco-views), one part for a project's (under a quiet "Views" heading) and for the organisation's Ideas (one icon step in under its Workspace row, no heading): a row per view with its page's glyph, folded after five with the open view always drawn, its options (⋯) on hover or focus, Alt+ArrowUp and Alt+ArrowDown to move a focused one. A view open in the address is the current row. Nothing is drawn while the place has no view. Read when shown. */
@Component({
  selector: 'app-view-rows',
  imports: [RouterLink, Icon, KeyCap, CdkMenu, CdkMenuItem, CdkMenuTrigger, MenuPanel, MenuItem],
  template: `
    @if (drawn(); as drawn) {
      @if (heading()) {
        <p class="wl-nav-group">{{ words.views }}</p>
      }
      <nav class="wl-nav views" [class.nest]="nested()" [attr.aria-label]="label()">
        @for (row of drawn; track row.id) {
          <div
            class="view-row"
            [attr.data-view]="row.view.id"
            [style.view-transition-name]="sliding() ? 'row-view-' + row.view.id : null"
          >
            <a
              class="wl-nav-link"
              [routerLink]="row.link"
              [queryParams]="row.queryParams"
              [attr.aria-current]="row.view.id === openView() ? mark() : null"
              [attr.aria-keyshortcuts]="mayPlan() ? 'Alt+ArrowUp Alt+ArrowDown' : null"
              [attr.data-tip]="row.label"
              (keydown)="moveKey($event, row.view)"
              ><app-icon [name]="row.icon" [size]="16" /><span class="wl-nav-label">{{
                row.label
              }}</span></a
            >
            <button
              type="button"
              class="view-more"
              [cdkMenuTriggerFor]="menu"
              [cdkMenuTriggerData]="{ $implicit: row.view }"
              [cdkMenuPosition]="positions"
              [attr.aria-label]="words.optionsOf(row.label)"
            >
              <app-icon name="more" [size]="14" />
            </button>
          </div>
        }
        @if (folds()) {
          <button
            type="button"
            class="view-fold"
            [attr.aria-expanded]="unfolded()"
            (click)="unfolded.set(!unfolded())"
          >
            <app-icon name="chevron-down" /><span class="wl-nav-label">{{
              unfolded() ? words.fewerViews : words.moreViews
            }}</span>
          </button>
        }
      </nav>
    }
    <ng-template #menu let-view>
      <div appMenuPanel class="view-menu">
        <p class="whose">
          {{ whose() }} {{ words.madeBy(view.createdBy.name) }}
          @if (view.updatedBy.id !== view.createdBy.id) {
            {{ words.changedBy(view.updatedBy.name, when(view.updatedAt)) }}
          }
        </p>
        <div cdkMenu class="items">
          @if (mayPlan()) {
            <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="rename(view)">
              {{ words.rename }}
            </button>
            @if (indexOf(view) > 0) {
              <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="move(view, -1)">
                <span class="grow">{{ words.moveUp }}</span><app-key-cap bare [key]="'Alt ↑'" />
              </button>
            }
            @if (indexOf(view) < count() - 1) {
              <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="move(view, 1)">
                <span class="grow">{{ words.moveDown }}</span><app-key-cap bare [key]="'Alt ↓'" />
              </button>
            }
          }
          <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="copy(view)">
            {{ words.copyItsAddress }}
          </button>
          @if (mayPlan()) {
            <button
              type="button"
              cdkMenuItem
              appMenuItem
              tone="danger"
              (cdkMenuItemTriggered)="remove(view)"
            >
              {{ words.removeForEveryone }}
            </button>
          }
        </div>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: contents;
    }
    /* The rows: the app's nav row in the small size and the second text colour; the options show by opacity on hover or focus, always on touch. */
    .view-row {
      position: relative;
      display: flex;
      align-items: center;
      view-transition-class: wl-row;
    }
    .view-row .wl-nav-link {
      flex: 1;
      min-inline-size: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .view-row .wl-nav-label {
      padding-inline-end: var(--space-24);
    }
    /* The organisation's Ideas: its views hang under its Workspace row, one icon step in (the one indent of the sidebar). */
    .nest .view-row .wl-nav-link,
    .nest .view-fold {
      padding-inline-start: var(--space-36);
    }
    .view-more {
      --more-size: 26px;
      position: absolute;
      inset-inline-end: var(--space-4);
      display: grid;
      place-items: center;
      inline-size: var(--more-size);
      block-size: var(--more-size);
      padding: 0;
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      color: var(--text3);
      cursor: pointer;
      opacity: 0;
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    .view-more:hover {
      background: var(--hover);
      color: var(--text);
    }
    .view-row:is(:hover, :focus-within) .view-more,
    .view-more[aria-expanded='true'] {
      opacity: 1;
    }
    @media (hover: none) {
      .view-more {
        opacity: 1;
      }
    }
    .view-fold {
      --fold-row: 30px;
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--fold-row);
      padding: 0 var(--space-10);
      border: 0;
      border-radius: var(--radius-nav);
      background: none;
      color: var(--text3);
      font: inherit;
      font-size: var(--fs-small);
      font-weight: var(--fw-ui);
      text-align: start;
      cursor: pointer;
    }
    .view-fold:hover {
      background: var(--hover);
      color: var(--text);
    }
    .view-fold app-icon {
      transition: transform var(--dur-base) var(--curve-out);
    }
    .view-fold[aria-expanded='true'] app-icon {
      transform: rotate(180deg);
    }
    .view-menu {
      --menu-min-width: 264px;
      --menu-max-width: 300px;
      max-inline-size: var(--menu-max-width);
    }
    .whose {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .grow {
      flex: 1;
    }
    /* Folded to icons: the rows keep their icon and tooltip; the options and the fold step aside. */
    @media not (width < 900px) {
      :host-context(.wl-collapsed) .view-more,
      :host-context(.wl-collapsed) .view-fold {
        display: none;
      }
      :host-context(.wl-collapsed) .nest .view-row .wl-nav-link {
        padding-inline-start: var(--space-10);
      }
    }
  `,
})
export class ViewRows {
  /** The place's project key. */
  readonly key = input.required<string>();
  /** The place as a sentence names it, for Undo's refusal. */
  readonly place = input.required<string>();
  /** The menu's first sentence: whose view it is. */
  readonly whose = input.required<string>();
  /** Those who may plan in the place (its Members and Admins) change views; others copy their address. */
  readonly mayPlan = input(false);
  /** Under a quiet "Views" heading (a project), or one icon step in (the organisation's Ideas). */
  readonly heading = input(true);
  readonly nested = input(false);
  readonly label = input(VIEW_WORDS.views);
  /** The open view's mark: the current page where its page row steps aside (a project), the current item under a row that stays the page (the organisation's Ideas). */
  readonly mark = input<'page' | 'true'>('page');

  private readonly views = inject(ViewsStore);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly url = currentUrl();
  private readonly session = inject(SessionStore);
  /** The organisation's Ideas, whose Ideas views open at `/ideas`. */
  private readonly orgIdeas = computed(() => this.session.ideasBoard()?.key ?? null);
  protected readonly words = VIEW_WORDS;
  protected readonly positions = MENU_POSITIONS_START;
  protected readonly sliding = computed(() => reordering().has(VIEWS_MOTION));
  /** The view the address has open, when the list holds it. */
  readonly openView = computed(() => {
    const id = viewInUrl(this.url());
    return id && this.views.views(this.key())?.some((view) => view.id === id) ? id : null;
  });
  private readonly rows = computed(() => {
    const views = this.views.views(this.key());
    return views ? savedViews(this.key(), views, this.orgIdeas()) : [];
  });
  protected readonly count = computed(() => this.rows().length);
  /** "More views" unfolds the rest, "Fewer views" folds them, in memory only. */
  protected readonly unfolded = signal(false);
  protected readonly folds = computed(() => this.rows().length > VIEWS_FOLDED);
  /** The rows drawn: the first five, then the open view when it is not among them; all of them unfolded; none without a view. */
  protected readonly drawn = computed((): readonly SavedViewRow[] | null => {
    const rows = this.rows();
    if (rows.length === 0) return null;
    if (this.unfolded() || rows.length <= VIEWS_FOLDED) return rows;
    const first = rows.slice(0, VIEWS_FOLDED);
    const open = rows.find((row) => row.view.id === this.openView());
    return open && !first.includes(open) ? [...first, open] : first;
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => void this.views.ensure(key));
    });
  }

  protected when(iso: string): string {
    return lastChange(new Date(iso), this.now(), this.locale);
  }

  protected indexOf(view: ProjectView): number {
    return this.rows().findIndex((row) => row.view.id === view.id);
  }

  /** Alt+ArrowUp and Alt+ArrowDown on a focused row move the view one place. */
  protected moveKey(event: KeyboardEvent, view: ProjectView): void {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (!this.mayPlan()) return;
    event.preventDefault();
    void this.move(view, event.key === 'ArrowUp' ? -1 : 1);
  }

  /** One place up or down: the rows slide (transform only), focus is on the moved row, and the move is said, not toasted. */
  protected async move(view: ProjectView, step: -1 | 1): Promise<void> {
    const key = this.key();
    const ids = this.rows().map((row) => row.view.id);
    const at = ids.indexOf(view.id);
    const other = ids[at + step];
    if (other === undefined) {
      announcePolitely(
        this.injector,
        step < 0 ? VIEW_WORDS.first(view.name) : VIEW_WORDS.last(view.name),
      );
      return;
    }
    ids[at + step] = view.id;
    ids[at] = other;
    // Focus is put back in the render that moves the row (inside the transition's update), so it never rests on the body while the rows slide.
    await withReorderMotion(
      () => {
        this.views.place(key, ids);
        this.focusRow(view.id);
      },
      this.app,
      reducedMotion(),
      [VIEWS_MOTION],
    );
    const result = await this.views.reorder(key, ids);
    if (!result.ok) {
      await this.views.load(key);
      return;
    }
    announcePolitely(
      this.injector,
      step < 0 ? VIEW_WORDS.movedUp(view.name) : VIEW_WORDS.movedDown(view.name),
    );
  }

  private focusRow(id: string): void {
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`[data-view="${CSS.escape(id)}"] a`)?.focus(),
      { injector: this.injector },
    );
  }

  /** Rename opens the Showing line's name field on the view's own page. */
  protected async rename(view: ProjectView): Promise<void> {
    const row = this.rows().find((each) => each.view.id === view.id);
    if (!row) return;
    if (this.openView() !== view.id)
      await this.router.navigate([...row.link], { queryParams: row.queryParams });
    this.views.renaming.set(view.id);
  }

  protected copy(view: ProjectView): void {
    const row = this.rows().find((each) => each.view.id === view.id);
    if (!row) return;
    void this.views.copy(
      this.router.serializeUrl(
        this.router.createUrlTree([...row.link], { queryParams: row.queryParams }),
      ),
    );
  }

  protected async remove(view: ProjectView): Promise<void> {
    await this.views.remove(this.key(), this.place(), view);
    // The trigger went with its row: focus goes to a view's row that is left, else the sidebar's current row (the slide-over under 900 px keeps the page inert), else the page's heading; never the body.
    afterNextRender(
      () => {
        if (document.activeElement !== document.body) return;
        const next =
          this.host.querySelector<HTMLElement>('.view-row a') ??
          document.querySelector<HTMLElement>('#wl-sidebar a[aria-current]');
        const target = next?.closest('[inert]') ? null : next;
        (target ?? document.querySelector<HTMLElement>('main h1'))?.focus();
      },
      { injector: this.injector },
    );
  }
}
