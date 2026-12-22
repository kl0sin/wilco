import { NgTemplateOutlet } from '@angular/common';
import { formatDate } from '../ui/format/date';
import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import type {
  BoardField,
  ColumnId,
  CustomValue,
  IdeaRow as Row,
  PersonRef,
  Status,
} from '@wilco/contracts';
import { FOOT_LINES } from '../session/for-you.client';
import { footFaceOf, footOf, footsIt } from '../session/for-you-words';
import { SessionStore } from '../session/session.store';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { PersonLabel } from '../ui/atoms/person-label';
import { ScaleTicks } from '../ui/atoms/scale-ticks';
import { relativeTime } from '../ui/format/relative-time';
import { Select, SelectOptionTemplate, type SelectOption } from '../ui/molecules/select';
import { boardOptionsLine } from '../issues/add-options';
import { IdeaActs } from './idea-acts';
import { IdeaState } from './idea-state';
import { stateView, titleName } from './idea-words';
import type { UpdateDraft } from './update-composer';

/** One fact of the facts line: a scale in its slot (empty while it has no level), or a value with its label (Horizon names itself); `edit` when the person changes it here. */
type Fact =
  | {
      kind: 'scale';
      id: string;
      field: BoardField;
      label: string;
      levels: string[];
      level: string | null;
      edit: boolean;
    }
  | {
      kind: 'value';
      id: string;
      field: BoardField;
      label: string | null;
      value: string;
      edit: boolean;
    }
  | {
      kind: 'person';
      id: string;
      field: BoardField;
      label: string;
      person: PersonRef;
      edit: boolean;
    };

/** A choice of a fact's property select: an option (drawn as ticks for a scale), Clear, or what the trigger shows for an empty field (its name) or a value the field no longer offers. */
interface FieldChoice extends SelectOption<string | null> {
  look: 'scale' | 'value' | 'clear' | 'empty';
  /** The field's name drawn before the value in the trigger; null when the value names itself. */
  name: string | null;
  levels: readonly string[];
}
const CLEAR = '';

/** A person to choose as the owner or a person field's value, drawn by its face (the rail's `PersonOption`, `issues/property-options.ts`: a feature never imports another); `clear` for a person field's Clear; `you` the reader, marked "(you)" in the owner's list. */
type PersonOption = SelectOption<string | null> & {
  face: PersonRef | null;
  clear?: boolean;
  you?: true;
};
const personOption = (person: PersonRef): PersonOption => ({
  value: person.id,
  label: person.name,
  face: person,
});

/** The words of a field's value on the row; null when it says nothing. A person field is drawn by its face and name, not in words. */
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
  host: {
    '[class.no-state]': '!hasState()',
    '[class.open]': 'current()',
    '(keydown)': 'key($event)',
  },
  imports: [
    NgTemplateOutlet,
    Face,
    Icon,
    PersonLabel,
    ScaleTicks,
    Select,
    SelectOptionTemplate,
    IdeaState,
  ],
  template: `
    @let row = idea();
    <div class="idea">
      <a
        class="title"
        [href]="'/issues/' + row.key"
        [attr.data-peek]="row.key"
        [attr.aria-current]="current() ? 'true' : null"
        [attr.aria-label]="name()"
        (click)="open($event)"
        >{{ row.title }}</a
      >
      @if (row.pitch) {
        <p class="pitch">{{ row.pitch }}</p>
      }
      @if ((showsOwner() && (row.owner || edits())) || facts().length || empty().length) {
        <div class="facts">
          @if (showsOwner() && (row.owner || edits())) {
            <span class="slot owner" [attr.data-slot]="'owner'">
              @if (edits()) {
                <app-select
                  look="property"
                  quiet
                  roving
                  [class.unset]="!row.owner"
                  [options]="owners()"
                  [value]="row.owner?.id ?? null"
                  controlled
                  [fallback]="ownerShown()"
                  [busy]="acts!.isSaving(row.key, 'owner')"
                  searchable
                  [searchLabel]="findLabel"
                  [noMatch]="nobody"
                  [label]="ownerWord"
                  [about]="about()"
                  (pointerdown)="acts!.wantPeople()"
                  (focusin)="acts!.wantPeople()"
                  (picked)="pickOwner($event)"
                  (opened)="pin('owner', null)"
                >
                  <ng-template
                    appSelectOption
                    [appSelectOptionOf]="owners()"
                    let-option
                    let-inTrigger="inTrigger"
                  >
                    @if (inTrigger && !option.face) {
                      <small>{{ ownerWord }}</small>
                    } @else {
                      <app-person-label
                        [person]="option.face"
                        [size]="22"
                        [you]="!inTrigger && !!option.you"
                      />
                    }
                  </ng-template>
                </app-select>
              } @else if (row.owner) {
                <app-person-label [person]="row.owner" [size]="22" />
              }
            </span>
          }
          @for (fact of facts(); track fact.id) {
            @if (fact.kind === 'person') {
              <span class="fact person" [attr.data-slot]="fact.id">
                @if (fact.edit) {
                  <ng-container
                    [ngTemplateOutlet]="personSelect"
                    [ngTemplateOutletContext]="{ $implicit: fact.field }"
                  />
                } @else {
                  <small>{{ fact.label }}</small>&ngsp;<app-person-label
                    [person]="fact.person"
                    [size]="22"
                  />
                }
              </span>
            } @else if (fact.edit) {
              <span
                [class]="fact.kind === 'scale' ? 'slot scale' : 'fact'"
                [attr.data-slot]="fact.id"
              >
                <app-select
                  look="property"
                  quiet
                  roving
                  [class.unset]="fact.kind === 'scale' && fact.level === null"
                  [options]="choices(fact.field)"
                  [value]="valueOf(fact.field)"
                  controlled
                  [fallback]="shownOf(fact.field)"
                  [busy]="acts!.isSaving(row.key, fact.id)"
                  [label]="fact.field.name"
                  [about]="about()"
                  [emptyLabel]="optionsLine(fact.field)"
                  (picked)="pickField(fact.field, $event)"
                  (opened)="pin(fact.field.id, fact.field)"
                >
                  <ng-template
                    appSelectOption
                    [appSelectOptionOf]="choices(fact.field)"
                    let-option
                    let-inTrigger="inTrigger"
                  >
                    <ng-container
                      [ngTemplateOutlet]="choice"
                      [ngTemplateOutletContext]="{ $implicit: option, inTrigger: inTrigger }"
                    />
                  </ng-template>
                </app-select>
              </span>
            } @else if (fact.kind === 'scale') {
              <span class="slot scale" [attr.data-slot]="fact.id">
                <app-scale-ticks [label]="fact.label" [levels]="fact.levels" [level]="fact.level" />
              </span>
            } @else {
              <span class="fact" [attr.data-slot]="fact.id">
                @if (fact.label) {
                  <small>{{ fact.label }}</small>
                }
                <span
                  class="value"
                  [class.several]="fact.field.type === 'multi_select'"
                  [attr.title]="fact.field.type === 'multi_select' ? fact.value : null"
                  >{{ fact.value }}</span
                >
              </span>
            }
          }
          @for (field of empty(); track field.id) {
            @if (edits() && editable(field)) {
              <span
                class="fact empty"
                [class.kept]="
                  acts!.lastSaved() === row.key + ' ' + field.id || acts!.fresh() === field.id
                "
                [attr.data-slot]="field.id"
              >
                @if (field.type === 'user') {
                  <ng-container
                    [ngTemplateOutlet]="personSelect"
                    [ngTemplateOutletContext]="{ $implicit: field }"
                  />
                } @else {
                  <app-select
                    look="property"
                    quiet
                    roving
                    [options]="choices(field)"
                    [value]="valueOf(field)"
                    controlled
                    [fallback]="shownOf(field)"
                    [busy]="acts!.isSaving(row.key, field.id)"
                    [label]="field.name"
                    [about]="about()"
                    [emptyLabel]="optionsLine(field)"
                    (picked)="pickField(field, $event)"
                    (opened)="pin(field.id, field)"
                  >
                    <ng-template
                      appSelectOption
                      [appSelectOptionOf]="choices(field)"
                      let-option
                      let-inTrigger="inTrigger"
                    >
                      <ng-container
                        [ngTemplateOutlet]="choice"
                        [ngTemplateOutletContext]="{ $implicit: option, inTrigger: inTrigger }"
                      />
                    </ng-template>
                  </app-select>
                }
              </span>
            } @else {
              <small class="empty" [class.kept]="acts?.fresh() === field.id">{{
                field.name
              }}</small>
            }
          }
        </div>
      }
      @if (foot(); as foot) {
        <!-- What needs the person on this idea, under the owner's line in the words of every view (For you design, "The foot line on the work"). -->
        <p class="foot">
          @if (foot.face; as face) {
            <app-face [person]="face" [size]="16" decorative />
          }
          <span>
            @for (part of foot.words; track $index) {
              @if (part.strong) {
                <b>{{ part.text }}</b>
              } @else {
                {{ part.text }}
              }
            }
          </span>
        </p>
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
        [mayPost]="mayPost()"
        [composing]="acts?.composing() === row.key"
        [subject]="row.title"
        [current]="row.latestUpdate?.health ?? null"
        [busy]="acts?.posting() === row.key"
        [refusal]="refusal()"
        (asked)="acts?.open(row.key)"
        (posted)="post($event)"
        (cancelled)="acts?.close(row.key)"
      />
    }
    <!-- A person field's select: the owner's (the board's people, found by typing), named by the field; the trigger draws the field's name and the face as the row draws them at rest, Clear last while it holds someone, as the rail's person field. -->
    <ng-template #personSelect let-field>
      <app-select
        look="property"
        quiet
        roving
        [class.unset]="valueOf(field) === null"
        [options]="personChoices(field)"
        [value]="valueOf(field)"
        controlled
        [fallback]="personShown(field)"
        [busy]="acts!.isSaving(idea().key, field.id)"
        searchable
        [searchLabel]="findLabel"
        [noMatch]="nobody"
        [label]="field.name"
        [about]="about()"
        (pointerdown)="acts!.wantPeople()"
        (focusin)="acts!.wantPeople()"
        (picked)="pickField(field, $event)"
        (opened)="pin(field.id, field)"
      >
        <ng-template
          appSelectOption
          [appSelectOptionOf]="personChoices(field)"
          let-option
          let-inTrigger="inTrigger"
        >
          @if (option.clear) {
            <span class="clear"><app-icon name="close" [size]="10" />{{ option.label }}</span>
          } @else if (!option.face) {
            <small>{{ field.name }}</small>
          } @else {
            @if (inTrigger) {
              <small>{{ field.name }}</small>&ngsp;
            }
            <app-person-label [person]="option.face" [size]="22" />
          }
        </ng-template>
      </app-select>
    </ng-template>
    <!-- A fact's value as its select draws it: in the trigger as the row draws it at rest, in the list the option alone. -->
    <ng-template #choice let-option let-inTrigger="inTrigger">
      @switch (option.look) {
        @case ('scale') {
          @if (inTrigger) {
            <app-scale-ticks
              [label]="option.name"
              [levels]="option.levels"
              [level]="option.label"
            />
          } @else {
            <span class="value">{{ option.label }}</span>
          }
        }
        @case ('clear') {
          <span class="clear"><app-icon name="close" [size]="10" />{{ option.label }}</span>
        }
        @case ('empty') {
          <small>{{ option.name }}</small>
        }
        @default {
          <!-- The space (no room in the flex row) keeps the name and the value two words for whoever reads the drawn text (label in name). -->
          @if (inTrigger && option.name) {
            <small>{{ option.name }}</small>&ngsp;
          }
          <span class="value">{{ option.label }}</span>
        }
      }
    </ng-template>
  `,
  styles: `
    /* The prototype's take 1 (.r1), its numbers as component tokens. */
    :host {
      --owner-slot: calc(var(--space-20) * 7);
      --scale-slot: calc(var(--space-10) * 15);
      /* 420 and 64 while the row is wide, as the prototype draws them; on a narrower row (about 1000 to 1200 with the sidebar open) the zone takes 42% down to 340 and the gutter 6% down to 32, so the idea keeps room for its title. Percentages of the row, so every row of the list takes the same and the health keeps one x. */
      --state-zone: clamp(calc(var(--space-20) * 17), 42%, calc(var(--space-20) * 21));
      --zone-gap: clamp(var(--space-32), 6%, calc(var(--space-32) * 2));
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
    /* While its composer fades out of the flow, the row clips it at its own edge: nothing of it shows under the row the rows below slide up to. */
    :host:has(app-update-composer.leaving) {
      overflow: clip;
    }
    :host(:hover) {
      background-color: var(--hover);
    }
    /* The idea the preview shows (issue preview design, "The pane"): the press fill while open, as on the issue list and the backlog, picked in both themes and apart from a hovered row's fill, also under the pointer; no ring, no colour. */
    :host(.open) {
      background-color: var(--press);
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
    /* Several of a list, read-only here: on one line, cut with an ellipsis at a filter value's length twice over; the whole of it is its title. */
    .several {
      max-inline-size: calc(var(--space-20) * 12);
    }
    /* A label and its value inside the property select's trigger, spaced as the read-only fact's gap spaces them. */
    app-select small + app-person-label,
    app-select small + .value {
      margin-inline-start: calc(var(--space-14) / 2);
    }
    /* The shown fields one may fill, named at the end of the line on hover and focus, after everything drawn, so nothing moves. */
    .empty {
      display: none;
      white-space: nowrap;
    }
    :host(:hover) .empty,
    :host(:focus-within) .empty,
    .empty.kept {
      display: inline-flex;
    }
    .foot {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .foot b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .stage {
      margin: 0;
      font-size: var(--quiet-size);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    /* A fact one may change: the app's property select without its chevron, pulled back by its padding so its value starts where the drawn one would, and no taller in the line. */
    .facts app-select {
      --fact-pull: calc((var(--control-sm) - var(--lh-body)) / -2);
      inline-size: auto;
      max-inline-size: calc(100% + 2 * var(--space-8));
      margin: var(--fact-pull) calc(-1 * var(--space-8));
      color: var(--text2);
    }
    /* The owner's face is 22 high, the line's text 20. */
    .owner app-select {
      --fact-pull: calc((var(--control-sm) - var(--lh-body) - var(--space-2)) / -2);
    }
    .unset {
      visibility: hidden;
    }
    :host(:hover) .unset,
    :host(:focus-within) .unset {
      visibility: visible;
    }
    .clear {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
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
  /** The people the board's answer names for its person fields (`IdeasBoard.people`). */
  readonly people = input<readonly PersonRef[]>([]);
  /** People on the board see the empty fields they may fill named on hover. */
  readonly onBoard = input(false);
  readonly now = input.required<Date>();
  /** The idea is the one the preview shows: said as the current one, in the press fill. */
  readonly current = input(false);
  /** A plain click or Enter on the title: the page opens the idea through `openIdea`. */
  readonly opened = output<string>();

  private readonly locale = inject(LOCALE_ID);
  private readonly lines = inject(FOOT_LINES, { optional: true });
  private readonly session = inject(SessionStore);
  /** What needs the person on this idea, as the Ideas page read it (`FOOT_LINES`), with its face, read after the idea's facts; null for what merely moved. */
  protected readonly foot = computed(() => {
    const item = this.lines?.().get(this.idea().key);
    if (!item || !footsIt(item)) return null;
    const now = this.now();
    return {
      face: footFaceOf(item),
      words: footOf(item, this.session.person()?.id ?? '', now, (at) =>
        relativeTime(at, now, this.locale),
      ),
    };
  });
  /** What people on the board do on the row; absent where the row is only drawn (the styleguide's samples of the list). */
  protected readonly acts = inject(IdeaActs, { optional: true });
  protected readonly ownerWord = $localize`Owner`;
  /** Said after a select's own words, so in a list each one names its idea ("Impact very high for …"). */
  protected readonly about = computed(() => $localize`for ${this.idea().title}:title:`);
  protected readonly findLabel = $localize`Find a person`;
  protected readonly nobody = (query: string) =>
    $localize`Nobody matches “${query}:query:”. Check the spelling.`;
  private readonly noneWord = $localize`None`;
  private readonly clearWord = $localize`Clear`;
  /** The person changes the row's facts here: on the board, with the page's acts. */
  protected readonly edits = computed(() => this.onBoard() && this.acts !== null);
  private readonly done = computed(() => this.idea().status.category === 'done');
  /** Update and the composer: on the board, on an idea in motion (ideas design, "Open questions" 6). */
  protected readonly mayPost = computed(() => this.edits() && !this.done());
  protected readonly refusal = computed(() => {
    const refused = this.acts?.refused();
    return refused && refused.key === this.idea().key ? refused.text : null;
  });
  protected readonly owners = computed(() => {
    const owner = this.idea().owner;
    const me = this.session.person()?.id;
    const people = this.acts?.people() ?? (owner ? [owner] : []);
    // Unassigned first, then you, marked, then the others, as the rail's assignee menu.
    return [
      { value: null, label: $localize`Unassigned`, face: null, unset: true },
      ...people
        .filter((person) => person.id === me)
        .map((person) => ({
          ...personOption(person),
          label: $localize`${person.name}:name: (you)`,
          shownAs: person.name,
          you: true as const,
        })),
      ...people.filter((person) => person.id !== me).map(personOption),
    ] satisfies PersonOption[];
  });
  protected readonly ownerShown = computed(() => {
    const owner = this.idea().owner;
    return owner ? personOption(owner) : undefined;
  });

  /** A person by id: the answer's names, then the board's people once read (a value just picked), else "Someone", as the rail says it. */
  private readonly named = computed(() => {
    const names = new Map(this.people().map((person) => [person.id, person]));
    for (const person of this.acts?.people() ?? []) names.set(person.id, person);
    return names;
  });
  private personOf(id: string): PersonRef {
    return this.named().get(id) ?? { id, name: $localize`Someone`, image: null };
  }
  /** A person field's choices: the board's people (the one it holds until they are read), then Clear while it holds someone. */
  protected personChoices(field: BoardField): PersonOption[] {
    const value = this.valueOf(field);
    const people = this.acts?.people() ?? (value ? [this.personOf(value)] : []);
    const list = people.map(personOption);
    return value === null
      ? list
      : [...list, { value: CLEAR, label: this.clearWord, face: null, clear: true, divided: true }];
  }
  /** What a person field's trigger shows: the person it holds, or its name read as "None". */
  protected personShown(field: BoardField): PersonOption {
    const value = this.valueOf(field);
    return value === null
      ? { value: null, label: field.name, shownAs: this.noneWord, face: null }
      : personOption(this.personOf(value));
  }

  protected valueOf(field: BoardField): string | null {
    const value = this.idea().customValues[field.id];
    return typeof value === 'string' && value !== '' ? value : null;
  }

  /** The active options of a list field (as ticks for a scale), then Clear while it has a value. */
  protected choices(field: BoardField): FieldChoice[] {
    const levels = field.options.filter((option) => !option.retired).map((option) => option.label);
    const look = field.look === 'scale' ? 'scale' : 'value';
    const name = field.role === 'horizon' ? null : field.name;
    const list: FieldChoice[] = field.options
      .filter((option) => !option.retired)
      .map((option) => ({ value: option.id, label: option.label, look, name, levels }));
    return this.valueOf(field) === null
      ? list
      : [
          ...list,
          { value: CLEAR, label: this.clearWord, look: 'clear', name, levels, divided: true },
        ];
  }

  /** What the trigger shows for an empty field (its name, read as "None") or a value the field no longer offers. */
  protected shownOf(field: BoardField): FieldChoice {
    const value = this.valueOf(field);
    const levels = field.options.filter((option) => !option.retired).map((option) => option.label);
    if (value === null)
      return {
        value: null,
        label: field.name,
        shownAs: this.noneWord,
        look: 'empty',
        name: field.name,
        levels,
      };
    const held = field.options.find((option) => option.id === value);
    return {
      value,
      label: held?.label ?? $localize`Unknown option`,
      look: field.look === 'scale' ? 'scale' : 'value',
      name: field.role === 'horizon' ? null : field.name,
      levels,
    };
  }

  /** The value and version each open select opened on (review 2026-12-11): a pick over a value a live read changed meanwhile sends that version and meets the conflict, as the issue's Labels do. */
  private readonly pins = new Map<string, { value: string | null; version: number }>();

  protected pin(slot: string, field: BoardField | null): void {
    const value = field ? this.valueOf(field) : (this.idea().owner?.id ?? null);
    this.pins.set(slot, { value, version: this.idea().version });
  }

  /** The pinned version when the slot's value changed since its select opened. */
  private basedOn(slot: string, now: string | null): number | undefined {
    const pin = this.pins.get(slot);
    this.pins.delete(slot);
    return pin && pin.value !== now ? pin.version : undefined;
  }

  protected pickOwner(id: string | null): void {
    const row = this.idea();
    const now = row.owner?.id ?? null;
    const basedOn = this.basedOn('owner', now);
    if (!this.acts || id === now) return;
    void this.acts.edit(row, 'owner', { assigneeId: id }, basedOn);
  }

  protected pickField(field: BoardField, value: string | null): void {
    const row = this.idea();
    const next = value === CLEAR ? null : value;
    const basedOn = this.basedOn(field.id, this.valueOf(field));
    if (!this.acts || next === this.valueOf(field)) return;
    void this.acts.edit(row, field.id, { customValues: { [field.id]: next } }, basedOn);
  }

  protected post(draft: UpdateDraft): void {
    void this.acts?.post(this.idea(), draft);
  }

  /** U on the focused row opens its composer; a letter typed in a field stays a letter. */
  protected key(event: KeyboardEvent): void {
    if (event.key !== 'u' && event.key !== 'U') return;
    if (event.ctrlKey || event.metaKey || event.altKey || !this.mayPost()) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    this.acts?.open(this.idea().key);
  }

  protected has(column: ColumnId): boolean {
    return this.columns().includes(column);
  }
  protected readonly hasState = computed(
    () => this.has('health') || this.has('delivery') || this.has('update') || this.mayPost(),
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
    const edits = this.edits();
    return this.shownFields().flatMap((field): Fact[] => {
      const edit = edits && this.editable(field);
      if (field.look === 'scale' && field.type === 'select') {
        const value = values[field.id];
        const level = field.options.find((option) => option.id === value)?.label ?? null;
        const levels = field.options.filter((option) => !option.retired).map((o) => o.label);
        // For people who fill it here, the slot stays while empty (its select shown on hover and focus), so the ticks after it keep their x; elsewhere an empty scale is named at the end of the line.
        if (level === null && !edit) return [];
        return [{ kind: 'scale', id: field.id, field, label: field.name, levels, level, edit }];
      }
      if (field.type === 'user') {
        const id = values[field.id];
        if (typeof id !== 'string' || id === '') return [];
        const person = this.personOf(id);
        return [{ kind: 'person', id: field.id, field, label: field.name, person, edit }];
      }
      const value = valueWords(field, values[field.id], this.locale);
      if (value === null) return [];
      return [
        {
          kind: 'value',
          id: field.id,
          field,
          label: field.role === 'horizon' ? null : field.name,
          value,
          edit,
        },
      ];
    });
  });
  /** What an empty list field's menu says to a person on the board: where its options are added (`boardOptionsLine`). */
  protected optionsLine(field: BoardField): string | undefined {
    return boardOptionsLine(field, this.session.can('defineFields', 'Organisation'));
  }
  /** A field the person changes on the row: a list field (a scale too), Horizon not on a done idea, and a person field. Other kinds (several of a list, text, number, date) are read here and changed on the idea's page. */
  protected editable(field: BoardField): boolean {
    if (field.type === 'user') return true;
    return field.type === 'select' && !(field.role === 'horizon' && this.done());
  }
  /** The shown fields with no value one may fill, named at the end of the line on hover and focus: for people on the board, the list fields they change here (the empty scales wait in their own slots). */
  protected readonly empty = computed(() => {
    if (!this.onBoard()) return [];
    const drawn = new Set(this.facts().map((fact) => fact.id));
    return this.shownFields().filter(
      (field) =>
        !drawn.has(field.id) &&
        // A field just added from the board is named on every row for that visit, whatever its kind.
        (this.acts?.fresh() === field.id ||
          (this.acts ? this.editable(field) : field.type !== 'user' && field.type !== 'checkbox')),
    );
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
