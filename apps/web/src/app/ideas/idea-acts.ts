import {
  ApplicationRef,
  Injectable,
  Injector,
  PendingTasks,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import {
  projectPeopleSchema,
  type IdeaHealth,
  type IdeaRow,
  type PersonRef,
} from '@wilco/contracts';
import { ApiClient, type Refusal } from '../api/api-client';
import { newId } from '../api/new-id';
import { trackPending } from '../api/pending';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { reducedMotion, withReorderMotion } from '../ui/atoms/reorder-motion';
import { HEALTH_WORDS, IDEAS_LIST } from './idea-words';
import { IdeasStore, type IdeaChange } from './ideas.store';
import type { UpdateDraft } from './update-composer';
import { tokenMs } from '../live/flip';

const UNDO = $localize`Undo`;

/** What a refused post says under the composer's field; its text stays. */
export function postRefusal(error: Refusal): string {
  if (error.code === 'forbidden')
    return $localize`Only people on the board post updates. Anyone on it can add you.`;
  if (error.code === 'project_archived')
    return $localize`The Ideas board is archived: nothing can be posted until it is unarchived.`;
  if (error.code === 'id_conflict')
    return $localize`An update from this draft was posted before. Post again to add this one as a new update.`;
  if (error.code === 'offline')
    return $localize`The update was not posted: there is no connection. Try again.`;
  return $localize`The update was not posted. Try again.`;
}

/** What a refused save in place says in a toast, in the issue rail's words (`issues/save-messages.ts`, written again here: a feature never imports another); the value shown is the one kept. */
function editRefusal(reason: string): string {
  if (reason === 'conflict')
    return $localize`Someone changed this idea meanwhile; it shows their change now.`;
  if (reason === 'forbidden') return $localize`You can no longer change issues in this project.`;
  if (reason === 'project_archived') return $localize`This project is archived.`;
  return $localize`Your change was not saved. Try again.`;
}

/** What a refused move says in a toast; the board was read again, so the order shown is the server's. */
function moveRefusal(key: string, code: string): string {
  if (code === 'forbidden')
    return $localize`${key}:key: was not moved: you can no longer change ideas here. The board shows its order now.`;
  if (code === 'project_archived')
    return $localize`${key}:key: was not moved: the Ideas board is archived. The board shows its order now.`;
  return $localize`${key}:key: was not moved. The board shows its order now; try again.`;
}

/** A row, group head or Show more while it slides past an opening or closing composer. */
const SLIDING = { position: 'relative', 'z-index': '1', background: 'var(--card)' };

/** A row's title, where focus stays through a move. */
const titleOf = (key: string) =>
  document.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"] a.title`);

/** The row's Update button, where focus goes back after the composer closes, a post and its Undo. */
const updateButton = (key: string) =>
  document.querySelector<HTMLElement>(`li[data-key="${CSS.escape(key)}"] button.update`);
/** A fact's trigger on a row, where focus stays through its save. */
const factTrigger = (key: string, slot: string) =>
  document.querySelector<HTMLElement>(
    `li[data-key="${CSS.escape(key)}"] [data-slot="${CSS.escape(slot)}"] button`,
  );

/**
 * What people on the board do on a row of the Ideas list (ideas plan, tasks 3.1 and 3.2), provided by the page so the rows stay drawings of the board: one composer open at a time, in the state zone of its row (Update, a click on the health or U), posting through the store with an id kept while the draft stays the same (a retry is the same update), the row then drawn from the answer, the toast "Posted on “…”" or "Set to Off track on “…”" with Undo, which deletes the update and reads the board again; a refusal kept under the field. Edits in place go through the store's queue for the row, each with the row's version; the select shows the value kept and is busy meanwhile, so nothing wrong is ever drawn; a save says nothing, as the issue rail does; a 409 or a refusal is said in a toast. Focus never falls to the body: it goes back to Update, or stays on the fact being saved.
 */
@Injectable()
export class IdeaActs {
  private readonly store = inject(IdeasStore);
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private askedPeople = false;
  private peopleRead: Promise<void> = Promise.resolve();
  /** The key of the row whose composer is open. */
  readonly composing = signal<string | null>(null);
  /** The key of the row whose post is on its way. */
  readonly posting = signal<string | null>(null);
  /** Why the last post on a row was refused, said under its field. */
  readonly refused = signal<{ key: string; text: string } | null>(null);
  /** The facts whose save is on its way, as `<key> <slot>`. */
  readonly saving = signal<ReadonlySet<string>>(new Set());
  /** The fact last saved, as `<key> <slot>`: an empty field just cleared stays shown there, so focus can stay on it. */
  readonly lastSaved = signal<string | null>(null);
  /** A field added from Columns in this visit: its empty slot named on every row. */
  readonly fresh = signal<string | null>(null);
  /** The board's people (`GET /projects/IDEA/people`, as the filter bar's people menus read a project's), for the owner's menu: read once, when a menu first may need them; null until then. */
  readonly people = signal<readonly PersonRef[] | null>(null);
  /** The id of the draft last sent and not yet in, kept while its row, health and words stay the same. */
  private sent: { key: string; health: IdeaHealth; body: string; id: string } | null = null;
  /** The slide running on each row, which the next slide on it takes over from. */
  private readonly slides = new WeakMap<HTMLElement, Animation>();

  /**
   * The composer opening or closing grows or shrinks its row: the rows under it (and the group heads and Show more under it) slide to their new place by transform alone (the reorder motion's length and curve), so nothing below jumps; at once under reduced motion. Rows above it do not move.
   */
  private slide(change: () => void): void {
    const rows = () => [
      ...document.querySelectorAll<HTMLElement>(
        'app-idea-groups li[data-key], app-idea-groups .gh, app-idea-groups .lmore',
      ),
    ];
    const still =
      typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const before = still
      ? null
      : new Map(rows().map((row) => [row, row.getBoundingClientRect().top]));
    change();
    if (!before) return;
    afterNextRender(
      () => {
        const duration = tokenMs('--dur-base', 0);
        const easing =
          getComputedStyle(document.documentElement).getPropertyValue('--curve-out').trim() ||
          'ease-out';
        const now = rows();
        // A slide still running (Update, then Escape at once; another row opened while one closes) stops where it stands before the rows are read, so the next one starts from what is drawn.
        for (const row of now) this.slides.get(row)?.cancel();
        for (const row of now) {
          const delta = (before.get(row) ?? NaN) - row.getBoundingClientRect().top;
          if (!delta || typeof row.animate !== 'function') continue;
          const slide = row.animate(
            [{ transform: `translateY(${delta}px)` }, { transform: 'none' }],
            { duration, easing },
          );
          this.slides.set(row, slide);
          // While it slides, the row is drawn on the card's surface over the composer: opening, the rows uncover it as they go down; closing, they cover it as it fades, so its edge never crosses a line of it in sight.
          Object.assign(row.style, SLIDING);
          slide.onfinish = slide.oncancel = () => {
            // Only the row's own slide ends it: a stopped one's end comes later, while the next one still runs.
            if (this.slides.get(row) !== slide) return;
            this.slides.delete(row);
            for (const name of Object.keys(SLIDING)) row.style.removeProperty(name);
          };
        }
      },
      { injector: this.injector },
    );
  }

  /** Reads the board's people once (the owner's and a person field's menus); a failure lets the next ask try again. Resolves when the read is in. */
  wantPeople(): Promise<void> {
    if (this.askedPeople) return this.peopleRead;
    this.askedPeople = true;
    const key = this.store.board()?.project.key ?? 'IDEA';
    return (this.peopleRead = trackPending(this.tasks, async () => {
      const result = await this.api.get(
        `/projects/${encodeURIComponent(key)}/people`,
        projectPeopleSchema,
      );
      if (result.ok) this.people.set(result.data);
      else this.askedPeople = false;
    }));
  }

  /** Update, the health or U: opens the row's composer (closing any other), or closes it when it is the open one. */
  open(key: string): void {
    if (this.composing() === key) {
      this.close(key);
      return;
    }
    this.refused.set(null);
    this.slide(() => this.composing.set(key));
  }

  /** Cancel or Escape: the composer closes and focus goes back to Update. */
  close(key: string): void {
    if (this.composing() !== key) return;
    this.slide(() => this.composing.set(null));
    this.refused.set(null);
    this.focusAfterRender(() => updateButton(key));
  }

  async post(row: IdeaRow, draft: UpdateDraft): Promise<void> {
    const { key, title } = row;
    if (this.posting() !== null) return;
    const same =
      this.sent?.key === key && this.sent.health === draft.health && this.sent.body === draft.body;
    const id = same && this.sent ? this.sent.id : newId();
    this.sent = { key, ...draft, id };
    this.posting.set(key);
    this.refused.set(null);
    const result = await this.store.postUpdate(key, { id, ...draft });
    this.posting.set(null);
    if (!result.ok && result.error.code === 'issue_not_found') {
      await this.gone(key, title);
      return;
    }
    if (!result.ok) {
      // The id holds another update (one taken back meanwhile): the next post is a new one (the issue page's comment does the same).
      if (result.error.code === 'id_conflict') this.sent = null;
      // The toast before it ("Taken back.") would cover the refusal and Cancel on a narrow screen: the refusal is said under the field alone.
      this.toasts.dismiss();
      this.refused.set({ key, text: postRefusal(result.error) });
      return;
    }
    this.sent = null;
    if (this.composing() === key) this.slide(() => this.composing.set(null));
    this.focusAfterRender(() => updateButton(key));
    const health = HEALTH_WORDS[draft.health]();
    const said = draft.body
      ? $localize`Posted on “${title}:title:”`
      : $localize`Set to ${health}:health: on “${title}:title:”`;
    this.toasts.show(said, 'done', undefined, {
      label: UNDO,
      run: () => void this.takeBack(key, result.data.id),
    });
  }

  /** The idea is no longer there (deleted, or hidden from this person meanwhile): said in a toast, as the issue page says it of a comment; the board read again, so its row leaves; focus to the next row's title, or the one before, never the body. */
  private async gone(key: string, title: string): Promise<void> {
    this.sent = null;
    const keys = [...document.querySelectorAll<HTMLElement>('app-idea-groups li[data-key]')].map(
      (li) => li.dataset['key']!,
    );
    const at = keys.indexOf(key);
    const near = [keys[at + 1], keys[at - 1]].filter((each) => each !== undefined);
    this.composing.set(null);
    this.toasts.show(
      $localize`“${title}:title:” is no longer there, so your update was not posted.`,
    );
    await this.store.load();
    refocusAfterRender(
      this.injector,
      document.body,
      () => near.map(titleOf).find((each) => each !== null) ?? null,
    );
  }

  /** The toast's Undo of a post. */
  private async takeBack(key: string, id: string): Promise<void> {
    // The Undo goes at once, so a second press sends nothing; focus, which was on it, goes back to the row.
    this.toasts.withdraw();
    const standing = this.toasts.standing();
    refocusAfterRender(this.injector, document.body, () => updateButton(key));
    const result = await this.store.takeBack(id);
    // A toast shown meanwhile (another change’s, with its own Undo, even in the same words) stays: the late "Taken back." never takes its place.
    if (result.ok) {
      if (this.toasts.standing() === standing) this.toasts.show($localize`Taken back.`, 'done');
    } else this.toasts.show($localize`The update was not taken back. Try again.`);
    refocusAfterRender(this.injector, document.body, () => updateButton(key));
  }

  /** Whether the fact `slot` of the row `key` is being saved. */
  isSaving(key: string, slot: string): boolean {
    return this.saving().has(`${key} ${slot}`);
  }

  /** Saves a change in place through the store's queue for the row; nothing is said on a save, as the issue rail says nothing (ideas design, "The row"); a refusal or a 409 is said in a toast, a dropped save says nothing. */
  async edit({ key }: IdeaRow, slot: string, change: IdeaChange, basedOn?: number): Promise<void> {
    const busy = `${key} ${slot}`;
    this.saving.update((now) => new Set(now).add(busy));
    const outcome = await this.store.edit(key, change, basedOn);
    this.saving.update((now) => {
      const next = new Set(now);
      next.delete(busy);
      return next;
    });
    if (outcome.ok) {
      this.lastSaved.set(busy);
      // A first value or a Clear draws the field in another place on the row: focus follows it there.
      refocusAfterRender(this.injector, document.body, () => factTrigger(key, slot));
      return;
    }
    if (outcome.reason === 'dropped') return;
    this.toasts.show(editRefusal(outcome.reason));
    refocusAfterRender(this.injector, document.body, () => factTrigger(key, slot));
  }

  /**
   * Alt+↑ or Alt+↓ on a title in our order (ideas design, "Sort"; the backlog's way): the row slides to its place before or after its neighbour in its group, said politely in the backlog's words ("Moved IDEA-3 below IDEA-7."), focus kept on its title; a refusal puts the server's order back and says so in a toast.
   */
  async move(key: string, place: { before: string } | { after: string }): Promise<void> {
    const appRef = this.injector.get(ApplicationRef);
    const other = 'before' in place ? place.before : place.after;
    announcePolitely(
      this.injector,
      'before' in place
        ? $localize`Moved ${key}:key: above ${other}:other:.`
        : $localize`Moved ${key}:key: below ${other}:other:.`,
    );
    let slid: () => void = () => undefined;
    const placed = new Promise<void>((done) => (slid = done));
    const answered = this.store.move(key, place, async (apply) => {
      await withReorderMotion(apply, appRef, reducedMotion(), [IDEAS_LIST]);
      // Once the list is drawn in its new order (the next move reads it): Angular moved the row's element, which takes its focus away, so it goes back to the title.
      await new Promise<void>((drawn) => afterNextRender(drawn, { injector: this.injector }));
      titleOf(key)?.focus();
      slid();
    });
    void answered.then((refused) => {
      refocusAfterRender(this.injector, document.body, () => titleOf(key));
      if (refused !== null) {
        titleOf(key)?.focus();
        this.toasts.show(moveRefusal(key, refused));
      }
    });
    // The next move is asked for once this row stands in its new place, never before the server answers.
    await Promise.race([placed, answered]);
  }

  /** Runs `move` after the moves asked for before it have slid, so each reads the order they left (Alt+↓ pressed twice moves two places). */
  queue(move: () => Promise<void> | void): void {
    this.moving = this.moving.then(move);
  }
  private moving: Promise<unknown> = Promise.resolve();

  /** Said when a title at its group's edge is asked to go further, or at the last shown row before Show more: nothing is sent. */
  edge(key: string, up: boolean, group: string | null, more = false): void {
    announcePolitely(
      this.injector,
      more
        ? $localize`${key}:key: is the last idea shown. Show more shows the ideas after it.`
        : group
          ? up
            ? $localize`${key}:key: is already at the top of ${group}:group:.`
            : $localize`${key}:key: is already at the bottom of ${group}:group:.`
          : up
            ? $localize`${key}:key: is already at the top.`
            : $localize`${key}:key: is already at the bottom.`,
    );
  }

  private focusAfterRender(target: () => HTMLElement | null): void {
    afterNextRender(() => target()?.focus(), { injector: this.injector });
  }
}
