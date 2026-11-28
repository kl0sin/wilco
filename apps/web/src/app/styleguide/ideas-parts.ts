import { Component, signal } from '@angular/core';
import type { IdeaRow } from '@wilco/contracts';
import { IdeaAdder, type JustPut, type NewIdea } from '../ideas/idea-adder';
import { IdeaList } from '../ideas/idea-list';
import { NO_SHARE, ROW_COLUMNS, ideaNumbered, ideasBoard } from '../ideas/testing';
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
