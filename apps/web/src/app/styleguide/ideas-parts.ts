import { Component } from '@angular/core';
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
