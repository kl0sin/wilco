import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  PendingTasks,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  statusUpdateSchema,
  statusUpdatesSchema,
  type IdeaRow,
  type StatusUpdate,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { newId } from '../api/new-id';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Health } from '../ui/atoms/health';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion } from '../ui/atoms/reorder-motion';
import { NOW } from '../ui/format/now';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { postRefusal } from './idea-acts';
import { IdeaPageState } from './idea-page-state';
import { dayWords, HEALTH_WORDS, updateWords, withMentionsBack } from './idea-words';
import { IdeasStore } from './ideas.store';
import { UpdateComposer, type UpdateDraft } from './update-composer';

export { HEALTH_WORDS };

const PAGE = 20;
/** An update's sentence holds at most this many characters (ideas design, "The body"). */
const LIMIT = 2000;
const UNDO = $localize`Undo`;

/** One row of the stream as drawn: the update, the health before it where it changed ("from At risk", past deleted ones), and whether it is the newest live one (its sentence leads). */
interface Row {
  update: StatusUpdate;
  from: string | null;
  lead: boolean;
}

/**
 * Status updates on an idea's page (ideas design, "The web: the idea's page", Status updates; plan task 4.3), the body of the section's one card: for people on the board and an idea that can take one, the composer of the row (`app-update-composer`, always open here, signed with your face) as its first row; then the stream from `GET /issues/:key/updates`, newest first, 20 a page with Show more. A row: the health in a 132 px column with "from At risk" under it where it changed, the face, name and day, "edited", the sentence as plain text ("Set to At risk" for a health alone); its "⋯" holds Edit (its writer), Copy link and Delete… (its writer, or an Admin of Ideas), for people on the board. Edit is in place in a plain field (Enter saves, Escape cancels), never the comment editor. A deleted update is one line, "Olek B. deleted an update". A post leads the stream, the composer starts again with the caret in it, the header and the list's row show its health (the board's row from the answer, the header read again), and its toast's Undo deletes it, leaving the line. Focus never falls to the body.
 *
 * Inputs: `key`, the idea's key; `title`, for the composer's name and the toasts; `latest`, the idea's newest live update (`GET /ideas/:key`), whose health the composer starts from; `mayPost`, on the board and the idea not done. `focusComposer()` is what "Post an update", "Post the first update", Details' Health and the command menu call, through `IdeaPageState`.
 */
@Component({
  selector: 'app-update-stream',
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ButtonDirective,
    EntriesFoot,
    Face,
    Health,
    Icon,
    MenuItem,
    MenuPanel,
    UpdateComposer,
  ],
  host: { tabindex: '-1' },
  template: `
    @if (mayPost() && me(); as me) {
      <div class="compose">
        <app-face [person]="me" [size]="24" decorative />
        @for (round of [round()]; track round) {
          <app-update-composer
            [standing]="true"
            [subject]="title()"
            [current]="latest()?.health ?? null"
            [busy]="posting()"
            [refusal]="refusal()"
            (posted)="page.write(post($event))"
          />
        }
      </div>
    }
    <ol class="ups" aria-label="Status updates" i18n-aria-label>
      @for (row of rows(); track row.update.id) {
        @let update = row.update;
        @if (update.deleted; as gone) {
          <li class="gone" tabindex="-1" [id]="'update-' + update.id">
            <app-face [person]="gone.by" [size]="24" decorative />
            <p i18n>
              <span class="who">{{ gone.by.name }}</span> deleted an update
            </p>
            <time class="day">{{ day(gone.at) }}</time>
          </li>
        } @else {
          <li tabindex="-1" [class.lead]="row.lead" [id]="'update-' + update.id">
            <span class="health"
              ><app-health [health]="update.health" />
              @if (row.from; as from) {
                &ngsp;<small class="from" i18n>from {{ from }}</small>
              }
            </span>
            <div class="said">
              <p class="head">
                <app-face [person]="update.author" [size]="20" decorative />
                <span class="who">{{ update.author.name }}</span>
                <time class="day">{{ day(update.occurredAt) }}</time>
                @if (update.editedAt) {
                  <span class="edited" i18n>edited</span>
                }
                @if (onBoard() && editing() !== update.id) {
                  <button
                    type="button"
                    class="more"
                    appButton="ghost"
                    size="sm"
                    [cdkMenuTriggerFor]="menu"
                    [cdkMenuTriggerData]="{ update }"
                    [cdkMenuPosition]="positions"
                    [attr.aria-label]="moreLabel(update)"
                  >
                    <app-icon name="more" />
                  </button>
                }
              </p>
              @if (editing() === update.id) {
                <textarea
                  class="edit"
                  rows="1"
                  autocomplete="off"
                  aria-label="Edit your update"
                  i18n-aria-label
                  [readOnly]="saving()"
                  [value]="draft()"
                  (input)="draft.set($any($event.target).value); editWhy.set(null)"
                  (keydown)="editKey($event, update)"
                ></textarea>
                @if (editWhy(); as why) {
                  <p class="why" role="alert">{{ why }}</p>
                }
              } @else {
                <p class="say" [class.bare]="!update.body">
                  {{ update.body ? said(update.body) : bare(update) }}
                </p>
              }
            </div>
          </li>
        }
      } @empty {
        @if (loaded()) {
          <li class="none">
            <ng-container i18n>Nobody has posted an update.</ng-container>
            @if (mayPost()) {
              &ngsp;<ng-container i18n>The first one sets the health the list shows.</ng-container>
            }
          </li>
        }
      }
    </ol>
    @if (cursor()) {
      <app-entries-foot
        [busy]="loadingMore()"
        busyLabel="Loading earlier updates…"
        i18n-busyLabel
        (more)="more()"
        i18n
        >Show more</app-entries-foot
      >
    }
    <ng-template #menu let-update="update">
      <div cdkMenu appMenuPanel>
        @if (update.author.id === me()?.id) {
          <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="edit(update)" i18n>
            Edit
          </button>
        }
        <button type="button" cdkMenuItem appMenuItem (cdkMenuItemTriggered)="copy(update)" i18n>
          Copy link
        </button>
        @if (update.author.id === me()?.id || you()?.admin) {
          <div class="separator" role="separator"></div>
          <button
            type="button"
            cdkMenuItem
            appMenuItem
            tone="danger"
            (cdkMenuItemTriggered)="remove(update)"
            i18n
          >
            Delete…
          </button>
        }
      </div>
    </ng-template>
  `,
  styles: `
    /* The prototype's .box>.comp and .ups: the composer 14/24/10/20 in, its face in a 24 px column 12 before it; a row 14/20/15 in, the health in a 132 px column 16 before who and when, the newest sentence 15/24, older ones 14/22 in --text2. */
    :host {
      --health-column: calc(var(--space-32) * 4 + var(--space-4));
      --hair: 1px;
      display: block;
    }
    :host:focus,
    li:focus {
      outline: none;
    }
    .compose {
      display: grid;
      grid-template-columns: var(--space-24) minmax(0, 1fr);
      column-gap: var(--space-12);
      align-items: start;
      padding: var(--space-14) var(--space-24) var(--space-10) var(--space-20);
      box-shadow: inset 0 calc(-1 * var(--hair)) 0 var(--hairline);
    }
    .compose app-face {
      margin-block-start: var(--space-4);
    }
    .compose app-update-composer {
      margin-block-start: 0;
    }
    ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: var(--health-column) minmax(0, 1fr);
      column-gap: var(--space-16);
      padding: var(--space-14) var(--space-20) calc(var(--space-14) + var(--hair));
    }
    li + li {
      box-shadow: inset 0 var(--hair) 0 var(--hairline);
    }
    li.gone {
      grid-template-columns: var(--space-24) minmax(0, 1fr) auto;
      column-gap: var(--space-12);
      align-items: center;
    }
    .health {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      align-self: start;
      min-block-size: var(--space-24);
      padding-block-start: var(--space-2);
      font-size: var(--fs-small);
    }
    .from {
      padding-inline-start: calc(var(--space-20) + var(--hair));
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--space-24);
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .who {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .day {
      font-size: calc((var(--fs-caption) + var(--fs-small)) / 2);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .edited {
      font-size: var(--fs-caption);
    }
    .more {
      margin-inline-start: auto;
      opacity: 0;
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    li:is(:hover, :focus-within) .more,
    .more[aria-expanded='true'] {
      opacity: 1;
    }
    .say,
    .none {
      margin: var(--space-4) 0 0;
      max-inline-size: 64ch;
      font-size: var(--fs-body);
      line-height: var(--lh-long);
      color: var(--text2);
      text-wrap: pretty;
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .lead .say {
      font-size: var(--fs-emphasis);
      line-height: var(--lh-lead);
      color: var(--text);
    }
    .say.bare,
    .lead .say.bare,
    .none {
      font-size: var(--fs-body);
      line-height: var(--lh-long);
      color: var(--text3);
    }
    li.none {
      display: block;
      margin: 0;
    }
    .gone p {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .gone .who {
      font-weight: var(--fw-ui);
      color: var(--text2);
    }
    /* The composer's plain field, for an edit in place: the app's input edge, the caret as focus. */
    .edit {
      box-sizing: border-box;
      display: block;
      inline-size: 100%;
      min-block-size: var(--control-md);
      margin: var(--space-4) 0 0;
      padding: var(--space-8) var(--space-10);
      border: 0;
      border-radius: var(--radius-md);
      background: var(--field);
      box-shadow: var(--ring-hairline);
      outline: none;
      caret-color: var(--accent);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      field-sizing: content;
      resize: none;
    }
    .why {
      margin: var(--space-6) 0 0;
      font-size: var(--fs-caption);
      color: var(--danger-text);
    }
    .separator {
      block-size: var(--hair);
      margin: var(--space-4) var(--space-2);
      background: var(--hairline2);
    }
    @media (pointer: coarse) {
      .more {
        opacity: 1;
      }
    }
    @media (width < 640px) {
      .compose {
        padding: var(--space-12) var(--space-16) var(--space-8);
      }
      li {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-4);
        padding-inline: var(--space-16);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .compose {
        padding: var(--space-12) var(--space-16) var(--space-8);
      }
      li {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-4);
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class UpdateStream {
  readonly key = input.required<string>();
  readonly title = input('');
  readonly latest = input.required<IdeaRow['latestUpdate']>();
  readonly mayPost = input(false);
  /** On the board (the page's `canUpdate()`): the rows' "⋯"; none off the board, on an archived board or a deleted idea. A Shipped idea keeps them with no composer. */
  readonly onBoard = input(false);

  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly ideas = inject(IdeasStore);
  protected readonly page = inject(IdeaPageState);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly clipboard = inject(Clipboard);
  private readonly injector = inject(Injector);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly positions = MENU_POSITIONS;
  protected readonly me = inject(SessionStore).person;
  /** On the board, and an Admin of Ideas (the board's read). */
  protected readonly you = computed(() => this.page.board()?.you ?? null);

  private readonly items = signal<StatusUpdate[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly loaded = signal(false);
  protected readonly loadingMore = signal(false);
  /** The composer starts again after a post: a new one, empty, its health the idea's new one. */
  protected readonly round = signal(0);
  protected readonly posting = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  protected readonly saving = signal(false);
  protected readonly editWhy = signal<string | null>(null);
  /** The draft last sent and not yet in, its id kept while it stays the same (a retry is the same update). */
  private sent: (UpdateDraft & { id: string }) | null = null;
  private run = 0;

  protected readonly rows = computed<Row[]>(() => {
    const items = this.items();
    let lead = true;
    return items.map((update, at) => {
      const before = items.slice(at + 1).find((each) => !each.deleted);
      const row: Row = {
        update,
        from:
          !update.deleted && before && before.health !== update.health
            ? HEALTH_WORDS[before.health]()
            : null,
        lead: !update.deleted && lead,
      };
      if (!update.deleted) lead = false;
      return row;
    });
  });

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => void this.read(key));
    });
    this.page.composeWith(() => this.focusComposer());
    inject(DestroyRef).onDestroy(() => this.page.composeWith(null));
  }

  /** "Post an update", "Post the first update", Details' Health, the command menu: the composer brought into view with the caret in it; without one, the card. */
  focusComposer(): void {
    const target = this.field() ?? this.host;
    target.scrollIntoView?.({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    target.focus({ preventScroll: true });
  }

  protected day(iso: string): string {
    return dayWords(iso, this.now(), this.locale);
  }

  protected readonly said = updateWords;

  protected bare(update: StatusUpdate): string {
    return $localize`Set to ${HEALTH_WORDS[update.health]()}:health:`;
  }

  protected moreLabel(update: StatusUpdate): string {
    return $localize`More for the update of ${this.day(update.occurredAt)}:day:`;
  }

  /** The first page, and the update a link points to brought into view. */
  private read(key: string): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const result = await this.api.get(
        `/issues/${encodeURIComponent(key)}/updates?limit=${PAGE}`,
        statusUpdatesSchema,
      );
      if (run !== this.run) return;
      if (result.ok) {
        this.items.set(result.data.items);
        this.cursor.set(result.data.nextCursor);
      }
      this.loaded.set(true);
      const linked = location.hash.startsWith('#update-') ? location.hash.slice(1) : null;
      if (linked)
        this.afterRender(() => {
          const row = this.host.querySelector<HTMLElement>(`[id="${CSS.escape(linked)}"]`);
          row?.scrollIntoView?.({ block: 'center' });
          row?.focus({ preventScroll: true });
        });
    });
  }

  protected more(): Promise<void> {
    const cursor = this.cursor();
    if (!cursor || this.loadingMore()) return Promise.resolve();
    return trackPending(this.tasks, async () => {
      this.loadingMore.set(true);
      const result = await this.api.get(
        `/issues/${encodeURIComponent(this.key())}/updates?limit=${PAGE}&cursor=${encodeURIComponent(cursor)}`,
        statusUpdatesSchema,
      );
      this.loadingMore.set(false);
      if (!result.ok) {
        this.toasts.show($localize`Earlier updates did not load. Try again.`);
        return;
      }
      const first = this.items().length;
      this.items.update((items) => [...items, ...result.data.items]);
      this.cursor.set(result.data.nextCursor);
      // The foot may be gone: focus goes to the first row that came.
      this.afterRender(() =>
        this.host.querySelectorAll<HTMLElement>('ol.ups > li')[first]?.focus(),
      );
    });
  }

  protected async post(draft: UpdateDraft): Promise<void> {
    if (this.posting()) return;
    const key = this.key();
    const title = this.title();
    const same = this.sent?.health === draft.health && this.sent.body === draft.body;
    const id = same && this.sent ? this.sent.id : newId();
    this.sent = { ...draft, id };
    this.posting.set(true);
    this.refusal.set(null);
    const result = await this.ideas.postUpdate(key, { id, ...draft });
    this.posting.set(false);
    if (!result.ok) {
      // The id holds another update (one taken back meanwhile): the next post is a new one.
      if (result.error.code === 'id_conflict') this.sent = null;
      this.refusal.set(postRefusal(result.error));
      return;
    }
    this.sent = null;
    this.items.update((items) => [result.data, ...items.filter((each) => each.id !== id)]);
    this.round.update((round) => round + 1);
    this.afterRender(() => this.field()?.focus());
    void this.page.refresh(key);
    const health = HEALTH_WORDS[draft.health]();
    const said = draft.body
      ? $localize`Posted on “${title}:title:”`
      : $localize`Set to ${health}:health: on “${title}:title:”`;
    this.toasts.show(said, 'done', undefined, {
      label: UNDO,
      run: () => void this.takeBack(result.data.id),
    });
  }

  /** The toast's Undo of a post: the update deleted, so the stream keeps the line; the board and the header read again; focus back in the composer. */
  private async takeBack(id: string): Promise<void> {
    this.toasts.withdraw();
    const standing = this.toasts.standing();
    refocusAfterRender(this.injector, this.host, () => this.field());
    const result = await this.ideas.takeBack(id);
    if (result.ok) {
      this.markDeleted(id);
      void this.page.refresh(this.key());
      // A toast shown meanwhile (another change’s, with its own Undo, even in the same words) stays: the late "Taken back." never takes its place.
      if (this.toasts.standing() === standing) this.toasts.show($localize`Taken back.`, 'done');
    } else this.toasts.show($localize`The update was not taken back. Try again.`);
    refocusAfterRender(this.injector, this.host, () => this.field());
  }

  protected edit(update: StatusUpdate): void {
    this.draft.set(updateWords(update.body));
    this.editWhy.set(null);
    this.editing.set(update.id);
    this.afterRender(() => {
      const field = this.host.querySelector<HTMLTextAreaElement>('textarea.edit');
      field?.focus();
      field?.setSelectionRange(field.value.length, field.value.length);
    });
  }

  protected editKey(event: KeyboardEvent, update: StatusUpdate): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeEdit(update.id);
      return;
    }
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.page.write(this.save(update));
  }

  private closeEdit(id: string): void {
    this.editing.set(null);
    this.afterRender(() => this.menuOf(id)?.focus());
  }

  /** Enter in the edit: the sentence saved with the update's version (`PATCH /comments/:id`, by the update's rule), the row from the answer; the newest one's sentence is the header's and the list's, so both are read again. */
  private async save(update: StatusUpdate): Promise<void> {
    if (this.saving()) return;
    const body = withMentionsBack(this.draft().trim(), update.body);
    if (body === update.body) return this.closeEdit(update.id);
    if (body.length > LIMIT) {
      this.editWhy.set($localize`An update holds up to 2,000 characters. Shorten it to post.`);
      return;
    }
    this.saving.set(true);
    const result = await trackPending(this.tasks, () =>
      this.api.patch(
        `/comments/${encodeURIComponent(update.id)}`,
        { body, version: update.version },
        statusUpdateSchema,
      ),
    );
    this.saving.set(false);
    if (!result.ok) {
      this.editWhy.set(
        result.error.code === 'version_conflict'
          ? $localize`Someone changed this update meanwhile. Close it and edit it again.`
          : result.error.code === 'forbidden'
            ? $localize`You can no longer change this update.`
            : $localize`The update was not saved. Try again.`,
      );
      return;
    }
    const newest = this.rows().find((row) => row.lead)?.update.id === update.id;
    this.items.update((items) => items.map((each) => (each.id === update.id ? result.data : each)));
    this.closeEdit(update.id);
    if (newest) {
      void this.ideas.load();
      void this.page.refresh(this.key());
    }
  }

  protected copy(update: StatusUpdate): void {
    const link = `${location.origin}/issues/${encodeURIComponent(this.key())}#update-${update.id}`;
    if (this.clipboard.copy(link)) this.toasts.show($localize`Link copied.`, 'done');
    else this.toasts.show($localize`The link could not be copied.`);
  }

  /** Delete…: the app's question, then the update deleted (`DELETE /comments/:id`, final, so no Undo); its line stays where it stood, the board and the header read again. */
  protected async remove(update: StatusUpdate): Promise<void> {
    const mine = update.author.id === this.me()?.id;
    const name = update.author.name;
    let ok = false;
    const done = await this.confirm.confirm({
      heading: $localize`Delete this update?`,
      body: mine
        ? $localize`Its sentence is removed for everyone and cannot be brought back. The stream keeps a line that you deleted it.`
        : $localize`${name}:name:'s update is removed for everyone and cannot be brought back. The stream keeps a line that you deleted it.`,
      action: $localize`Delete update`,
      tone: 'danger',
      busyLabel: $localize`Deleting the update…`,
      returnTo: this.menuOf(update.id) ?? undefined,
      run: async () => {
        const result = await this.ideas.takeBack(update.id);
        ok = result.ok;
        if (!result.ok) this.toasts.show($localize`The update was not deleted. Try again.`);
      },
    });
    if (!done || !ok) {
      refocusAfterRender(this.injector, this.host, () => this.menuOf(update.id));
      return;
    }
    this.markDeleted(update.id);
    void this.page.refresh(this.key());
    this.afterRender(() =>
      this.host.querySelector<HTMLElement>(`[id="update-${CSS.escape(update.id)}"]`)?.focus(),
    );
  }

  /** The update as the server now keeps it: deleted by this person, now. */
  private markDeleted(id: string): void {
    const by = this.me();
    if (!by) return;
    const at = new Date().toISOString();
    this.items.update((items) =>
      items.map((each) =>
        each.id === id
          ? { ...each, body: '', deleted: { at, by, via: 'web', clientName: null } }
          : each,
      ),
    );
  }

  private field(): HTMLTextAreaElement | null {
    return this.host.querySelector<HTMLTextAreaElement>('app-update-composer textarea');
  }

  private menuOf(id: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`[id="update-${CSS.escape(id)}"] button.more`);
  }

  private afterRender(then: () => void): void {
    afterNextRender(then, { injector: this.injector });
  }
}
