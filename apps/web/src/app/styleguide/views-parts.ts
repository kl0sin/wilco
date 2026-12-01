import { Component } from '@angular/core';
import type { ProjectView } from '@wilco/contracts';
import { windowDays } from '../issues/board';
import { BacklogFilters } from '../issues/backlog-filters';
import { BoardColumn } from '../issues/board-column';
import { IdeasFilterBar } from '../ideas/ideas-filter-bar';
import { IdeasShowing } from '../ideas/ideas-showing';
import { IDEA_FIELDS, ideasBoard } from '../ideas/testing';
import { BoardSince } from '../issues/board-since';
import { BOARD, status } from '../issues/testing';
import { ViewCrumb, ViewLine } from '../issues/view-line';
import { VIEW_WORDS } from '../issues/view-words';
import { MenuItem, MenuPanel } from '../ui/atoms/menu';
import { KeyCap } from '../ui/atoms/key-cap';
import { PageHeader, TitleCrumb } from '../ui/molecules/page-header';

const maja = { id: '019aa0c0-0000-7000-8000-0000000000a1', name: 'Maja W.', image: null };
const BUGS: ProjectView = {
  id: '019aa0c0-0000-7000-8000-000000000201',
  page: 'board',
  name: 'Customer bugs',
  query: 'type=Bug&label=customer+reported',
  position: 0,
  version: 1,
  createdBy: maja,
  updatedBy: maja,
  updatedAt: '2026-11-27T09:00:00.000Z',
};

/** Saved views (design 2026-11-30-wilco-views) from the product's own parts, with invented Dispatch data: the page's head with a view open ("Board › Customer bugs") and a 40-character name that wraps whole at 390; the Showing line's view part in each state, on the Backlog's line and on the Ideas list's beside "Your view."; a retired option a view keeps, "(not found)"; the options menu's panel, a project's and the organisation's Ideas'; an empty lane in a view; the since-line with changes outside the view. The sidebar's rows are drawn by the app's project nav and the organisation's views part, which read the address: the flows check them. */
@Component({
  selector: 'app-views-parts',
  imports: [
    PageHeader,
    TitleCrumb,
    ViewCrumb,
    ViewLine,
    BoardColumn,
    BoardSince,
    BacklogFilters,
    IdeasShowing,
    IdeasFilterBar,
    MenuPanel,
    MenuItem,
    KeyCap,
  ],
  template: `
    <h3 i18n>
      The page’s head with a view open, and with a long name (the samples’ titles are h2: the
      styleguide has one h1)
    </h3>
    <div class="head">
      <app-page-header>
        <app-view-crumb appTitleCrumb [label]="words.page('board')" [link]="['/styleguide']" />
        <h2 heading class="wl-page-title" i18n>Customer bugs</h2>
        <div filters class="filters" i18n>Filters</div>
      </app-page-header>
    </div>
    <div class="head long">
      <app-page-header>
        <app-view-crumb appTitleCrumb [label]="words.page('issues')" [link]="['/styleguide']" />
        <h2 heading class="wl-page-title" i18n>Night shift handovers on the depot floor</h2>
        <div filters class="filters" i18n>Filters</div>
      </app-page-header>
    </div>

    <h3 i18n>The Showing line’s view part</h3>
    <ul class="lines" role="list">
      <li class="line save">
        <span class="sentence" i18n>Showing issues labelled customer reported.</span>
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [mayPlan]="true"
          [filtered]="true"
          [query]="'label=customer+reported'"
        />
      </li>
      <li class="line copy">
        <span class="sentence" i18n>Showing issues labelled customer reported.</span>
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [filtered]="true"
          [query]="'label=customer+reported'"
        />
      </li>
      <li class="line changed">
        <span class="sentence" i18n>Showing issues matching your filters.</span>
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [mayPlan]="true"
          [view]="bugs"
          [filtered]="true"
          [query]="'type=Bug'"
        />
      </li>
      <li class="line changed-reader">
        <span class="sentence" i18n>Showing issues matching your filters.</span>
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [view]="bugs"
          [filtered]="true"
          [query]="'type=Bug'"
        />
      </li>
      <li class="line gone">
        <span class="sentence" i18n
          >Showing bugs labelled old-android, which no longer exists.</span
        >
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [mayPlan]="true"
          [view]="old"
          [filtered]="true"
          [gone]="true"
          [query]="'type=Bug&label=old-android'"
          [kept]="'type=Bug'"
        />
      </li>
      <li class="line removed">
        <span class="sentence" i18n>Showing issues labelled tablet.</span>
        <app-view-line
          [page]="'board'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [mayPlan]="true"
          [view]="'removed'"
          [filtered]="true"
          [query]="'label=tablet'"
        />
      </li>
    </ul>

    <h3 i18n>On the Backlog, and on the Ideas list beside the person’s own display</h3>
    <div class="backlog-line">
      <app-backlog-filters [text]="backlogSentence">
        <app-view-line
          [page]="'backlog'"
          [projectKey]="'DSP'"
          [projectName]="'Dispatch'"
          [mayPlan]="true"
          [view]="notPlanned"
          [filtered]="true"
          [query]="'type=Bug&assignee=me'"
        />
      </app-backlog-filters>
    </div>
    <div class="ideas-line">
      <app-ideas-showing [text]="ideasSentence" [clearable]="true" [mine]="true" [onBoard]="true">
        <app-view-line
          [page]="'ideas'"
          [projectKey]="'IDEA'"
          [projectName]="words.theBoard"
          [view]="sales"
          [filtered]="true"
          [query]="'health=at_risk'"
        />
      </app-ideas-showing>
    </div>
    <div class="ideas-gone">
      <app-ideas-filter-bar [filters]="retiredFilters" [board]="retiredBoard" [keep]="true" />
    </div>

    <h3 i18n>The options of a view</h3>
    <div class="menu-sample">
      <div
        appMenuPanel
        class="view-menu"
        role="group"
        aria-label="Options of the view Customer bugs"
        i18n-aria-label
      >
        <p class="whose">
          {{ words.whose('Dispatch') }} {{ words.madeBy('Maja W.') }}
          {{ words.changedBy('Jan S.', 'Fri 27 Nov') }}
        </p>
        <button type="button" appMenuItem>{{ words.rename }}</button>
        <button type="button" appMenuItem>
          <span class="grow">{{ words.moveUp }}</span><app-key-cap bare [key]="'Alt ↑'" />
        </button>
        <button type="button" appMenuItem>
          <span class="grow">{{ words.moveDown }}</span><app-key-cap bare [key]="'Alt ↓'" />
        </button>
        <button type="button" appMenuItem>{{ words.copyItsAddress }}</button>
        <button type="button" appMenuItem tone="danger">{{ words.removeForEveryone }}</button>
      </div>
      <div
        appMenuPanel
        class="view-menu org"
        role="group"
        aria-label="Options of the view Sales"
        i18n-aria-label
      >
        <p class="whose">{{ words.orgWhose }} {{ words.madeBy('Olek B.') }}</p>
        <button type="button" appMenuItem>{{ words.copyItsAddress }}</button>
      </div>
    </div>

    <h3 i18n>A lane the view empties, and the since-line with changes outside the view</h3>
    <div class="lane">
      <app-board-column
        [status]="inProgress"
        [cards]="[]"
        [days]="days"
        [today]="today"
        [inView]="true"
      />
    </div>
    <app-board-since [since]="since" [outside]="['/styleguide']" />
  `,
  styles: `
    :host {
      display: block;
    }
    .head {
      --head-width: 900px;
      max-inline-size: var(--head-width);
    }
    .head.long {
      --head-width: 520px;
    }
    .filters {
      color: var(--text3);
    }
    .lines {
      display: grid;
      gap: var(--space-12);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .view-menu {
      --menu-min-width: 264px;
      --menu-max-width: 300px;
      max-inline-size: var(--menu-max-width);
    }
    .whose {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .grow {
      flex: 1;
    }
    .menu-sample {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-16);
    }
    .lane {
      --lane-width: 300px;
      display: flex;
      inline-size: var(--lane-width);
      max-inline-size: 100%;
      margin-block-end: var(--space-16);
    }
  `,
})
export class ViewsParts {
  protected readonly words = VIEW_WORDS;
  protected readonly bugs = BUGS;
  protected readonly old: ProjectView = {
    ...BUGS,
    name: 'Android bugs',
    query: 'type=Bug&label=old-android',
  };
  protected readonly notPlanned: ProjectView = {
    ...BUGS,
    page: 'backlog',
    name: 'Bugs not planned',
    query: 'type=Bug',
  };
  protected readonly sales: ProjectView = {
    ...BUGS,
    page: 'ideas',
    name: 'Sales',
    query: `f-${IDEA_FIELDS.area.id}=${IDEA_FIELDS.area.options[3]!.id}`,
  };
  protected readonly backlogSentence = $localize`Showing issues matching your filters.`;
  protected readonly ideasSentence = $localize`Showing ideas that are at risk.`;
  /** Billing retired since the view Sales was saved: the bar marks it "(not found)". */
  protected readonly retiredBoard = ideasBoard({
    fields: Object.values(IDEA_FIELDS).map((field) =>
      field.id === IDEA_FIELDS.area.id
        ? {
            ...field,
            options: field.options.map((option) =>
              option.label === 'Billing' ? { ...option, retired: true } : option,
            ),
          }
        : field,
    ),
  });
  protected readonly retiredFilters = {
    fields: { [IDEA_FIELDS.area.id]: [IDEA_FIELDS.area.options[3]!.id] },
  };
  protected readonly inProgress = status('In progress');
  protected readonly days = windowDays(BOARD);
  protected readonly today = BOARD.today;
  protected readonly since = BOARD.lastVisit ?? '';
}
