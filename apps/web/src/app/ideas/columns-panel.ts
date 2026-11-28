import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  BUILT_IN_COLUMNS,
  STATUS_COLOURS,
  type BoardField,
  type ChangeField,
  type ColumnId,
  type CreateBoardField,
  type IdeasBoard,
} from '@wilco/contracts';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import {
  ReorderList,
  ReorderRowBelow,
  ReorderRowEnd,
  ReorderRowTemplate,
} from '../ui/molecules/reorder-list';
import { Select } from '../ui/molecules/select';
import { FieldForm } from '../settings/field-form';

/** What a field command answered: the field, or why not (`say` beside the form, `errors` on its own fields). */
export type FieldResult =
  | { ok: true; field: BoardField }
  | { ok: false; say: string | null; errors: Readonly<Record<string, string>> };
/** "Options" saved: the field form's body with the field's version. */
export type OptionsBody = ChangeField;
type Kind = CreateBoardField['type'];

/** The built-in columns in the list's words. */
const BUILT_IN_NAMES: Readonly<Record<(typeof BUILT_IN_COLUMNS)[number], string>> = {
  health: $localize`Health`,
  update: $localize`Latest update`,
  delivery: $localize`Delivery`,
  owner: $localize`Owner`,
  stage: $localize`Stage`,
  raised: $localize`Raised by`,
  comment: $localize`Last comment`,
  updated: $localize`Updated`,
};
/** The six kinds a field from the board takes (no checkbox), in the design's order. */
const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'text', label: $localize`Text` },
  { value: 'number', label: $localize`Number` },
  { value: 'select', label: $localize`One of a list` },
  { value: 'multi_select', label: $localize`Several of a list` },
  { value: 'user', label: $localize`Person` },
  { value: 'date', label: $localize`Date` },
];
const isList = (field: BoardField | undefined) =>
  field?.type === 'select' || field?.type === 'multi_select';

/** One column as the panel draws it. */
interface Column {
  id: ColumnId;
  name: string;
  field: BoardField | undefined;
}

/**
 * What "Columns" opens on the Ideas list (ideas design, "Columns"; the prototype's `.cols` panel): the title first and fixed ("always first"), then the view's shown columns in its order on the app's reorder list (the grip, Move up and Move down, and Alt+↑ and Alt+↓ on a column's checkbox, focus kept on it), then every other column unticked; a checkbox per column shows or hides it, a column shown goes last. Beside a column: Health's "names fixed", "Shown as the groups" on the grouping, "Options" on the board's list fields for people on the board, and on a field shared with another project the sentence that an Admin changes its options there. At its foot, "Add a field" for people on the board: a name, one of six kinds, and for a list its options one per line. "Options" opens the settings' field form, loaded when first opened, the same form as Organisation settings in its embedded mode (no card, plain option rows, the field named in the panel's head). Presentational: it emits the columns and runs the page's field commands, said back beside the form when refused.
 */
@Component({
  selector: 'app-columns-panel',
  imports: [
    NgTemplateOutlet,
    ButtonDirective,
    CheckboxDirective,
    FieldForm,
    FormField,
    Icon,
    InputDirective,
    ReorderList,
    ReorderRowBelow,
    ReorderRowEnd,
    ReorderRowTemplate,
    Select,
  ],
  template: `
    @let open = optionsOf();
    @if (open) {
      <div class="head">
        <button type="button" appButton="ghost" size="sm" class="back" (click)="back(open.id)">
          <app-icon name="chevron-left" [size]="10" /><ng-container i18n>Columns</ng-container>
        </button>
        <span class="title" aria-hidden="true">{{ open.name }}</span>
      </div>
      @if (optionsSay(); as say) {
        <p class="say" role="alert">{{ say }}</p>
      }
      @defer (on immediate) {
        <app-field-form
          [framed]="false"
          [embedded]="true"
          [field]="open"
          [busy]="busy()"
          [errors]="optionErrors()"
          (submitted)="saveOptionsOf(open, $event)"
          (cancelled)="back(open.id)"
        />
      }
      <p class="note options-note" i18n>
        For everyone on the board, at once. The order is the order of the groups and the menus.
      </p>
    } @else if (adding()) {
      <form
        class="add"
        novalidate
        (submit)="$event.preventDefault(); create()"
        (keydown.escape)="cancelAdd($event)"
      >
        <h3 class="title" i18n>Add a field</h3>
        <app-form-field label="Name" i18n-label [error]="nameError()">
          <input
            appInput
            name="name"
            maxlength="60"
            autocomplete="off"
            [value]="name()"
            (input)="typed($any($event.target).value)"
          />
        </app-form-field>
        <app-form-field label="Kind" i18n-label>
          <app-select [options]="kinds" [value]="kind()" (valueChange)="kind.set($event)" />
        </app-form-field>
        @if (kind() === 'select' || kind() === 'multi_select') {
          <app-form-field label="Options" i18n-label hint="One per line" i18n-hint>
            <textarea
              appInput
              name="options"
              rows="4"
              [value]="lines()"
              (input)="lines.set($any($event.target).value)"
            ></textarea>
          </app-form-field>
        }
        <p class="note" i18n>
          The board’s field: in Columns and More filters for everyone at once, empty until someone
          fills it. Its kind cannot change later.
        </p>
        @if (addSay(); as say) {
          <p class="say" role="alert">{{ say }}</p>
        }
        <div class="acts">
          <button type="button" appButton size="sm" (click)="cancelAdd()" i18n>Cancel</button>
          <button type="submit" appButton="ink" size="sm" [busy]="busy()" i18n>Create</button>
        </div>
      </form>
    } @else {
      <div class="head">
        <h3 class="title" i18n>Columns</h3>
        <small>{{ whose() }}</small>
      </div>
      <ul class="list">
        <li class="line fixed">
          <span class="room"></span>
          <label
            ><input type="checkbox" appCheckbox checked disabled /><ng-container i18n
              >Idea, the title and pitch</ng-container
            ></label
          >
          <span class="kind" i18n>always first</span>
        </li>
      </ul>
      <app-reorder-list
        [items]="shown()"
        label="Columns, in order"
        i18n-label
        [nameOf]="nameOf"
        [idOf]="idOf"
        [framed]="false"
        [dense]="true"
        [busy]="settling()"
        (moved)="moved($event)"
      >
        <ng-template appReorderRow [appReorderRowOf]="shown()" let-column>
          <ng-container *ngTemplateOutlet="label; context: { $implicit: column, on: true }" />
        </ng-template>
        <ng-template appReorderRowEnd [appReorderRowEndOf]="shown()" let-column>
          <ng-container *ngTemplateOutlet="end; context: { $implicit: column }" />
        </ng-template>
        <ng-template appReorderRowBelow [appReorderRowBelowOf]="shown()" let-column>
          <ng-container *ngTemplateOutlet="shared; context: { $implicit: column }" />
        </ng-template>
      </app-reorder-list>
      @if (hidden().length) {
        <ul class="list">
          @for (column of hidden(); track column.id) {
            <li class="line" [attr.data-col]="column.id">
              <span class="room"></span>
              <ng-container *ngTemplateOutlet="label; context: { $implicit: column, on: false }" />
              <span class="end">
                <ng-container *ngTemplateOutlet="end; context: { $implicit: column }" />
              </span>
              <ng-container *ngTemplateOutlet="shared; context: { $implicit: column }" />
            </li>
          }
        </ul>
      }
      <div class="foot">
        <p [id]="helpId" class="help" i18n>
          Alt+↑ or Alt+↓ on a shown column, or its grip, moves it.
        </p>
        @if (board().you.onBoard) {
          <button type="button" appButton size="sm" class="add-field" (click)="startAdd()">
            <app-icon name="plus" [size]="10" /><ng-container i18n>Add a field</ng-container>
          </button>
        }
      </div>
    }

    <ng-template #label let-column let-on="on">
      <div class="named" [attr.data-col]="on ? column.id : null">
        <label
          ><input
            type="checkbox"
            appCheckbox
            [checked]="on"
            [describedBy]="on ? helpId : null"
            [attr.aria-keyshortcuts]="on ? 'Alt+ArrowUp Alt+ArrowDown' : null"
            (change)="toggle(column.id, on)"
            (keydown)="key($event, column)"
          /><span class="name" [title]="column.name">{{ column.name }}</span></label
        >
        @if (column.id === board().view.group) {
          <small class="grouped under" i18n>Shown as the groups</small>
        }
      </div>
    </ng-template>
    <!-- Under the row's first line, across the name's and the end's columns: the row's full width whatever its end holds. -->
    <ng-template #shared let-column>
      @if (column.field?.shared && isList(column.field)) {
        <small class="shared">{{ sharedSentence(column.field) }}</small>
      }
    </ng-template>
    <ng-template #end let-column>
      @if (column.id === 'health') {
        <span class="kind" i18n>names fixed</span>
      }
      @if (column.id === board().view.group) {
        <span class="kind grouped beside" i18n>Shown as the groups</span>
      }
      @if (board().you.onBoard && isList(column.field) && !column.field?.shared) {
        <button
          type="button"
          appButton="ghost"
          size="sm"
          class="options"
          [attr.data-options]="column.field?.id"
          [attr.aria-label]="optionsLabel(column.name)"
          (click)="openOptions(column.field)"
          i18n
        >
          Options
        </button>
      }
    </ng-template>
  `,
  styles: `
    /* A row's first line: 34 px, or inside the list the Move buttons' height (touch). Declared where it is used, so it reads the list's own --reorder-move. */
    .named,
    .line {
      --columns-line: max(
        calc(var(--control-md) + var(--space-2)),
        var(--reorder-move, calc(var(--control-md) + var(--space-2)))
      );
    }
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-4);
      min-inline-size: 0;
    }
    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-8);
      padding: var(--space-4) var(--space-8) var(--space-6);
    }
    .title {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
    }
    small,
    .kind,
    .help,
    .note {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .head small {
      white-space: nowrap;
    }
    .back {
      gap: var(--space-6);
      color: var(--text2);
    }
    /* The title's row and the hidden columns: the dense reorder list's rows, their grip's room kept, so every checkbox stands at one x. */
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .line {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: start;
      column-gap: var(--space-8);
      min-block-size: calc(var(--control-md) + var(--space-2));
      padding: 0 var(--space-6) 0 var(--space-4);
      border-radius: var(--radius-md);
      transition: var(--transition-colors);
    }
    .line:not(.fixed):hover {
      background: var(--hover);
    }
    /* The row's controls stay on its first line when a long name takes two: each sits in a box of the row's height at its top. */
    .end {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      justify-self: end;
      min-block-size: var(--columns-line);
    }
    .fixed > .room,
    .fixed > .kind {
      align-self: center;
    }
    .room {
      inline-size: var(--space-14);
    }
    .fixed {
      color: var(--text3);
    }
    .fixed .kind {
      justify-self: end;
    }
    .named {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
      /* The name's first line in the middle of the row's first line. */
      padding-block: calc((var(--columns-line) - var(--space-24)) / 2);
    }
    .fixed label {
      align-self: center;
      align-items: center;
    }
    .fixed label > input {
      margin-block-start: 0;
    }
    label {
      display: flex;
      align-items: flex-start;
      gap: var(--space-10);
      min-block-size: var(--space-24);
      cursor: pointer;
    }
    .fixed label {
      cursor: default;
    }
    /* Centred on the name's first line. */
    label > input {
      flex: none;
      margin-block-start: calc((var(--space-24) - var(--checkbox-size)) / 2);
    }
    /* A long name takes two lines at most, then an ellipsis; the whole name is its title. */
    .name {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      flex: 1 1 0;
      overflow-wrap: break-word;
      overflow: hidden;
      line-height: var(--space-24);
    }
    .kind {
      white-space: nowrap;
    }
    /* Under the row's first line, the row's full width (the reorder list's below, or the hidden row's columns after the grip's room). */
    .shared {
      display: block;
      padding-block-end: var(--space-6);
    }
    .line > .shared {
      grid-column: 2 / -1;
    }
    /* Beside a list field's Options and the transparent Move buttons, a 340 px panel leaves the name no room for "Shown as the groups" on one line (the prototype's "the group" had no Move buttons): two caption lines (32 px) inside the row's 34. */
    .grouped.beside {
      max-inline-size: calc(var(--space-20) * 3);
      white-space: normal;
      text-wrap: balance;
      text-align: end;
    }
    /* The grouping is said beside its column, and under its name at 390, where the touch Move buttons take the row's end. */
    .grouped.under {
      display: none;
    }
    @media (width < 640px) {
      .grouped.under {
        display: block;
      }
      .grouped.beside {
        display: none;
      }
    }
    /* The prototype's 8 px sides (.optsbtn). */
    .options {
      --button-height: var(--control-sm);
      --button-pad: var(--space-8);
      color: var(--text3);
      font-size: var(--fs-caption);
    }
    .options:hover {
      color: var(--text);
    }
    .foot {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-8);
      padding: var(--space-10) var(--space-8) var(--space-4);
      box-shadow: var(--divider);
    }
    .help,
    .note,
    .say {
      margin: 0;
    }
    .options-note {
      padding: 0 var(--space-8) var(--space-4);
    }
    .add-field {
      gap: var(--space-6);
    }
    .add {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding: var(--space-4) var(--space-8);
    }
    textarea {
      resize: vertical;
    }
    .say {
      padding: 0 var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--danger-text);
    }
    .add .say {
      padding: 0;
    }
    .acts {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-6);
    }
    app-field-form {
      --field-form-type: 120px;
    }
  `,
})
export class ColumnsPanel {
  readonly board = input.required<IdeasBoard>();
  /** Adds a field from the board. */
  readonly add = input.required<(body: CreateBoardField) => Promise<FieldResult>>();
  /** Saves a board field's name and options. */
  readonly saveOptions =
    input.required<(field: BoardField, body: OptionsBody) => Promise<FieldResult>>();
  /** The view's columns after a tick or a move. */
  readonly columns = output<ColumnId[]>();
  /** A field added from here: the page shows it where it lives. */
  readonly added = output<BoardField>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly projects = new Intl.ListFormat(inject(LOCALE_ID), { type: 'conjunction' });
  /** Where a shared field's options are changed: the projects it is set up in, named when the answer names them (only to a reader who reads every one), else "another project". */
  protected sharedSentence(field: BoardField): string {
    if (field.sharedWith.length === 0)
      return $localize`Shared with another project: an Admin changes its options.`;
    const names = this.projects.format(field.sharedWith);
    return $localize`Shared with ${names}:projects:: an Admin changes its options.`;
  }
  protected readonly helpId = `wl-columns-help-${Math.random().toString(36).slice(2, 8)}`;
  protected readonly kinds = KINDS;
  protected readonly isList = isList;
  protected readonly nameOf = (column: Column) => column.name;
  protected readonly idOf = (column: Column) => column.id;
  /** On while a move of the reorder list settles (its busy handshake). */
  protected readonly settling = signal(false);
  protected readonly busy = signal(false);

  protected readonly whose = computed(() =>
    this.board().view.mine ? $localize`your view` : $localize`the board’s view`,
  );
  private readonly fieldOf = (id: string) =>
    this.board().fields.find((field) => `field:${field.id}` === id);
  private column(id: ColumnId): Column {
    const field = this.fieldOf(id);
    const built = BUILT_IN_NAMES[id as keyof typeof BUILT_IN_NAMES];
    return { id, name: field?.name ?? built ?? id, field };
  }
  /** The view's columns as this panel last sent them, so a second key press before the page draws again builds on the first. */
  private readonly columnsNow = linkedSignal(() => this.board().view.columns);
  /** Every column the board has: the built-ins, then its fields. */
  private readonly all = computed<ColumnId[]>(() => [
    ...BUILT_IN_COLUMNS,
    ...this.board().fields.map((field): ColumnId => `field:${field.id}`),
  ]);
  /** The view's columns, in its order, of those the board has. */
  protected readonly shown = computed(() => {
    const all = new Set(this.all());
    return this.columnsNow()
      .filter((id) => all.has(id))
      .map((id) => this.column(id));
  });
  protected readonly hidden = computed(() => {
    const shown = new Set(this.columnsNow());
    return this.all()
      .filter((id) => !shown.has(id))
      .map((id) => this.column(id));
  });

  protected optionsLabel(name: string): string {
    return $localize`Options of ${name}:name:`;
  }

  /** The first checkbox, when the panel opens. */
  focus(): void {
    this.host.querySelector<HTMLElement>('input:not([disabled])')?.focus();
  }

  protected toggle(id: ColumnId, on: boolean): void {
    const columns = this.columnsNow();
    this.send(on ? columns.filter((each) => each !== id) : [...columns, id]);
    this.refocus(`input[type="checkbox"]`, id);
  }

  /** The reorder list's Move buttons and grip: the order at once, its busy handshake run so it settles and says where the column went. */
  protected moved({ from, to }: { from: number; to: number }): void {
    const order = this.shown().map((column) => column.id);
    const [id] = order.splice(from, 1);
    if (id === undefined) return;
    order.splice(to, 0, id);
    this.settling.set(true);
    this.emitOrder(order);
    afterNextRender(() => this.settling.set(false), { injector: this.injector });
  }

  /** Alt+↑ and Alt+↓ on a shown column's checkbox move it, focus kept on it. */
  protected key(event: KeyboardEvent, column: Column): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    const order = this.shown().map((each) => each.id);
    const from = order.indexOf(column.id);
    if (from < 0) return;
    event.preventDefault();
    const to = from + (event.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= order.length) {
      announcePolitely(
        this.injector,
        to < 0
          ? $localize`${column.name}:name: is first already.`
          : $localize`${column.name}:name: is last already.`,
      );
      return;
    }
    order.splice(from, 1);
    order.splice(to, 0, column.id);
    this.emitOrder(order);
    announcePolitely(
      this.injector,
      $localize`${column.name}:name: moved to position ${to + 1}:position:.`,
    );
    this.refocus('input[type="checkbox"]', column.id);
  }

  /** The shown columns in a new order; columns of fields the board no longer has stay where they were, at the end. */
  private emitOrder(order: ColumnId[]): void {
    const kept = new Set(order);
    this.send([...order, ...this.columnsNow().filter((id) => !kept.has(id))]);
  }

  private send(columns: ColumnId[]): void {
    this.columnsNow.set(columns);
    this.columns.emit(columns);
  }

  /** Focus back on a column's control once it is drawn where it went, never in the row the reorder list is still fading out (`wl-fade-out`) after an untick. */
  private refocus(selector: string, id: string): void {
    afterNextRender(
      () =>
        [...this.host.querySelectorAll<HTMLElement>(`[data-col="${CSS.escape(id)}"] ${selector}`)]
          .find((each) => !each.closest('.wl-fade-out'))
          ?.focus(),
      { injector: this.injector },
    );
  }

  // Options: the settings' field form for one board field.
  protected readonly optionsOf = signal<BoardField | null>(null);
  protected readonly optionsSay = signal<string | null>(null);
  protected readonly optionErrors = signal<Readonly<Record<string, string>>>({});

  protected openOptions(field: BoardField | undefined): void {
    if (!field) return;
    this.optionsSay.set(null);
    this.optionErrors.set({});
    this.optionsOf.set(field);
  }

  /** Back to the columns, focus on the field's Options. */
  protected back(id: string): void {
    this.optionsOf.set(null);
    afterNextRender(
      () =>
        this.host.querySelector<HTMLElement>(`button[data-options="${CSS.escape(id)}"]`)?.focus(),
      { injector: this.injector },
    );
  }

  /** The field form's Save: in edit mode it emits the name and the options. */
  protected async saveOptionsOf(field: BoardField, submitted: object): Promise<void> {
    const body = submitted as Omit<ChangeField, 'version'>;
    if (this.busy()) return;
    this.busy.set(true);
    const result = await this.saveOptions()(field, { ...body, version: field.version });
    this.busy.set(false);
    if (result.ok) {
      this.back(field.id);
      return;
    }
    this.optionsSay.set(result.say);
    this.optionErrors.set(result.errors);
    // A conflict read the board again: the form opens on the field as it is now.
    const now = this.board().fields.find((each) => each.id === field.id);
    if (now && now.version !== field.version) this.optionsOf.set(now);
  }

  // Add a field.
  protected readonly adding = signal(false);
  protected readonly name = signal('');
  protected readonly kind = signal<Kind>('select');
  protected readonly lines = signal('');
  private readonly nameProblem = signal<'empty' | 'taken' | 'invalid' | null>(null);
  protected readonly addSay = signal<string | null>(null);
  protected readonly nameError = computed(() => {
    const problem = this.nameProblem();
    if (problem === 'empty') return $localize`Enter a name.`;
    if (problem === 'taken') {
      const name = this.name().trim();
      return $localize`Another field is called ${name}:name:. Pick another name, or ask an Admin to show that one here.`;
    }
    return problem ? $localize`Enter a name of at most 60 characters.` : null;
  });

  protected startAdd(): void {
    this.name.set('');
    this.kind.set('select');
    this.lines.set('');
    this.nameProblem.set(null);
    this.addSay.set(null);
    this.adding.set(true);
    this.focusName();
  }

  protected typed(value: string): void {
    this.name.set(value);
    this.nameProblem.set(null);
  }

  protected cancelAdd(event?: Event): void {
    event?.stopPropagation();
    this.adding.set(false);
    afterNextRender(() => this.host.querySelector<HTMLElement>('button.add-field')?.focus(), {
      injector: this.injector,
    });
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    const name = this.name().trim();
    if (!name) {
      this.nameProblem.set('empty');
      this.focusName();
      return;
    }
    const type = this.kind();
    const labels = [
      ...new Set(
        this.lines()
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean),
      ),
    ];
    const body: CreateBoardField =
      type === 'select' || type === 'multi_select'
        ? {
            name,
            type,
            options: labels.map((label, at) => ({
              label,
              color: STATUS_COLOURS[at % STATUS_COLOURS.length]!,
            })),
          }
        : { name, type };
    this.busy.set(true);
    this.addSay.set(null);
    const result = await this.add()(body);
    this.busy.set(false);
    if (result.ok) {
      this.adding.set(false);
      this.added.emit(result.field);
      this.refocus('input[type="checkbox"]', `field:${result.field.id}`);
      return;
    }
    const problem = result.errors['name'];
    if (problem) {
      this.nameProblem.set(problem === 'taken' ? 'taken' : 'invalid');
      this.focusName();
    }
    this.addSay.set(
      result.say ??
        (problem ? null : $localize`The field was not added. Check its options and try again.`),
    );
  }

  private focusName(): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>('input[name="name"]')?.focus(), {
      injector: this.injector,
    });
  }
}
