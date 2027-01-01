import { Component } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { DetailsRail, narrowWindow } from '../issues/details-rail';
import { FLEET, PEOPLE, SPRINTS, fleetIssue } from '../issues/testing';
import { EpicTag } from '../ui/atoms/epic-tag';

/** The epic's tag (epics design, "The web: the tag") in its five colours, name shown and hidden, and a 49-character name wrapping inside a 120 px box; on the card surface the tag sits on. Then the Details rail with its Parent row, and an epic's rail with its Colour row (delivery 4). Invented data only (the prototype's Dispatch epics). */
@Component({
  selector: 'app-epic-parts',
  imports: [DetailsRail, EpicTag],
  template: `
    <h3 i18n>Epic tag, the five colours</h3>
    <ul class="tags">
      @for (epic of epics; track epic.key) {
        <li><app-epic-tag [epic]="epic" /></li>
      }
    </ul>

    <h3 i18n>Epic tag with its name hidden, as a row draws it</h3>
    <ul class="tags">
      @for (epic of epics; track epic.key) {
        <li><app-epic-tag [epic]="epic" name="hidden" /></li>
      }
    </ul>

    <h3 i18n>Epic tag with a 49-character name, wrapping inside a 120 px box</h3>
    <div class="tight"><app-epic-tag [epic]="long" /></div>

    <h3 i18n>
      Details rail with its Parent row: a 49-character epic, no epic, and read-only (epics design,
      the Parent row)
    </h3>
    <div class="rails">
      <app-details-rail
        [narrow]="narrow()"
        class="parent-long"
        [issue]="child"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
        [epics]="epics"
      />
      <app-details-rail
        [narrow]="narrow()"
        class="parent-none"
        [issue]="orphan"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
        [epics]="epics"
      />
      <app-details-rail
        [narrow]="narrow()"
        class="parent-read"
        [issue]="child"
        [project]="project"
        [people]="people"
      />
    </div>

    <h3 i18n>
      Details rail of an epic with its Colour row: for a project Admin, and read-only (epics design,
      the epic page)
    </h3>
    <div class="rails">
      <app-details-rail
        [narrow]="narrow()"
        class="colour-admin"
        [issue]="epic"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
      />
      <app-details-rail
        [narrow]="narrow()"
        class="colour-read"
        [issue]="epic"
        [project]="memberProject"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
      />
    </div>
  `,
  styles: `
    :host {
      --tight-width: 120px;
      display: block;
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .tags,
    .tight {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12);
      margin: 0;
      padding: var(--space-16);
      list-style: none;
      border-radius: var(--radius-card);
      background: var(--card);
    }
    .tight {
      box-sizing: content-box;
      inline-size: var(--tight-width);
    }
    .rails {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
    }
    .rails app-details-rail {
      inline-size: min(100%, var(--rail-width));
    }
  `,
})
export class EpicParts {
  /** The rails close under 640 as the issue page's does. */
  protected readonly narrow = narrowWindow();
  protected readonly long: EpicRef = {
    key: 'DSP-180',
    title: 'Driver app works offline in tunnels and car parks',
    color: 'violet',
  };
  protected readonly project = FLEET;
  protected readonly sprints = SPRINTS;
  protected readonly people = [PEOPLE.anna, PEOPLE.piotr];
  protected readonly child = fleetIssue({
    parent: this.long,
    sprint: { number: 14, name: 'Sprint 14' },
  });
  protected readonly orphan = fleetIssue({ key: 'FLT-450' });
  /** The long epic itself, violet, with no size (so no Size row) and in no sprint. */
  protected readonly epic = fleetIssue({
    key: 'FLT-180',
    title: this.long.title,
    type: FLEET.types.find((each) => each.level === 'epic')!,
    epicColor: 'violet',
    size: null,
    children: { todo: 3, inProgress: 2, done: 5 },
  });
  /** A Member reads the colour; only an Admin changes it. */
  protected readonly memberProject = { ...FLEET, role: 'Member' as const };
  protected readonly epics: EpicRef[] = [
    { key: 'DSP-188', title: 'Stop sheet redesign', color: 'indigo' },
    this.long,
    { key: 'DSP-193', title: 'Billing export', color: 'plum' },
    { key: 'DSP-205', title: 'Depot floor scanners', color: 'olive' },
    { key: 'DSP-212', title: 'Depot handover', color: 'moss' },
  ];
}
