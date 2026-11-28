import { Component, LOCALE_ID, inject, signal } from '@angular/core';
import type { IdeaFilters, IdeaRow } from '@wilco/contracts';
import { IdeaAdder, type JustPut, type NewIdea } from '../ideas/idea-adder';
import { showingSentence } from '../ideas/idea-filters';
import { IdeaList } from '../ideas/idea-list';
import { IdeaState } from '../ideas/idea-state';
import { stateView } from '../ideas/idea-words';
import type { UpdateDraft } from '../ideas/update-composer';
import { IdeasFilterBar } from '../ideas/ideas-filter-bar';
import { IdeasShowing } from '../ideas/ideas-showing';
import { ColumnsPanel, type FieldResult } from '../ideas/columns-panel';
import { ViewMenus } from '../ideas/view-menus';
import {
  IDEA_FIELDS,
  IDEA_PEOPLE,
  NO_SHARE,
  ROW_COLUMNS,
  ideaNumbered,
  ideasBoard,
} from '../ideas/testing';
import { Health, type HealthMark } from '../ui/atoms/health';
import { ScaleTicks } from '../ui/atoms/scale-ticks';

/** The Ideas board's parts (ideas plan, delivery 2), grown by each task: first the health and the scale ticks, the atoms the row, the idea's page, Details and Briefing draw them with, on the card surface the list sits on, at the row's sizes (the health in the state zone's 14/20, the ticks in the facts line's 13/20). Invented data only. */
@Component({
  selector: 'app-ideas-parts',
  imports: [Health, ScaleTicks],
  template: `
    <h3 i18n>Health: the three healths, no update yet, shipped and not doing</h3>
    <ul class="wl-card health-samples">
      @for (health of healths; track $index) {
        <li><app-health [health]="health" /></li>
      }
    </ul>

    <h3 i18n>
      Scale ticks: Impact at every level and with none, Effort, a field of three levels and a level
      the field no longer offers, one under the other so the ticks line up
    </h3>
    <ul class="wl-card scale-samples">
      @for (level of levels; track $index) {
        <li><app-scale-ticks label="Impact" i18n-label [levels]="levels" [level]="level" /></li>
      }
      <li><app-scale-ticks label="Impact" i18n-label [levels]="levels" [level]="null" /></li>
      <li><app-scale-ticks label="Effort" i18n-label [levels]="levels" [level]="'high'" /></li>
      <li class="other">
        <app-scale-ticks label="Reach" i18n-label [levels]="reach" [level]="'Most customers'" />
      </li>
      <li class="other">
        <app-scale-ticks label="Impact" i18n-label [levels]="levels" [level]="'enormous'" />
      </li>
    </ul>
  `,
  styles: `
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      margin: 0;
      padding: var(--space-16) var(--space-20);
      list-style: none;
    }
    .health-samples {
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .scale-samples {
      font-size: var(--fs-small);
      line-height: var(--lh-body);
    }
  `,
})
export class IdeasParts {
  protected readonly healths: readonly HealthMark[] = [
    'on_track',
    'at_risk',
    'off_track',
    null,
    'shipped',
    'not_doing',
  ];
  protected readonly levels = ['very low', 'low', 'medium', 'high', 'very high'];
  protected readonly reach = ['A few customers', 'Many customers', 'Most customers'];
}

const health = (n: number, change: Partial<NonNullable<IdeaRow['latestUpdate']>>): IdeaRow => {
  const idea = ideaNumbered(n);
  return { ...idea, latestUpdate: { ...idea.latestUpdate!, ...change } };
};

/** The Ideas list's row, "Two zones" (ideas plan, task 2.3), in the list's own markup and card on Friday 27 November 2026, under the adder as the list draws it for people on the board (an idea put in here is said under it and goes nowhere): on track with a share and "from", at risk, off track with a health alone, no update with "Raised by", "Nothing attached yet", Shipped, Not doing, and a 255-character title with a long pitch. Invented data only. */
@Component({
  selector: 'app-ideas-row-parts',
  imports: [IdeaAdder, IdeaList],
  template: `
    <div class="wl-card">
      <app-idea-adder [submit]="submit" [just]="just()" />
      <app-idea-list
        [rows]="rows"
        [columns]="columns"
        [fields]="board.fields"
        [statuses]="board.statuses"
        [onBoard]="true"
        [now]="now"
      />
    </div>
  `,
  styles: `
    /* As wide as the list's card on a 1440 px screen, so the samples wrap as the list does. */
    :host {
      --list-width: 1128px;
      display: block;
      max-inline-size: var(--list-width);
    }
  `,
})
export class IdeasRowParts {
  protected readonly board = ideasBoard();
  protected readonly columns = ROW_COLUMNS;
  protected readonly now = new Date(2026, 10, 27, 10, 0);
  protected readonly just = signal<JustPut | null>(null);
  protected readonly submit = (idea: NewIdea): Promise<string | null> => {
    this.just.set({ key: 'IDEA-50', title: idea.title, group: 'Not placed' });
    return Promise.resolve(null);
  };
  protected readonly rows: IdeaRow[] = [
    ideaNumbered(3),
    ideaNumbered(7),
    health(9, { body: '' }),
    ideaNumbered(21),
    { ...ideaNumbered(24), delivery: NO_SHARE },
    ideaNumbered(5),
    ideaNumbered(11),
    {
      ...ideaNumbered(22),
      key: 'IDEA-40',
      title:
        'Pharma deliveries keep a temperature record from the depot to the patient’s door, and every reading of every cool box along the route goes with the delivery note, so a pharmacy can show an inspector the whole cold chain without asking us for anything at all'.slice(
          0,
          255,
        ),
      pitch:
        'Each cool box reports its temperature along the route, and the record goes with the delivery note; a reading out of range warns the driver and the planner before the parcel is handed over, and the pharmacy can download the whole trace from the tracking page.',
    },
  ];
}

/** The status update's composer (ideas plan, task 3.1) in the row's state zone, the product's own `app-idea-state` at the zone's width on the card, beside the same zone at rest: open on IDEA-3 with its health picked, open with another health picked and a sentence typed, open with none picked on an idea with no update, busy, and refused. Invented data only. */
@Component({
  selector: 'app-ideas-composer-parts',
  imports: [IdeaState],
  template: `
    <ul class="wl-card">
      @for (sample of samples; track sample.name) {
        <li [attr.data-sample]="sample.name">
          <app-idea-state
            [state]="sample.state"
            [mayPost]="true"
            [composing]="sample.composing"
            [subject]="sample.idea.title"
            [current]="sample.idea.latestUpdate?.health ?? null"
            [busy]="sample.busy"
            [refusal]="sample.refusal"
            [draft]="sample.draft"
            [takesFocus]="false"
          />
        </li>
      }
    </ul>
  `,
  styles: `
    /* The state zone's 420 px at 1440 (idea-row.ts), the full width of the card below 640. */
    :host {
      --state-zone: calc(var(--space-20) * 21);
      display: block;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-24) var(--space-32);
      margin: 0;
      padding: var(--space-16) var(--space-20);
      list-style: none;
    }
    li {
      inline-size: var(--state-zone);
      max-inline-size: 100%;
    }
  `,
})
export class IdeasComposerParts {
  private readonly locale = inject(LOCALE_ID);
  private readonly now = new Date(2026, 10, 27, 10, 0);
  private readonly sample = (
    name: string,
    n: number,
    composing: boolean,
    busy = false,
    refusal: string | null = null,
    draft: UpdateDraft | null = null,
  ) => {
    const idea = ideaNumbered(n);
    const state = stateView(idea, false, this.now, this.locale);
    return { name, idea, state, composing, busy, refusal, draft };
  };
  protected readonly samples = [
    this.sample('rest', 3, false),
    this.sample('open', 3, true),
    this.sample('typed', 3, true, false, null, {
      health: 'at_risk',
      body: 'Car park test slipped a week: the depot gate needs a new reader.',
    }),
    this.sample('none', 21, true),
    this.sample('busy', 7, true, true),
    this.sample('refused', 9, true, false, $localize`The update was not posted. Try again.`),
  ];
}

const pickOf = (field: (typeof IDEA_FIELDS)[keyof typeof IDEA_FIELDS], label: string) =>
  field.options.find((option) => option.label === label)!.id;

/** The Ideas list's filter bar and Showing line (ideas plan, task 3.4), the product's own `app-ideas-filter-bar` and `app-ideas-showing`: the bar at rest and with two filters (its More opened by a test), then the Showing line's sentences as the list words them, the last with Clear filters. Invented data only. */
@Component({
  selector: 'app-ideas-filter-parts',
  imports: [IdeasFilterBar, IdeasShowing],
  template: `
    @for (bar of bars; track bar.name) {
      <div class="bar" [attr.data-sample]="bar.name">
        <app-ideas-filter-bar [filters]="bar.filters" [board]="board" [people]="people" />
      </div>
    }
    <ul>
      @for (line of lines; track line.text) {
        <li><app-ideas-showing [text]="line.text" [clearable]="line.clearable" /></li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: block;
    }
    .bar {
      margin-block-end: var(--space-16);
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
})
export class IdeasFilterParts {
  protected readonly board = ideasBoard();
  protected readonly people = Object.values(IDEA_PEOPLE);
  private readonly names = new Map(this.people.map((person) => [person.id, person.name]));
  protected readonly bars: { name: string; filters: IdeaFilters }[] = [
    { name: 'rest', filters: {} },
    {
      name: 'two',
      filters: {
        health: ['at_risk'],
        fields: { [IDEA_FIELDS.area.id]: [pickOf(IDEA_FIELDS.area, 'Billing')] },
      },
    },
  ];
  private readonly said = (filters: IdeaFilters) =>
    showingSentence(filters, this.board, this.names);
  protected readonly lines = [
    { text: this.said({}), clearable: false },
    {
      text: this.said({ fields: { [IDEA_FIELDS.area.id]: [pickOf(IDEA_FIELDS.area, 'Billing')] } }),
      clearable: true,
    },
    {
      text: this.said({
        fields: { [IDEA_FIELDS.horizon.id]: [pickOf(IDEA_FIELDS.horizon, 'Now')] },
      }),
      clearable: true,
    },
    { text: this.said({ health: ['at_risk'] }), clearable: true },
    { text: this.said({ owner: [IDEA_PEOPLE.tom.id] }), clearable: true },
    {
      text: this.said({
        fields: { [IDEA_FIELDS.segments.id]: [pickOf(IDEA_FIELDS.segments, 'Pharma')] },
      }),
      clearable: true,
    },
    { text: this.said({ health: ['at_risk'], owner: [IDEA_PEOPLE.tom.id] }), clearable: true },
  ];
}

/** Never answers in the styleguide: its forms stay as a test leaves them. */
const NO_ANSWER = (): Promise<FieldResult> => new Promise<FieldResult>(() => undefined);

/** How the Ideas list is drawn (ideas plan, task 5.4), the product's own parts: Group, Sort and Columns beside the filter bar on one line (one "View" menu below 640 px only; from 640 px, when filters in use leave the line no room, the three keep their values on their own right-aligned line under the pills), the view's line on the Showing line, and the Columns panel as it opens, on the app's menu panel, with a field shared with another project; a test opens its Add a field. Invented data only. */
@Component({
  selector: 'app-ideas-view-parts',
  imports: [ColumnsPanel, IdeasFilterBar, IdeasShowing, ViewMenus],
  template: `
    <div class="line" [attr.data-sample]="'controls'">
      <app-ideas-filter-bar [filters]="{}" [board]="board" [people]="people" />
      <app-idea-view-menus [board]="board" [add]="add" [saveOptions]="save" />
    </div>
    <div class="line" [attr.data-sample]="'controls-filtered'">
      <app-ideas-filter-bar [filters]="filtered" [board]="board" [people]="people" />
      <app-idea-view-menus [board]="board" [add]="add" [saveOptions]="save" />
    </div>
    <div [attr.data-sample]="'view-line'">
      <app-ideas-showing [text]="showing" [mine]="true" [onBoard]="true" />
    </div>
    <div class="wl-menu-panel panel" [attr.data-sample]="'columns'">
      <app-columns-panel [board]="shared" [add]="add" [saveOptions]="save" />
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
    }
    /* The page header's filters line (page-header.ts .filters): the bar, then the view's controls at its end. */
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
    }
    /* As wide as the list's page at 1440 (1128 px between the gutters), so the line holds what the page's line holds. */
    .line {
      --list-width: 1128px;
      max-inline-size: var(--list-width);
    }
    .line app-ideas-filter-bar {
      --filter-text-width: 196px;
    }
    .panel {
      --menu-min-width: 0;
      --columns-width: 340px;
      inline-size: min(var(--columns-width), 100%);
      padding: var(--space-8) var(--space-6) var(--space-6);
    }
  `,
})
export class IdeasViewParts {
  protected readonly board = ideasBoard({ view: { ...ideasBoard().view, mine: true } });
  protected readonly shared = ideasBoard({
    fields: Object.values(IDEA_FIELDS).map((field) =>
      field.id === IDEA_FIELDS.area.id ? { ...field, shared: true } : field,
    ),
  });
  protected readonly people = Object.values(IDEA_PEOPLE);
  protected readonly showing = $localize`Showing all ideas.`;
  /** Two filters in use: the line has no room for the three, which take their own right-aligned line under the pills, values kept. */
  protected readonly filtered: IdeaFilters = {
    health: ['at_risk'],
    fields: { [IDEA_FIELDS.area.id]: [pickOf(IDEA_FIELDS.area, 'Billing')] },
  };
  protected readonly add = NO_ANSWER;
  protected readonly save = NO_ANSWER;
}
