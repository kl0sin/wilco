import { Injectable, Injector, PendingTasks, afterNextRender, effect, inject } from '@angular/core';
import {
  boardFieldSchema,
  boardViewSchema,
  shownViewSchema,
  viewFallback,
  type BoardField,
  type BoardView,
  type CreateBoardField,
  type PutBoardView,
  type ShownView,
} from '@wilco/contracts';
import { ApiClient, type Refusal } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ToastService } from '../toasts/toast.service';
import type { FieldResult, OptionsBody } from './columns-panel';
import { IdeaActs } from './idea-acts';
import { IdeasStore } from './ideas.store';

/** How long a change of the view rests before it is sent (ideas design, "Columns"): the last change wins. */
export const VIEW_DEBOUNCE_MS = 400;

/** Two views draw the same list: the same columns in the same order, grouping and sort. */
export const sameView = (a: BoardView, b: BoardView) =>
  a.group === b.group && a.sort === b.sort && a.columns.join() === b.columns.join();

/** A person field the view groups or sorts by needs the board's people for its names. */
const namesPeople = (view: BoardView, fields: readonly BoardField[]) =>
  fields.some(
    (field) =>
      field.type === 'user' &&
      (view.group === `field:${field.id}` || view.sort.startsWith(`field:${field.id}`)),
  );

/** What a refused default says. */
function defaultRefusal(error: Refusal): string {
  if (error.code === 'forbidden')
    return $localize`Only people on the board make the board’s default. Anyone on it can add you.`;
  if (error.code === 'project_archived')
    return $localize`The Ideas board is archived: its default view stays as it was.`;
  return $localize`The board’s default was not changed. Try again.`;
}

/** What a refused own view or reset says. */
function viewRefusal(error: Refusal): string {
  if (error.code === 'project_archived')
    return $localize`The Ideas board is archived: your view stays as it was.`;
  return $localize`Your view was not kept. Try again.`;
}

/** What a refused field command says, beside the form; `errors` go to the form's own fields. */
function fieldRefusal(error: Refusal): FieldResult {
  const errors = (error['fields'] ?? {}) as Readonly<Record<string, string>>;
  if (error.code === 'validation_failed') return { ok: false, say: null, errors };
  const say =
    error.code === 'forbidden'
      ? $localize`Only people on the board change its fields. Anyone on it can add you.`
      : error.code === 'project_archived'
        ? $localize`The Ideas board is archived: its fields stay as they are.`
        : error.code === 'field_shared'
          ? $localize`Shared with another project now: an Admin changes its options.`
          : error.code === 'version_conflict'
            ? $localize`Someone changed this field meanwhile; it shows their change now.`
            : error.code === 'field_not_found'
              ? $localize`This field is no longer on the board.`
              : $localize`The field was not saved. Try again.`;
  return { ok: false, say, errors: {} };
}

/**
 * A person's view of the Ideas list and the board's fields (ideas design, "Columns", "Sort", the view's line; plan task 5.4), provided by the page. A change of grouping, sort or columns is drawn at once and sent 400 ms after the last one (`PUT /ideas/view`); the answer is what the list then draws, and whether the view is the person's own (`mine`) is only ever taken from an answer. A failed save puts the view the server kept back and says so in a toast. Reset (`DELETE /ideas/view`) and Make default (`PUT /ideas/view/default`) send a change still waiting first, so the default is the view on the page; adding a field or changing its options reads the board again, whose answer holds the field, its options and the view the server appended it to.
 */
@Injectable()
export class IdeaViews {
  private readonly store = inject(IdeasStore);
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly acts = inject(IdeaActs);
  private readonly injector = inject(Injector);
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The change waiting for its 400 ms. */
  private waiting: PutBoardView | null = null;
  /** Only the answer to the latest save is drawn. */
  private run = 0;
  /** The save on its way, which Reset, Make default and a new field wait for. */
  private sending: Promise<void> = Promise.resolve();
  /** Saves sent and not answered. */
  private outstanding = 0;
  /** The view the server last answered, put back when a save fails. */
  private kept: ShownView | null = null;

  constructor() {
    // A view grouped or sorted by a person field names its people.
    effect(() => {
      const board = this.store.board();
      if (board && namesPeople(board.view, board.fields)) void this.acts.wantPeople();
    });
  }

  /** A change of the view: drawn at once, sent once changes rest. */
  change(view: PutBoardView): void {
    const board = this.store.board();
    if (!board) return;
    if (!this.waiting && this.outstanding === 0) this.kept = board.view;
    this.store.patchBoard({
      view: { ...viewFallback(view, board.fields, board.boardView), mine: board.view.mine },
    });
    this.waiting = view;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), VIEW_DEBOUNCE_MS);
  }

  /** Sends the change waiting, now, and waits for every save on its way. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    const view = this.waiting;
    this.waiting = null;
    if (view) this.sending = this.send(view);
    return this.sending;
  }

  private send(view: PutBoardView): Promise<void> {
    const run = ++this.run;
    this.outstanding++;
    return trackPending(this.tasks, async () => {
      const result = await this.api.put(`${this.store.base()}/view`, view, shownViewSchema);
      this.outstanding--;
      if (result.ok) this.kept = result.data;
      if (run !== this.run || this.waiting) return;
      if (result.ok) {
        this.store.patchBoard({ view: result.data });
        // Kept less than was sent: a field went from the board meanwhile, so its fields are read again.
        if (!sameView(result.data, view)) await this.store.load();
        return;
      }
      // The controls go back to the view the server kept.
      if (this.kept) this.store.patchBoard({ view: this.kept });
      this.toasts.show(viewRefusal(result.error), 'failure');
    });
  }

  /** Reset to the board's: the person's own row deleted, then the board read again. Focus goes to Group, since Reset goes with the line; a refused reset leaves the line, and focus on Reset. */
  async reset(): Promise<void> {
    await this.flush();
    this.run++;
    const reset = await trackPending(this.tasks, async () => {
      const result = await this.api.delete(`${this.store.base()}/view`);
      if (!result.ok) {
        this.toasts.show(viewRefusal(result.error), 'failure');
        return false;
      }
      await this.store.load();
      return true;
    });
    if (reset) this.focusControls();
  }

  /** Group, or the View menu where the three are one (below 640 px): the button that is drawn, where focus goes when the view's line leaves with the button pressed. */
  private focusControls(): void {
    afterNextRender(
      () => {
        const buttons = [
          ...document.querySelectorAll<HTMLElement>('app-idea-view-menus button.ctl'),
        ];
        (buttons.find((button) => button.getClientRects().length > 0) ?? buttons[0])?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The view on the page made the board's default: nobody's own view changes. */
  async makeDefault(): Promise<void> {
    await this.flush();
    const board = this.store.board();
    if (!board) return;
    const { columns, group, sort } = board.view;
    await trackPending(this.tasks, async () => {
      const result = await this.api.put(
        `${this.store.base()}/view/default`,
        { columns, group, sort },
        boardViewSchema,
      );
      if (!result.ok) {
        this.toasts.show(defaultRefusal(result.error), 'failure');
        return;
      }
      this.store.patchBoard({ boardView: result.data });
      // The view is the board's now: the line leaves with Make default, so focus goes to the controls.
      const now = this.store.board();
      if (now && sameView(now.view, now.boardView)) this.focusControls();
      this.toasts.show(
        $localize`Everyone who has not changed their own view now opens on this one.`,
        'done',
      );
    });
  }

  /** "Add a field" (`POST /ideas/fields`): the field, switched on for ideas and appended to this person's view; then the board read again. */
  readonly add = async (body: CreateBoardField): Promise<FieldResult> => {
    await this.flush();
    this.run++;
    return trackPending(this.tasks, async (): Promise<FieldResult> => {
      const result = await this.api.post(`${this.store.base()}/fields`, body, boardFieldSchema);
      if (!result.ok) return fieldRefusal(result.error);
      await this.store.load();
      return { ok: true, field: result.data };
    });
  };

  /** "Options" saved (`PATCH /ideas/fields/:id` with the field's version): for everyone at once; the board read again. A conflict or a field shared meanwhile reads it again too, so the form opens on what is there now. */
  readonly saveOptions = async (field: BoardField, body: OptionsBody): Promise<FieldResult> =>
    trackPending(this.tasks, async (): Promise<FieldResult> => {
      const result = await this.api.patch(
        `${this.store.base()}/fields/${encodeURIComponent(field.id)}`,
        body,
        boardFieldSchema,
      );
      if (!result.ok) {
        if (result.error.code !== 'validation_failed') await this.store.load();
        return fieldRefusal(result.error);
      }
      await this.store.load();
      return { ok: true, field: result.data };
    });
}
