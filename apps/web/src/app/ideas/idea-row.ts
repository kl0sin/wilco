import { formatDate } from '@angular/common';
import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import type { BoardField, ColumnId, CustomValue, IdeaRow as Row, Status } from '@wilco/contracts';
import { PersonLabel } from '../ui/atoms/person-label';
import { ScaleTicks } from '../ui/atoms/scale-ticks';
import { IdeaState } from './idea-state';
import { stateView, titleName } from './idea-words';

/** One fact of the facts line: a scale in its slot, or a value with its label (Horizon names itself). */
type Fact =
  | { kind: 'scale'; id: string; label: string; levels: string[]; level: string | null }
  | { kind: 'value'; id: string; label: string | null; value: string };

/** The words of a field's value on the row; null when it says nothing. A person field's value is an id the board does not name: drawn from delivery 5, with the views. */
function valueWords(
  field: BoardField,
  value: CustomValue | undefined,
  locale: string,
): string | null {
  if (value === undefined || value === null || value === '') return null;
  const option = (id: string) => field.options.find((each) => each.id === id)?.label ?? null;
  switch (field.type) {
    case 'select':
      return typeof value === 'string' ? option(value) : null;
    case 'multi_select':
      return Array.isArray(value) && value.length > 0
        ? value.map(option).filter(Boolean).join(', ')
        : null;
    case 'date':
      try {
        return formatDate(`${String(value)}T00:00:00Z`, 'd MMM', locale, 'UTC');
      } catch {
        return String(value);
      }
    case 'user':
    case 'checkbox':
      return null;
    default:
      return String(value);
  }
}

/**
 * A row of the Ideas list, "Two zones" (ideas design, "The web: the list", the prototype's take 1): the idea on the left (the title, the row's one tab stop and a link to the idea; the pitch; the facts line with the owner and the scales in fixed slots, then the other shown fields, then the empty ones named on hover for people on the board; the stage as a quiet fourth line while there is no update), 64 px of empty gutter, and the state as a 420 px zone of its own (`app-idea-state`). Presentational: a plain click on the title emits `opened` for the page's `openIdea`; a middle click or one with a modifier is the browser's. Never coloured, edged or filled; hover is the list's row hover. Below 900 px the gutter is 32 and the zone 340; below 640 the zone drops under the idea.
 */
@Component({
  selector: 'app-idea-row',
  host: { '[class.no-state]': '!hasState()' },
  imports: [PersonLabel, ScaleTicks, IdeaState],
  template: `
    @let row = idea();
    <div class="idea">
      <a
        class="title"
        [href]="'/issues/' + row.key"
        [attr.aria-label]="name()"
        (click)="open($event)"
        >{{ row.title }}</a
      >
      @if (row.pitch) {
        <p class="pitch">{{ row.pitch }}</p>
      }
      @if (showsOwner() || facts().length || empty().length) {
        <div class="facts">
          @if (showsOwner() && row.owner) {
            <span class="slot owner"><app-person-label [person]="row.owner" [size]="22" /></span>
          }
          @for (fact of facts(); track fact.id) {
            @if (fact.kind === 'scale') {
              <span class="slot scale"
                ><app-scale-ticks [label]="fact.label" [levels]="fact.levels" [level]="fact.level"
              /></span>
            } @else {
              <span class="fact">
                @if (fact.label) {
                  <small>{{ fact.label }}</small>
                }
                <span class="value">{{ fact.value }}</span>
              </span>
            }
          }
          @for (name of empty(); track name) {
            <small class="empty">{{ name }}</small>
          }
        </div>
      }
      @if (stage(); as stage) {
        <p class="stage">{{ stage }}</p>
      }
    </div>
    @if (hasState()) {
      <app-idea-state
        [state]="state()"
        [health]="has('health')"
        [delivery]="has('delivery')"
        [update]="has('update')"
      />
    }
  `,
  styles: `
    /* The prototype's take 1 (.r1), its numbers as component tokens. */
    :host {
      --owner-slot: calc(var(--space-20) * 7);
      --scale-slot: calc(var(--space-10) * 15);
      --state-zone: calc(var(--space-20) * 21);
      --zone-gap: calc(var(--space-32) * 2);
      --row-pad: var(--space-14) var(--space-20) 15px;
      --idea-gap: 3px;
      --underline-offset: 3px;
      --quiet-size: calc((var(--fs-caption) + var(--fs-small)) / 2);
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--state-zone);
      column-gap: var(--zone-gap);
      align-items: start;
      padding: var(--row-pad);
      transition: background-color var(--dur-fast) var(--curve-out);
    }
    :host(.no-state) {
      grid-template-columns: minmax(0, 1fr);
    }
    :host(:hover) {
      background-color: var(--hover);
    }
    .idea {
      display: flex;
      flex-direction: column;
      gap: var(--idea-gap);
      min-inline-size: 0;
    }
    .title,
    .pitch {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow-wrap: anywhere;
      text-wrap: pretty;
    }
    .title {
      justify-self: start;
      /* A 24 px target on a 22 px line: the pixel above and below is the link's, and the margin gives it back, so the row keeps the prototype's rhythm. */
      padding-block: calc(var(--space-2) / 2);
      margin-block: calc(var(--space-2) / -2);
      border-radius: var(--radius-xs);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-long);
      font-weight: var(--fw-semibold);
      color: var(--text);
      text-decoration: none;
    }
    .title:hover {
      text-decoration: underline;
      text-decoration-color: var(--control-ring);
      text-underline-offset: var(--underline-offset);
    }
    .pitch {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text2);
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-18);
      min-inline-size: 0;
      margin-block-start: var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      color: var(--text2);
    }
    .slot {
      display: flex;
      flex: none;
      align-items: center;
      min-inline-size: 0;
    }
    .owner {
      inline-size: var(--owner-slot);
    }
    .scale {
      min-inline-size: var(--scale-slot);
    }
    .fact {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--space-14) / 2);
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
    }
    .value {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    small {
      font-size: var(--fs-caption);
      color: var(--text3);
    }
    /* The shown fields one may fill, named at the end of the line on hover and focus, after everything drawn, so nothing moves. */
    .empty {
      display: none;
      white-space: nowrap;
    }
    :host(:hover) .empty,
    :host(:focus-within) .empty {
      display: inline;
    }
    .stage {
      margin: 0;
      font-size: var(--quiet-size);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    @media (width < 900px) {
      :host {
        --state-zone: calc(var(--space-20) * 17);
        --zone-gap: var(--space-32);
      }
    }
    @media (width < 640px) {
      :host {
        --row-pad: 13px var(--space-16) var(--space-14);
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-8);
      }
      app-idea-state {
        padding-block-start: var(--space-2);
      }
      .owner {
        flex-basis: 100%;
        inline-size: auto;
      }
    }
  `,
})
export class IdeaRow {
  readonly idea = input.required<Row>();
  /** The view's columns the row draws: the board's view less its grouping. */
  readonly columns = input.required<readonly ColumnId[]>();
  readonly fields = input.required<readonly BoardField[]>();
  /** The board's stages: a done idea in the first done one is Shipped, in any other Not doing. */
  readonly statuses = input<readonly Status[]>([]);
  /** People on the board see the empty fields they may fill named on hover. */
  readonly onBoard = input(false);
  readonly now = input.required<Date>();
  /** A plain click or Enter on the title: the page opens the idea through `openIdea`. */
  readonly opened = output<string>();

  private readonly locale = inject(LOCALE_ID);

  protected has(column: ColumnId): boolean {
    return this.columns().includes(column);
  }
  protected readonly hasState = computed(
    () => this.has('health') || this.has('delivery') || this.has('update'),
  );
  protected readonly showsOwner = computed(() => this.has('owner'));

  protected readonly state = computed(() => {
    const idea = this.idea();
    const shipped =
      idea.status.category === 'done' &&
      (this.statuses().find((each) => each.category === 'done') ?? idea.status).id ===
        idea.status.id;
    return stateView(idea, shipped, this.now(), this.locale);
  });
  protected readonly name = computed(() => titleName(this.idea().title, this.state()));

  private readonly shownFields = computed(() =>
    this.columns().flatMap((column) => {
      if (!column.startsWith('field:')) return [];
      const field = this.fields().find((each) => `field:${each.id}` === column);
      return field && field.retiredAt === null ? [field] : [];
    }),
  );
  protected readonly facts = computed<Fact[]>(() => {
    const values = this.idea().customValues;
    return this.shownFields().flatMap((field): Fact[] => {
      if (field.look === 'scale' && field.type === 'select') {
        const value = values[field.id];
        const level = field.options.find((option) => option.id === value)?.label ?? null;
        if (level === null) return [];
        const levels = field.options.filter((option) => !option.retired).map((o) => o.label);
        return [{ kind: 'scale', id: field.id, label: field.name, levels, level }];
      }
      const value = valueWords(field, values[field.id], this.locale);
      if (value === null) return [];
      return [
        { kind: 'value', id: field.id, label: field.role === 'horizon' ? null : field.name, value },
      ];
    });
  });
  protected readonly empty = computed(() => {
    if (!this.onBoard()) return [];
    const drawn = new Set(this.facts().map((fact) => fact.id));
    return this.shownFields()
      .filter((field) => !drawn.has(field.id) && field.type !== 'user' && field.type !== 'checkbox')
      .map((field) => field.name);
  });
  /** The stage as a quiet word while nobody has posted an update and the stage is not a shown column. */
  protected readonly stage = computed(() => {
    const idea = this.idea();
    if (idea.latestUpdate !== null || idea.status.category === 'done' || this.has('stage'))
      return null;
    return idea.status.name;
  });

  protected open(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.opened.emit(this.idea().key);
  }
}
