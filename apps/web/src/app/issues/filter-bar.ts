import {
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
  type TemplateRef,
} from '@angular/core';
import type { EpicRef, PersonRef, ProjectDetail, ProjectPerson, Sprint } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { PRIORITY_NAMES } from '../ui/atoms/priority-label';
import { SearchField } from '../ui/atoms/search-field';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FilterMenu, type FilterOption } from '../ui/molecules/filter-menu';
import { FilterPill, type FilterFace } from '../ui/molecules/filter-pill';
import {
  canonicalFilters,
  filtersKey,
  folded,
  nameIn,
  type FilterKey,
  type Filters,
} from './filters';
import { NotifyRequests } from './notify-requests';
import { SPRINT_ENDED as ENDED, sprintPlace } from './property-options';

/** The next filters, and whether the change starts a history entry (milestone 6 decision 42: one per gesture). */
export interface FilterChange {
  filters: Filters;
  push: boolean;
}

/** How long typing rests before the text filter is asked for (decision 42). */
export const TEXT_DEBOUNCE_MS = 250;

const notFound = (value: string) => $localize`${value}:value: (not found)`;
/** The issues outside every open sprint, in the rail's and the command menu's word. */
const BACKLOG = $localize`Backlog`;
/** A sprint the address names by its number, before the sprints are read or when it is not open any more. */
const sprintNumbered = (value: string) => $localize`Sprint ${value}:number:`;
/** The issues with no epic, in the Epic filter's words. */
const NO_EPIC = $localize`No epic`;

/** The filter bar of the issue list (filters mockup frames 01 to 11): the text field, then a pill and its menu per key in the URL's order (status, type, the assignee group with "Me" and the chosen people as face toggles, priority, label, the epic (first on the board), then the sprint: "Backlog" or one open sprint, a single choice). It shows the filters it is given and emits the next ones; the page keeps them in the address. The first change after a menu opens starts a history entry and the toggles after it replace it; the text pushes on its first change after focus and replaces after, each sent once typing has rested for 250 ms; a pill's clear button and a face toggle push. It asks for the people (the assignee menu's first open, or at once when the address names someone) the labels (the label menu's first open, or at once when the address names one) and the open sprints (the same, for a sprint's number) and the epics (the same, for an epic's key) through `wanted`; the Epic menu's words go to `epicSearch` while the first page of epics was not all of them. */
@Component({
  selector: 'app-filter-bar',
  imports: [
    FilterMenu,
    FilterPill,
    SearchField,
    StatusGlyph,
    TypeIcon,
    PriorityGlyph,
    PersonLabel,
    EpicTag,
    NotifyRequests,
  ],
  template: `
    <app-search-field
      class="text"
      label="Filter by title or key"
      i18n-label
      [value]="draft()"
      (valueChange)="typed($event)"
      (focusin)="fresh.text = true"
    />
    <!-- The board leaves Status out: its columns are the statuses (plan P2B decision 28). -->
    @if (withStatus()) {
      <app-filter-pill
        label="Status"
        i18n-label
        clearLabel="Clear the status filter"
        i18n-clearLabel
        [values]="shown().status"
        [menu]="statusMenu.menu()"
        (opened)="opened('status')"
        (cleared)="set('status', [], true)"
      />
      <app-filter-menu
        #statusMenu
        label="Status"
        i18n-label
        [options]="options().status"
        [values]="checked().status"
        [notFound]="lost().status"
        (valuesChange)="set('status', $event)"
      />
    }
    <!-- Epic: first on the board, after Label on the issue list (epics design, "The web: the board and the issue list"); none in a project with no epic-level type. -->
    @if (withEpic() && epicFirst()) {
      <app-filter-pill
        #epicPill
        class="epic-pill"
        label="Epic"
        i18n-label
        clearLabel="Clear the epic filter"
        i18n-clearLabel
        [values]="shown().epic"
        [menu]="epicMenu.menu()"
        (opened)="opened('epic')"
        (cleared)="set('epic', [], true)"
      />
    }
    <app-filter-pill
      label="Type"
      i18n-label
      clearLabel="Clear the type filter"
      i18n-clearLabel
      [values]="shown().type"
      [menu]="typeMenu.menu()"
      (opened)="opened('type')"
      (cleared)="set('type', [], true)"
    />
    <app-filter-pill
      #assigneePill
      label="Assignee"
      i18n-label
      clearLabel="Clear the assignee filter"
      i18n-clearLabel
      [values]="shown().assignee"
      [faces]="faces()"
      [words]="filters().assignee.includes('none') ? [unassigned] : []"
      [menu]="assigneeMenu.menu()"
      (opened)="opened('assignee')"
      (toggled)="toggle($event)"
      (cleared)="set('assignee', [], true)"
    />
    <app-filter-pill
      label="Priority"
      i18n-label
      clearLabel="Clear the priority filter"
      i18n-clearLabel
      [values]="shown().priority"
      [menu]="priorityMenu.menu()"
      (opened)="opened('priority')"
      (cleared)="set('priority', [], true)"
    />
    <app-filter-pill
      #labelPill
      class="label-pill"
      label="Label"
      i18n-label
      clearLabel="Clear the label filter"
      i18n-clearLabel
      [values]="shown().label"
      [menu]="labelMenu.menu()"
      (opened)="opened('label')"
      (cleared)="set('label', [], true)"
    />
    @if (withEpic() && !epicFirst()) {
      <app-filter-pill
        #epicPill
        class="epic-pill"
        label="Epic"
        i18n-label
        clearLabel="Clear the epic filter"
        i18n-clearLabel
        [values]="shown().epic"
        [menu]="epicMenu.menu()"
        (opened)="opened('epic')"
        (cleared)="set('epic', [], true)"
      />
    }
    @if (sprintShown()) {
      <app-filter-pill
        #sprintPill
        label="Sprint"
        i18n-label
        clearLabel="Clear the sprint filter"
        i18n-clearLabel
        [values]="shown().sprint"
        [menu]="sprintMenu.menu()"
        (opened)="opened('sprint')"
        (cleared)="set('sprint', [], true)"
      />
      <app-filter-menu
        #sprintMenu
        label="Sprint"
        i18n-label
        single
        [options]="options().sprint"
        [values]="filters().sprint"
        (valuesChange)="set('sprint', $event, true)"
      />
    }
    <!-- From customers (Customer Service design, "Keeping requests in sight"): at the end, while the project has Customer Service on or the address asks for it; "Notify me about requests" beside it while it is pressed. -->
    @if (project().customerService || filters().customer.length) {
      <app-filter-pill
        label="From customers"
        i18n-label
        [pressed]="filters().customer.length > 0"
        (pressedChange)="set('customer', $event ? ['1'] : [], true)"
      />
      @if (filters().customer.length && project().customerService) {
        <app-notify-requests [projectKey]="project().key" />
      }
    }
    <!-- A filter of the page's own after the pills (the board's "Changed since my last visit"). -->
    <ng-content />

    <app-filter-menu
      #typeMenu
      label="Type"
      i18n-label
      [options]="options().type"
      [values]="checked().type"
      [notFound]="lost().type"
      (valuesChange)="set('type', $event)"
    />
    <app-filter-menu
      #assigneeMenu
      label="Assignee"
      i18n-label
      searchable
      searchLabel="Find a person"
      i18n-searchLabel
      [options]="options().assignee"
      [values]="filters().assignee"
      (valuesChange)="set('assignee', $event)"
    />
    <app-filter-menu
      #priorityMenu
      label="Priority"
      i18n-label
      [options]="options().priority"
      [values]="filters().priority"
      (valuesChange)="set('priority', $event)"
    />
    <app-filter-menu
      #labelMenu
      label="Label"
      i18n-label
      searchable
      searchLabel="Find a label"
      i18n-searchLabel
      [options]="options().label"
      [values]="checked().label"
      [notFound]="lost().label"
      (valuesChange)="set('label', $event)"
    />
    <app-filter-menu
      #epicMenu
      label="Epic"
      i18n-label
      searchable
      searchLabel="Find an epic"
      i18n-searchLabel
      [options]="options().epic"
      [values]="filters().epic"
      [notFound]="lost().epic"
      (valuesChange)="set('epic', $event)"
    />

    <!-- The glyphs of the menus' items: decorative, the item's words name it. -->
    <ng-template #statusGlyph let-option>
      <span class="glyph" aria-hidden="true"
        ><app-status-glyph [color]="statusColor(option.value)"
      /></span>
    </ng-template>
    <ng-template #typeGlyph let-option>
      <span class="glyph" aria-hidden="true"
        ><app-type-icon [icon]="typeIcon(option.value)" [name]="option.label"
      /></span>
    </ng-template>
    <ng-template #priorityGlyph let-option>
      <span class="glyph" aria-hidden="true"
        ><app-priority-glyph [priority]="option.value" always
      /></span>
    </ng-template>
    <ng-template #epicGlyph let-option>
      @if (epicOf(option.value); as epic) {
        <span class="glyph"><app-epic-tag [epic]="epic" name="hidden" /></span>
      }
    </ng-template>
    <ng-template #personGlyph let-option>
      <span class="glyph" aria-hidden="true"
        ><app-person-label [person]="personOf(option.value)" [size]="20" faceOnly
      /></span>
    </ng-template>
  `,
  styles: `
    /* The text field first, then the pills, wrapping (filters frame 01); under 640 the field takes its own line (filters-390). */
    :host {
      --filter-text-width: 240px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    .text {
      inline-size: var(--filter-text-width);
      max-inline-size: 100%;
    }
    .glyph {
      display: inline-flex;
      align-items: center;
    }
    @media (width < 640px) {
      .text {
        inline-size: 100%;
      }
    }
  `,
})
export class FilterBar {
  readonly filters = input.required<Filters>();
  readonly project = input.required<ProjectDetail>();
  /** The people who can read the project, null until loaded. */
  readonly people = input<readonly ProjectPerson[] | null>(null);
  /** The project's labels, null until loaded. */
  readonly labels = input<readonly string[] | null>(null);
  /** The viewer: "Me" in the assignee menu and the group pill. */
  readonly me = input<PersonRef | null>(null);
  /** The project's open sprints, null until loaded. */
  readonly sprints = input<readonly Pick<Sprint, 'number' | 'name' | 'state'>[] | null>(null);
  /** The project's ended sprints, read with the open ones: never a choice, only the name of one the address keeps ("Sprint 1 · ended", flow scan 2026-12-18). */
  readonly endedSprints = input<readonly Pick<Sprint, 'number' | 'name'>[]>([]);
  /** Offers the Status pill: the board leaves it out (plan P2B decision 28). */
  readonly withStatus = input(true);
  /** Offers the Sprint pill: the board leaves it out, its scope is the sprint. */
  readonly withSprint = input(true);
  /** The Sprint pill: where the page offers it and the project has sprints on; with sprints off an address's sprint is ignored (sprints switch design). */
  protected readonly sprintShown = computed(() => this.withSprint() && this.project().sprints);
  /** The project's open epics (the first page of `GET /projects/:key/epics`, with any found by their words), null until loaded. */
  readonly epics = input<readonly EpicRef[] | null>(null);
  /** The first page held every epic: the menu's search filters them here; otherwise it asks the server too (`epicSearch`). */
  readonly epicsComplete = input(true);
  /** The Epic pill first (the board, as the prototype draws it); after Label otherwise. */
  readonly epicFirst = input(false, { transform: booleanAttribute });
  readonly changed = output<FilterChange>();
  readonly wanted = output<'people' | 'labels' | 'sprints' | 'epics'>();
  /** Words typed in the Epic menu's search while the first page did not hold every epic. */
  readonly epicSearch = output<string>();
  /** The project has an epic-level type: only then is there an Epic filter. */
  protected readonly withEpic = computed(() =>
    this.project().types.some((type) => type.level === 'epic'),
  );

  /** A menu opened, or the text field took focus, since the last change: the next change pushes. */
  protected readonly fresh = { menu: false, text: false };
  /** What the text field shows: the address's text, kept as typed while it asks for the same. */
  protected readonly draft = linkedSignal<string | null, string>({
    source: () => this.filters().text,
    computation: (text, previous) =>
      previous !== undefined && (previous.value.trim() || null) === text
        ? previous.value
        : (text ?? ''),
  });
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The key of the last filters the bar sent: filters that come back as anything else came from outside (Clear filters, Back). */
  private sent: string | null = null;
  private readonly search = viewChild.required(SearchField);
  private readonly assigneePill = viewChild.required('assigneePill', { read: FilterPill });
  private readonly labelPill = viewChild.required('labelPill', { read: FilterPill });
  private readonly sprintPill = viewChild('sprintPill', { read: FilterPill });
  private readonly epicPill = viewChild('epicPill', { read: FilterPill });
  private readonly epicMenu = viewChild.required('epicMenu', { read: FilterMenu });

  private readonly statusGlyph = viewChild.required<TemplateRef<unknown>>('statusGlyph');
  private readonly typeGlyph = viewChild.required<TemplateRef<unknown>>('typeGlyph');
  private readonly priorityGlyph = viewChild.required<TemplateRef<unknown>>('priorityGlyph');
  private readonly personGlyph = viewChild.required<TemplateRef<unknown>>('personGlyph');
  private readonly epicGlyph = viewChild.required<TemplateRef<unknown>>('epicGlyph');

  /** Where a status or type stands in the project's order (a name the project does not have goes last), so a pill reads as the workflow does. */
  private readonly position = computed(() => {
    const { statuses, types } = this.project();
    const at = (names: readonly string[]) => (value: string) => {
      const index = names.findIndex((name) => folded(name) === folded(value));
      return index < 0 ? names.length : index;
    };
    return {
      status: at(statuses.map((status) => status.name)),
      type: at(types.map((type) => type.name)),
    };
  });

  /** A URL value in the project's own spelling, or null when the project has no such name. */
  private readonly spelled = computed(() => {
    const { statuses, types } = this.project();
    const find = (names: readonly string[], value: string) =>
      names.find((name) => folded(name) === folded(value)) ?? null;
    const labels = this.labels();
    return {
      status: (value: string) =>
        find(
          statuses.map((status) => status.name),
          value,
        ),
      type: (value: string) =>
        find(
          types.map((type) => type.name),
          value,
        ),
      label: (value: string) => (labels === null ? value : find(labels, value)),
    };
  });

  /** The chosen values as the menus check them: in the project's spelling where it has the name. */
  protected readonly checked = computed(() => {
    const filters = this.filters();
    const spelled = this.spelled();
    const each = (key: 'status' | 'type' | 'label') =>
      filters[key].map((value) => spelled[key](value) ?? value);
    return { status: each('status'), type: each('type'), label: each('label') };
  });

  /** Chosen values the project does not have (a renamed status, a label no issue carries any more). */
  protected readonly lost = computed(() => {
    const filters = this.filters();
    const spelled = this.spelled();
    const each = (key: 'status' | 'type' | 'label') =>
      filters[key].filter((value) => spelled[key](value) === null);
    return {
      status: each('status'),
      type: each('type'),
      label: each('label'),
      // Keys the loaded epics do not name (a deleted epic, one done with no open issue).
      epic:
        this.epics() === null
          ? []
          : filters.epic.filter((value) => value !== 'none' && this.epicOf(value) === null),
    };
  });

  protected readonly options = computed(() => {
    const { statuses, types } = this.project();
    const me = this.me();
    const people = this.people() ?? [];
    const chosen = this.filters().assignee;
    const missing = this.people() === null ? [] : chosen.filter((value) => this.missing(value));
    // The viewer is "Me", unless their own id is in the address (a link from someone else): then their option stays, checked, to uncheck.
    return {
      status: statuses.map((status): FilterOption => ({
        value: status.name,
        label: status.name,
        glyph: this.statusGlyph(),
      })),
      type: types.map((type): FilterOption => ({
        value: type.name,
        label: type.name,
        glyph: this.typeGlyph(),
      })),
      assignee: [
        ...(me ? [{ value: 'me', label: $localize`Me` }] : []),
        { value: 'none', label: this.unassigned },
        ...people
          .filter((person) => person.id !== me?.id || chosen.includes(person.id))
          .map((person) => ({
            value: person.id,
            // Disabled, still holding issues here (flow fixes 2026-12-18): a plain word, no mark.
            label: person.disabled ? $localize`${person.name}:name: (disabled)` : person.name,
          })),
        ...missing.map((value) => ({ value, label: notFound($localize`Unknown person`) })),
      ].map((option): FilterOption => ({ ...option, glyph: this.personGlyph() })),
      priority: Object.entries(PRIORITY_NAMES).map(([value, label]): FilterOption => ({
        value,
        label,
        glyph: this.priorityGlyph(),
      })),
      label: (this.labels() ?? this.filters().label).map((label): FilterOption => ({
        value: label,
        label,
      })),
      epic: [
        { value: 'none', label: NO_EPIC },
        ...(this.epics() ?? []).map((epic): FilterOption => ({
          value: epic.key,
          label: epic.title,
          glyph: this.epicGlyph(),
        })),
      ],
      sprint: [
        { value: 'backlog', label: BACKLOG },
        ...(this.sprints() ?? []).map((sprint) => ({
          value: String(sprint.number),
          label: sprintPlace(sprint.name, sprint.state === 'active'),
        })),
        ...(this.sprints() === null
          ? []
          : this.filters()
              .sprint.filter((value) => value !== 'backlog' && this.sprintNamed(value) === null)
              .map((value) => ({ value, label: this.notOpen(value) }))),
      ],
    };
  });

  /** The words on each pill. */
  protected readonly shown = computed(() => {
    const filters = this.filters();
    const spelled = this.spelled();
    const position = this.position();
    const ordered = (key: 'status' | 'type') =>
      [...filters[key]].sort((a, b) => position[key](a) - position[key](b));
    const each = (key: 'status' | 'type' | 'label', values: readonly string[] = filters[key]) =>
      values.map((value) => spelled[key](value) ?? notFound(value));
    const people = this.people();
    const ids = filters.assignee.filter((value) => value !== 'me' && value !== 'none');
    const assignee = filters.assignee.flatMap((value) => {
      if (value === 'me') return [$localize`Me`];
      if (value === 'none') return [this.unassigned];
      if (people === null) return [];
      return [this.nameOf(value) ?? notFound($localize`Unknown person`)];
    });
    // Until the people arrive, the ids are not named: "1 person", or a whole message with no number for more (a computed name has no plural forms, and Polish needs them).
    if (people === null && ids.length > 0)
      assignee.push(ids.length === 1 ? $localize`1 person` : $localize`several people`);
    return {
      status: each('status', ordered('status')),
      type: each('type', ordered('type')),
      assignee,
      priority: filters.priority.map((value) => PRIORITY_NAMES[value] ?? value),
      label: each('label'),
      epic: filters.epic.map((value) => {
        if (value === 'none') return NO_EPIC;
        const epic = this.epicOf(value);
        if (epic) return epic.title;
        return this.epics() === null ? value : notFound(value);
      }),
      sprint: filters.sprint.map((value) => {
        if (value === 'backlog') return BACKLOG;
        const name = this.sprintNamed(value);
        if (name !== null) return name;
        return this.sprints() === null ? sprintNumbered(value) : this.notOpen(value);
      }),
    };
  });

  /** The group pill's word for "Unassigned" chosen, which no face stands for. */
  protected readonly unassigned = $localize`Unassigned`;
  /** The group pill: "Me", then each chosen person (filters frame 02). */
  protected readonly faces = computed<readonly FilterFace[]>(() => {
    const me = this.me();
    const chosen = this.filters().assignee;
    const people = this.people();
    // The viewer's own id is "Me" too: one face, pressed for either.
    const faces: FilterFace[] = me
      ? [{ person: me, pressed: this.mine(chosen), label: $localize`Me` }]
      : [];
    if (people === null) return faces;
    for (const value of chosen) {
      if (value === 'me' || value === 'none' || value === me?.id) continue;
      const person = people.find((each) => each.id === value) ?? {
        id: value,
        name: notFound($localize`Unknown person`),
        image: null,
      };
      // Named beside the face, as "Me" is, so the pill says whose issues it shows (flow fixes 2026-12-18).
      faces.push({ person, pressed: true, label: person.name });
    }
    return faces;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // The people and the labels arrive after their menu opened: once the longer menu has rendered, it is placed again (above its pill when it no longer fits below).
    const injector = inject(Injector);
    const placeAgain = (pill: () => FilterPill) =>
      afterNextRender(() => pill().reposition(), { injector });
    effect(() => {
      if (this.people() !== null) untracked(() => placeAgain(this.assigneePill));
    });
    effect(() => {
      if (this.labels() !== null) untracked(() => placeAgain(this.labelPill));
    });
    effect(() => {
      const pill = this.sprintPill();
      if (this.sprints() !== null && pill) untracked(() => placeAgain(() => pill));
    });
    effect(() => {
      const pill = this.epicPill();
      if (this.epics() !== null && pill) untracked(() => placeAgain(() => pill));
    });
    // Beyond the first page of epics the menu's words are asked of the server too.
    effect(() => {
      const query = this.epicMenu().query().trim();
      if (query && !this.epicsComplete()) untracked(() => this.epicSearch.emit(query));
    });
    // Filters from outside the bar (Clear filters, Back) win over a text still waiting to be sent, and the field shows theirs.
    effect(() => {
      const filters = this.filters();
      untracked(() => {
        if (filtersKey(filters) === this.sent) return;
        this.sent = null;
        clearTimeout(this.timer);
        this.timer = undefined;
        this.draft.set(filters.text ?? '');
      });
    });
    // An address that names someone or a label: their names are read at once, for the pill.
    effect(() => {
      const { assignee, label, sprint, epic } = this.filters();
      const withSprint = this.sprintShown();
      const withEpic = this.withEpic();
      untracked(() => {
        if (withEpic && epic.some((value) => value !== 'none')) this.wanted.emit('epics');
        if (assignee.some((value) => value !== 'me' && value !== 'none'))
          this.wanted.emit('people');
        if (label.length > 0) this.wanted.emit('labels');
        if (withSprint && sprint.some((value) => value !== 'backlog')) this.wanted.emit('sprints');
      });
    });
  }

  /** Puts focus in the text field (after Clear filters took away the control that had it, filters frame 09). */
  focusText(): void {
    this.search().focus();
  }

  protected opened(key: FilterKey): void {
    this.fresh.menu = true;
    if (key === 'assignee') this.wanted.emit('people');
    if (key === 'label') this.wanted.emit('labels');
    if (key === 'sprint') this.wanted.emit('sprints');
    if (key === 'epic') this.wanted.emit('epics');
  }

  protected set(key: FilterKey, values: readonly string[], push?: boolean): void {
    const first = this.fresh.menu;
    this.fresh.menu = false;
    this.send({ ...this.filters(), [key]: values }, push ?? first);
  }

  /** A face toggle: the viewer's face takes away "Me" and their own id alike, and adds "Me". */
  protected toggle(id: string): void {
    const chosen = this.filters().assignee;
    if (id === this.me()?.id) {
      this.set(
        'assignee',
        this.mine(chosen)
          ? chosen.filter((each) => each !== 'me' && each !== id)
          : [...chosen, 'me'],
        true,
      );
      return;
    }
    this.set(
      'assignee',
      chosen.includes(id) ? chosen.filter((each) => each !== id) : [...chosen, id],
      true,
    );
  }

  protected typed(value: string): void {
    this.draft.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const push = this.fresh.text;
      this.fresh.text = false;
      this.timer = undefined;
      this.send({ ...this.filters(), text: value.trim() || null }, push);
    }, TEXT_DEBOUNCE_MS);
  }

  private send(filters: Filters, push: boolean): void {
    // As the address will hold them, so their own return is recognised.
    this.sent = filtersKey(canonicalFilters(filters));
    this.changed.emit({ filters, push });
  }

  /** Whether "Me" is chosen, by the word or by the viewer's own id. */
  private mine(chosen: readonly string[]): boolean {
    const me = this.me();
    return chosen.includes('me') || (me !== null && chosen.includes(me.id));
  }

  protected statusColor(name: string): string {
    return this.project().statuses.find((status) => status.name === name)?.color ?? 'st-todo';
  }

  protected typeIcon(name: string): string {
    return this.project().types.find((type) => type.name === name)?.icon ?? 'task';
  }

  protected personOf(value: string): PersonRef | null {
    if (value === 'me') return this.me();
    if (value === 'none') return null;
    return (
      this.people()?.find((person) => person.id === value) ?? {
        id: value,
        name: $localize`Unknown person`,
        image: null,
      }
    );
  }

  /** A loaded epic by its key in the address (keys are upper-cased by their schema). */
  protected epicOf(key: string): EpicRef | null {
    return this.epics()?.find((epic) => epic.key === key) ?? null;
  }

  private nameOf(id: string): string | null {
    return nameIn(this.people(), id);
  }

  /** A sprint the address names that is not open: "Sprint 1 · ended" for an ended one, else not found. */
  private notOpen(value: string): string {
    const ended = this.endedSprints().find((sprint) => String(sprint.number) === value);
    return ended ? `${ended.name} ${ENDED}` : notFound(sprintNumbered(value));
  }

  /** An open sprint's name by its number in the address, or null. */
  private sprintNamed(value: string): string | null {
    return this.sprints()?.find((sprint) => String(sprint.number) === value)?.name ?? null;
  }

  private missing(value: string): boolean {
    return value !== 'me' && value !== 'none' && this.nameOf(value) === null;
  }
}
