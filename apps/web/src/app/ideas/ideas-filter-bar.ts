import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { BoardField, IdeaFilters, IdeaHealth, IdeasBoard, PersonRef } from '@wilco/contracts';
import { SearchField } from '../ui/atoms/search-field';
import { FilterMenu, type FilterOption } from '../ui/molecules/filter-menu';
import { FilterPill } from '../ui/molecules/filter-pill';
import { barFields, moreFilters } from './idea-filters';
import { HEALTH_WORDS } from './idea-words';

/** The next filters, and whether the change starts a history entry (one per gesture, as the issue list's bar). */
export interface IdeaFilterChange {
  filters: IdeaFilters;
  push: boolean;
}

/** How long typing rests before the text filter is sent (the issue list's bar's 250 ms, `issues/filter-bar.ts`: a feature never imports another). */
const TEXT_DEBOUNCE_MS = 250;
const HEALTHS: readonly IdeaHealth[] = ['on_track', 'at_risk', 'off_track'];
const UNASSIGNED = $localize`Unassigned`;
const notFound = (value: string) => $localize`${value}:value: (not found)`;

/** One pill and its menu. `key`: `health`, `owner`, `stage` or `f-<field id>`. */
interface Pill {
  key: string;
  label: string;
  clearLabel: string | undefined;
  options: FilterOption[];
  /** The chosen values, in the address's spelling. */
  chosen: readonly string[];
  /** The chosen values as the pill words them. */
  shown: string[];
  searchable: boolean;
}

/** The values of one key of the filters. */
function valuesOf(filters: IdeaFilters, key: string): readonly string[] {
  if (key === 'health') return filters.health ?? [];
  if (key === 'owner') return filters.owner ?? [];
  if (key === 'stage') return filters.stage ?? [];
  return filters.fields?.[key.slice(2)] ?? [];
}

/** The filters with one key's values replaced; an emptied key leaves the filters. */
function withValues(filters: IdeaFilters, key: string, values: readonly string[]): IdeaFilters {
  const next: Record<string, unknown> = { ...filters };
  if (key === 'health' || key === 'owner' || key === 'stage') {
    if (values.length) next[key] = [...values];
    else delete next[key];
    return next as IdeaFilters;
  }
  const fields: Record<string, readonly string[]> = { ...filters.fields };
  if (values.length) fields[key.slice(2)] = [...values];
  else delete fields[key.slice(2)];
  if (Object.keys(fields).length) next['fields'] = fields;
  else delete next['fields'];
  return next as IdeaFilters;
}

/**
 * The Ideas list's filter bar (ideas design, "Filters"), built from the issue list's parts because `app-filter-bar`'s keys are fixed and it takes a project: the text field ("Find an idea", the title or the pitch), then `app-filter-pill` with `app-filter-menu` for Health, Owner and the bar's list fields (`barFields`), then any filter of More in use or picked, then "More", a pill with no value whose menu lists the filters the bar does not hold (Stage and the board's other list and person fields); a pick there becomes a pill with its menu open. Values are OR within a pill, AND across. The bar's history rule is the issue list's: the first change after a menu opens pushes and the next replace; the text pushes on its first change after focus and replaces after, each sent once typing has rested for 250 ms; a pill's clear button pushes. A retired option stays in its menu, after the active ones, while the filters hold it. Presentational: it emits the next filters and asks for the people through `wanted`; the page keeps the filters in the address.
 */
@Component({
  selector: 'app-ideas-filter-bar',
  imports: [FilterMenu, FilterPill, SearchField],
  template: `
    <app-search-field
      class="text"
      label="Find an idea"
      i18n-label
      [value]="draft()"
      (valueChange)="typed($event)"
      (focusin)="fresh.text = true"
    />
    @for (pill of pills(); track pill.key) {
      <app-filter-pill
        [attr.data-filter]="pill.key"
        [label]="pill.label"
        [clearLabel]="pill.clearLabel"
        [values]="pill.shown"
        [menu]="menu.menu()"
        (opened)="opened(pill.key)"
        (cleared)="set(pill.key, [], true)"
      />
      <app-filter-menu
        #menu
        [label]="pill.label"
        [options]="pill.options"
        [values]="pill.chosen"
        [searchable]="pill.searchable"
        [searchLabel]="findPerson"
        (valuesChange)="set(pill.key, $event)"
      />
    }
    @if (!board()) {
      <!-- While the board is on its way, the room of the template's field pills and More (Horizon, Area, Customer segments, More), so the line under the bar does not move when they come. -->
      @for (room of rooms; track $index) {
        <span class="wl-skeleton room" aria-hidden="true" [style.--room]="room"></span>
      }
    }
    @if (hidden().length) {
      <app-filter-pill
        class="more"
        label="More"
        i18n-label
        [menu]="moreMenu.menu()"
        (opened)="fresh.menu = true"
      />
      <app-filter-menu
        #moreMenu
        label="More filters"
        i18n-label
        single
        [options]="hidden()"
        [values]="[]"
        (valuesChange)="pick($event[0])"
      />
    }
  `,
  styles: `
    /* The issue list's bar (issues/filter-bar.ts): the field first, then the pills, wrapping; under 640 the field takes its own line. */
    :host {
      --filter-text-width: 240px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    .room {
      inline-size: calc(var(--space-4) * var(--room));
      block-size: var(--control-md);
      border-radius: var(--radius-pill);
    }
    .text {
      inline-size: var(--filter-text-width);
      max-inline-size: 100%;
    }
    @media (width < 640px) {
      .text {
        inline-size: 100%;
      }
    }
  `,
})
export class IdeasFilterBar {
  readonly filters = input.required<IdeaFilters>();
  /** The board, null while it is on its way: Health, Owner and the field are drawn at once, the board's fields once it arrives. */
  readonly board = input.required<IdeasBoard | null>();
  /** The board's people, null until read: the Owner menu's and the person fields' choices. */
  readonly people = input<readonly PersonRef[] | null>(null);
  /** A saved view is open: a retired or unknown option it keeps reads "(not found)" (views design, "The saved query"); otherwise a retired option reads as it is written. */
  readonly keep = input(false);
  readonly changed = output<IdeaFilterChange>();
  readonly wanted = output<'people'>();
  protected readonly findPerson = $localize`Find a person`;
  /** The template's field pills and More at their drawn widths (Horizon 87, Area 69, Customer segments 164, More 72 px), in fours of pixels. */
  protected readonly rooms = [22, 17, 41, 18];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** A menu opened, or the text field took focus, since the last change: the next change pushes. */
  protected readonly fresh = { menu: false, text: false };
  /** What the text field shows: the address's text, kept as typed while it asks for the same. */
  /** The filters' text alone: filters that come again with the same text (the board read again, another pill) leave the field as it is. */
  private readonly text = computed(() => this.filters().text);
  protected readonly draft = linkedSignal<string | undefined, string>({
    source: this.text,
    computation: (text, previous) =>
      previous !== undefined && (previous.value.trim() || undefined) === text
        ? previous.value
        : (text ?? ''),
  });
  /** The filters of More picked in this visit: pills from then on. */
  private readonly picked = signal<ReadonlySet<string>>(new Set());
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly search = viewChild.required(SearchField);

  private readonly more = computed(() => {
    const board = this.board();
    return board ? moreFilters(board) : [];
  });
  /** The filters of More not drawn as pills: More's menu. */
  protected readonly hidden = computed(() =>
    this.more()
      .filter((each) => !this.drawn(each.key))
      .map((each): FilterOption => ({ value: each.key, label: each.label })),
  );

  protected readonly pills = computed<Pill[]>(() => {
    const board = this.board();
    const filters = this.filters();
    const healths: FilterOption[] = [
      ...HEALTHS.map((value) => ({ value, label: HEALTH_WORDS[value]() })),
      { value: 'none', label: $localize`No update yet` },
    ];
    const pills: Pill[] = [
      this.pill('health', $localize`Health`, healths, $localize`Clear the health filter`),
      this.pill(
        'owner',
        $localize`Owner`,
        this.personOptions(UNASSIGNED, filters.owner ?? []),
        $localize`Clear the owner filter`,
        true,
      ),
      ...(board ? barFields(board) : []).map((field) => this.fieldPill(field)),
    ];
    for (const each of this.more()) {
      if (!this.drawn(each.key)) continue;
      if (each.field) pills.push(this.fieldPill(each.field));
      else
        pills.push(
          this.pill(
            'stage',
            each.label,
            (board?.statuses ?? []).map((status) => ({ value: status.name, label: status.name })),
            $localize`Clear the stage filter`,
          ),
        );
    }
    return pills;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // A text from outside the bar (Clear filters, Back) wins over one still waiting, and the field shows it; only the text is watched, so new filters of another key, or the board read again, never touch what is being typed.
    effect(() => {
      const outside = this.text();
      untracked(() => {
        if ((this.draft().trim() || undefined) === outside) return;
        clearTimeout(this.timer);
        this.timer = undefined;
        this.draft.set(outside ?? '');
      });
    });
    // An address that names someone: the people are read at once, for the pill.
    effect(() => {
      const filters = this.filters();
      const people = [
        ...(filters.owner ?? []),
        ...Object.entries(filters.fields ?? {})
          .filter(([id]) => this.board()?.fields.find((field) => field.id === id)?.type === 'user')
          .flatMap(([, values]) => values),
      ].some((value) => value !== 'none');
      if (people) untracked(() => this.wanted.emit('people'));
    });
  }

  /** Puts focus in the text field (after Clear filters took away the control that had it). */
  focusText(): void {
    this.search().focus();
  }

  protected opened(key: string): void {
    this.fresh.menu = true;
    const field = this.board()?.fields.find((each) => `f-${each.id}` === key);
    if (key === 'owner' || field?.type === 'user') this.wanted.emit('people');
  }

  protected set(key: string, values: readonly string[], push?: boolean): void {
    const first = this.fresh.menu;
    this.fresh.menu = false;
    this.changed.emit({ filters: withValues(this.filters(), key, values), push: push ?? first });
  }

  /** A filter picked from More: a pill from now on, its menu opened at once. */
  protected pick(key: string | undefined): void {
    if (!key) return;
    this.picked.update((keys) => new Set(keys).add(key));
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLButtonElement>(`app-filter-pill[data-filter="${key}"] button`)
          ?.click(),
      { injector: this.injector },
    );
  }

  protected typed(value: string): void {
    this.draft.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const push = this.fresh.text;
      this.fresh.text = false;
      this.timer = undefined;
      const text = value.trim();
      const next: Record<string, unknown> = { ...this.filters(), text };
      if (!text) delete next['text'];
      this.changed.emit({ filters: next as IdeaFilters, push });
    }, TEXT_DEBOUNCE_MS);
  }

  /** A filter of More is a pill while picked in this visit or in use. */
  private drawn(key: string): boolean {
    return this.picked().has(key) || valuesOf(this.filters(), key).length > 0;
  }

  private pill(
    key: string,
    label: string,
    options: FilterOption[],
    clearLabel?: string,
    searchable = false,
  ): Pill {
    const chosen = valuesOf(this.filters(), key);
    const named = (value: string) => options.find((each) => each.value === value)?.label;
    // Until the people are read, a person filter's pill waits for their names.
    const waiting = searchable && this.people() === null;
    const shown = chosen.flatMap((value) => {
      const name = named(value);
      if (name) return [name];
      return waiting ? [] : [notFound(value)];
    });
    return { key, label, clearLabel, options, chosen, shown, searchable };
  }

  private fieldPill(field: BoardField): Pill {
    const key = `f-${field.id}`;
    const none =
      field.role === 'horizon'
        ? $localize`Not placed`
        : $localize`No ${field.name.toLocaleLowerCase()}:field:`;
    if (field.type === 'user')
      return this.pill(
        key,
        field.name,
        this.personOptions(none, valuesOf(this.filters(), key)),
        undefined,
        true,
      );
    const chosen = new Set(valuesOf(this.filters(), key));
    const keep = this.keep();
    const options = [
      ...field.options
        .filter((option) => !option.retired)
        .map((option): FilterOption => ({ value: option.id, label: option.label })),
      ...field.options
        .filter((option) => option.retired && chosen.has(option.id))
        .map((option): FilterOption => ({
          value: option.id,
          label: keep ? notFound(option.label) : option.label,
        })),
      ...[...chosen]
        .filter(
          (value) => keep && value !== 'none' && !field.options.some((each) => each.id === value),
        )
        .map((value): FilterOption => ({ value, label: notFound($localize`Unknown option`) })),
    ];
    return this.pill(key, field.name, [...options, { value: 'none', label: none }]);
  }

  /** Nobody first, then the board's people; a chosen id nobody on the list has is named as not found. */
  private personOptions(none: string, chosen: readonly string[]): FilterOption[] {
    const people = this.people() ?? [];
    return [
      { value: 'none', label: none },
      ...people.map((person) => ({ value: person.id, label: person.name })),
      ...(this.people() === null
        ? []
        : chosen
            .filter((value) => value !== 'none' && !people.some((person) => person.id === value))
            .map((value) => ({ value, label: notFound($localize`Unknown person`) }))),
    ];
  }
}
