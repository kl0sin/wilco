import {
  ApplicationRef,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import type { DeletedIssueItem } from '@wilco/contracts';
import { DeletedIssues, type DeletedReason } from '../api/deleted-issues';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { ReorderCard } from '../ui/atoms/reorder-card';
import { reducedMotion, reordering, withReorderMotion } from '../ui/atoms/reorder-motion';
import { Retry } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageState } from '../ui/molecules/page-state';
import { DeletedRow } from './deleted-row';
import { SettingsStore } from './settings.store';

const MORE_FAILED = $localize`More deleted issues could not be loaded. Try again.`;
const UNDO = $localize`Undo`;
/** The list's name in a running reorder: only its rows, card and foot take view-transition names, and only while it slides. */
const LIST = 'deleted-issues';

/** A project's Settings, Deleted issues (deleted issues design, "The web: Settings, Deleted issues"), for its Admins: every deleted issue newest first in one card of the issue list's rows (`DeletedRow`), "Show more" in its foot with no number; Restore from a row, the row leaving inside the reorder motion (its picture fades, the rows under it slide up, the card's edge with them), focus to the next Restore, and the toast with Undo, which deletes it again with no confirm and puts the row back where it was, inert until the answer. Loading shows four skeleton rows; a failed first page the framed failure with Try again; nothing deleted the app's empty state, no card. Anyone else sees the heading and one line, and nothing is asked for them. An Admin who stops being one while it is open (a 403 on a restore, a 404 on a page) reads the project again: the one line, the refusal, focus on the heading. */
@Component({
  selector: 'app-deleted-section',
  imports: [DeletedRow, EmptyState, Icon, LinkDirective, PageState, ReorderCard],
  template: `
    <section appReorderCard aria-labelledby="settings-deleted-heading">
      <h2 id="settings-deleted-heading" class="wl-heading-section" tabindex="-1" i18n>
        Deleted issues
      </h2>
      @if (!admin()) {
        <p class="lead" i18n>Deleted issues are shown to the project’s Admins.</p>
      } @else {
        <p class="lead" i18n>Issues deleted in {{ name() }}, the most recent first.</p>
        @switch (retry.busy() ? 'failed' : state()) {
          @case ('failed') {
            <app-page-state
              look="framed"
              kind="failed"
              message="The deleted issues could not be loaded."
              i18n-message
              [busy]="retry.busy()"
              (retry)="tryAgain()"
            />
          }
          @case ('loading') {
            <app-page-state kind="loading" message="Loading the deleted issues…" i18n-message>
              <div class="wl-card">
                <div class="wl-list deleted-grid">
                  @for (width of waits; track $index) {
                    <div class="wl-row wait">
                      <span class="wl-skeleton sk-type"></span>
                      <span class="wl-skeleton sk-key"></span>
                      <span class="wl-skeleton sk-title" [style.--w]="width"></span>
                      <span class="wl-skeleton sk-who"></span>
                      <span class="wl-skeleton sk-time"></span>
                    </div>
                  }
                </div>
              </div>
            </app-page-state>
          }
          @default {
            @if (items().length === 0) {
              <!-- As Fields' empty state, the section's neighbour: the art and one sentence under the section's heading. -->
              <app-empty-state [lead]="emptyLead()">
                <app-icon art name="archive" [size]="36" />
              </app-empty-state>
            } @else {
              <div
                class="wl-card card"
                [style.view-transition-name]="sliding() ? 'deleted-issues-card' : null"
              >
                <!-- role="list": Safari drops the list role of a ul whose bullets are gone. -->
                <ul
                  class="wl-list deleted-grid"
                  role="list"
                  aria-label="Deleted issues"
                  i18n-aria-label
                >
                  @for (item of items(); track item.id) {
                    <li
                      appDeletedRow
                      [item]="item"
                      [now]="clock()"
                      [archived]="archived()"
                      [busy]="busy().has(item.id)"
                      [inert]="waiting().has(item.id)"
                      [class.arrived]="arrived().has(item.id)"
                      [style.--i]="arrived().get(item.id) ?? null"
                      [style.view-transition-name]="sliding() ? 'row-' + item.id : null"
                      [style.view-transition-class]="
                        sliding() && waiting().has(item.id) ? 'wl-row wl-arriving' : null
                      "
                      (restore)="restore($event)"
                    ></li>
                  }
                </ul>
                @if (cursor()) {
                  <div
                    class="foot"
                    [style.view-transition-name]="sliding() ? 'deleted-issues-foot' : null"
                  >
                    <button type="button" appLink (click)="more()" i18n>Show more</button>
                  </div>
                }
              </div>
            }
          }
        }
      }
    </section>
  `,
  styleUrls: ['./deleted-list.css'],
  styles: `
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
  `,
})
export class DeletedSection {
  private readonly store = inject(SettingsStore);
  private readonly deleted = inject(DeletedIssues);
  private readonly toasts = inject(ToastService);
  private readonly session = inject(SessionStore);
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly now = inject(NOW);
  protected readonly retry = new Retry();
  /** The skeleton rows' title bars. */
  protected readonly waits = ['46%', '58%', '38%', '52%'];
  protected readonly admin = computed(() => this.store.project()?.role === 'Admin');
  protected readonly archived = computed(() => !!this.store.project()?.archivedAt);
  protected readonly name = computed(() => this.store.project()?.name ?? '');
  private readonly projectKey = computed(() => this.store.project()?.key ?? null);
  /** Written here, not as an i18n attribute with an interpolation: that runtime would come into the initial bundle for this one sentence. */
  protected readonly emptyLead = computed(
    () => $localize`Nothing has been deleted in ${this.name()}:project:.`,
  );
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly items = signal<readonly DeletedIssueItem[]>([]);
  protected readonly cursor = signal<string | null>(null);
  /** The time the rows' words are taken against: when their page was read, or an Undo answered. */
  protected readonly clock = signal(this.now());
  /** Rows whose restore is on its way. */
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  /** Rows an Undo put back, inert until its answer. */
  protected readonly waiting = signal<ReadonlySet<string>>(new Set());
  /** Rows that Show more brought, each with its place in its page: they fade in from their page's first one. */
  protected readonly arrived = signal<ReadonlyMap<string, number>>(new Map());
  protected readonly sliding = computed(() => reordering().has(LIST));
  private loadingMore = false;
  /** Counts first-page reads: an answer asked before a later one belongs to a list no longer shown. */
  private run = 0;
  private readonly undoing = new Set<string>();

  constructor() {
    // Only an Admin's list is read: nobody else's page asks for it.
    effect(() => {
      if (this.projectKey() === null || !this.admin()) return;
      untracked(() => void this.first());
    });
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.first());
  }

  protected async more(): Promise<void> {
    const cursor = this.cursor();
    const key = this.projectKey();
    if (cursor === null || key === null || this.loadingMore) return;
    const { run } = this;
    this.loadingMore = true;
    const answer = await this.deleted.list(key, cursor);
    this.loadingMore = false;
    if (run !== this.run) return;
    if (!answer.ok) {
      if (answer.reason === 'gone') await this.lostAdmin();
      else this.toasts.show(MORE_FAILED);
      return;
    }
    const first = this.items().length;
    this.arrived.update((shown) => {
      const next = new Map(shown);
      answer.page.items.forEach((item, index) => next.set(item.id, index));
      return next;
    });
    this.items.update((items) => [...items, ...answer.page.items]);
    this.cursor.set(answer.page.nextCursor);
    if (this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
    // The last page takes Show more away: focus goes to the first row that arrived.
    refocusAfterRender(this.injector, this.host, () => this.rowLink(first));
  }

  protected async restore(item: DeletedIssueItem): Promise<void> {
    if (this.busy().has(item.id)) return;
    const { run } = this;
    this.mark(this.busy, item.id, true);
    const outcome = await this.deleted.restore(item.key);
    this.mark(this.busy, item.id, false);
    if (run !== this.run) return;
    const at = this.items().findIndex((each) => each.id === item.id);
    if (outcome.ok) {
      this.toasts.show($localize`${item.key}:key: restored.`, 'done', undefined, {
        label: UNDO,
        run: () => void this.undo(item, at),
      });
      await this.leave(item.id, at);
      return;
    }
    await this.refused(item, at, outcome.reason);
  }

  /** The toast's Undo of a restore: the issue deleted again with no confirm, its row back where it was at once, inert until the answer, then deleted by this person just now. Refused, the row goes again and the toast says why, with no Undo. A second press sends nothing. */
  private async undo(item: DeletedIssueItem, at: number): Promise<void> {
    if (this.undoing.has(item.id)) return;
    this.undoing.add(item.id);
    const { run } = this;
    await withReorderMotion(
      () => {
        this.items.update((items) => {
          const next = items.filter((each) => each.id !== item.id);
          next.splice(Math.min(Math.max(at, 0), next.length), 0, item);
          return next;
        });
        this.mark(this.waiting, item.id, true);
      },
      this.appRef,
      reducedMotion(),
      [LIST],
    );
    const outcome = await this.deleted.deleteAgain(item.key);
    this.undoing.delete(item.id);
    this.mark(this.waiting, item.id, false);
    if (run !== this.run) return;
    if (outcome.ok) {
      const now = this.now();
      const by = this.session.person();
      this.clock.set(now);
      this.items.update((items) =>
        items.map((each) =>
          each.id === item.id
            ? {
                ...each,
                deleted: {
                  at: now.toISOString(),
                  by: by ? { id: by.id, name: by.name, image: by.image } : each.deleted.by,
                },
              }
            : each,
        ),
      );
      this.toasts.show($localize`${item.key}:key: deleted.`, 'done');
      // The toast's Undo went with its action: focus to the row's Restore.
      refocusAfterRender(this.injector, this.host, () => this.rowTarget(item.id));
      return;
    }
    if (outcome.reason === 'forbidden') {
      await this.lostAdmin();
      return;
    }
    this.toasts.show(this.deleted.refusalText(item.key, outcome.reason, 'delete'));
    await this.leave(
      item.id,
      this.items().findIndex((each) => each.id === item.id),
    );
  }

  /** What a refused restore does to its row (deleted issues design, "Restore from a row"): the toast says why; a lost role reads the project again; an archive reads it too (the Restores go with the banner); a retired status or type turns Restore into "Cannot be restored"; a 404 takes the row away. */
  private async refused(item: DeletedIssueItem, at: number, reason: DeletedReason): Promise<void> {
    if (reason === 'forbidden') {
      await this.lostAdmin();
      return;
    }
    this.toasts.show(this.deleted.refusalText(item.key, reason, 'restore'));
    if (reason === 'gone') {
      await this.leave(item.id, at);
      return;
    }
    if (reason === 'retired')
      this.items.update((items) =>
        items.map((each) => (each.id === item.id ? { ...each, restorable: false } : each)),
      );
    else if (reason === 'archived') await this.reloadProject();
    // Restore went from the row: its link holds focus.
    refocusAfterRender(this.injector, this.host, () => this.rowTarget(item.id));
  }

  /** Takes a row out inside the reorder motion; focus, when it was on the row, goes to the next row's Restore, else the previous row's, else the heading. */
  private leave(id: string, at: number): Promise<void> {
    return withReorderMotion(
      () => {
        this.items.update((items) => items.filter((each) => each.id !== id));
        refocusAfterRender(this.injector, this.host, () => {
          const rows = [...this.host.querySelectorAll<HTMLElement>('li.wl-row')];
          const row = rows[at] ?? rows[at - 1];
          return row ? this.target(row) : this.heading();
        });
      },
      this.appRef,
      reducedMotion(),
      [LIST],
    );
  }

  /** The person is no longer an Admin here (a 403 on a restore, a 404 on a page): the project is read again, so the section shows the one line and the nav drops its entry; the refusal is said and focus goes to the heading. */
  private async lostAdmin(): Promise<void> {
    this.run++;
    await this.reloadProject();
    this.toasts.show(this.deleted.refusalText('', 'forbidden', 'restore'));
    afterNextRender(() => this.heading()?.focus(), { injector: this.injector });
  }

  private async reloadProject(): Promise<void> {
    const key = this.projectKey();
    if (key !== null) await this.store.load(key);
  }

  private async first(): Promise<void> {
    const key = this.projectKey();
    if (key === null) return;
    const run = ++this.run;
    this.loadingMore = false;
    const answer = await this.deleted.list(key);
    if (run !== this.run) return;
    this.clock.set(this.now());
    if (answer.ok) {
      this.items.set(answer.page.items);
      this.cursor.set(answer.page.nextCursor);
      this.arrived.set(new Map());
      this.state.set('ready');
    } else if (answer.reason === 'gone') await this.lostAdmin();
    else if (this.state() !== 'ready') this.state.set('failed');
  }

  private mark(set: typeof this.busy, id: string, on: boolean): void {
    set.update((ids) => {
      const next = new Set(ids);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  private heading(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('h2');
  }

  private rowLink(index: number): HTMLElement | null {
    return this.host.querySelectorAll<HTMLElement>('li.wl-row a.wl-row-link')[index] ?? null;
  }

  /** A row's Restore, else its link. */
  private target(row: HTMLElement): HTMLElement | null {
    return row.querySelector<HTMLElement>('.end button') ?? row.querySelector<HTMLElement>('a');
  }

  private rowTarget(id: string): HTMLElement | null {
    const index = this.items().findIndex((each) => each.id === id);
    const row = this.host.querySelectorAll<HTMLElement>('li.wl-row')[index];
    return row ? this.target(row) : this.heading();
  }
}
