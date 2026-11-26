import { Component } from '@angular/core';
import type { EpicRef } from '@wilco/contracts';
import { EpicTag } from '../ui/atoms/epic-tag';

/** The epic's tag (epics design, "The web: the tag") in its five colours, name shown and hidden, and a 49-character name cut inside a 120 px box; on the card surface the tag sits on. Invented data only (the prototype's Dispatch epics). */
@Component({
  selector: 'app-epic-parts',
  imports: [EpicTag],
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

    <h3 i18n>Epic tag with a 49-character name, cut inside a 120 px box</h3>
    <div class="cut"><app-epic-tag [epic]="long" /></div>
  `,
  styles: `
    :host {
      --cut-width: 120px;
      display: block;
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .tags,
    .cut {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12);
      margin: 0;
      padding: var(--space-16);
      list-style: none;
      border-radius: var(--radius-card);
      background: var(--card);
    }
    .cut {
      box-sizing: content-box;
      inline-size: var(--cut-width);
    }
  `,
})
export class EpicParts {
  protected readonly long: EpicRef = {
    key: 'DSP-180',
    title: 'Driver app works offline in tunnels and car parks',
    color: 'violet',
  };
  protected readonly epics: EpicRef[] = [
    { key: 'DSP-188', title: 'Stop sheet redesign', color: 'indigo' },
    this.long,
    { key: 'DSP-193', title: 'Billing export', color: 'plum' },
    { key: 'DSP-205', title: 'Depot floor scanners', color: 'olive' },
    { key: 'DSP-212', title: 'Depot handover', color: 'moss' },
  ];
}
