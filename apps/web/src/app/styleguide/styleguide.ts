import { Component, inject } from '@angular/core';
import type { Priority, Size } from '@wilco/contracts';
import { ThemeService, themeOptions } from '../theme/theme.service';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';

/** Every part in every state, light and dark, for development and the styleguide e2e checks. Invented data only. */
@Component({
  selector: 'app-styleguide',
  imports: [Face, IssueKey, PriorityGlyph, SizeChip, StatusGlyph, TypeIcon],
  templateUrl: './styleguide.html',
  // The production build is checked for this class: it must exist only in the styleguide's chunk.
  host: { class: 'wl-styleguide' },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-32);
      padding: var(--page-pad-top) var(--gutter) var(--page-pad-bottom);
    }
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-page);
      line-height: var(--lh-display-page);
      font-weight: var(--fw-display);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lead);
      font-weight: var(--fw-semibold);
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    fieldset {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin-block-end: var(--space-8);
      font-weight: var(--fw-semibold);
    }
    label,
    li {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
})
export class Styleguide {
  protected readonly theme = inject(ThemeService);
  protected readonly themes = themeOptions();
  protected readonly statuses = [
    { color: 'st-todo', name: $localize`To do` },
    { color: 'st-reopened', name: $localize`Reopened` },
    { color: 'st-progress', name: $localize`In progress` },
    { color: 'st-review', name: $localize`Code review` },
    { color: 'st-readyqa', name: $localize`Ready for QA` },
    { color: 'st-inqa', name: $localize`In QA` },
    { color: 'st-done', name: $localize`Done` },
    { color: 'st-closed', name: $localize`Closed` },
    { color: 'st-unknown', name: $localize`An unknown palette token` },
  ];
  protected readonly types = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
    { icon: 'story', name: $localize`Story` },
  ];
  protected readonly priorities: readonly { value: Priority; name: string }[] = [
    { value: 'highest', name: $localize`Highest` },
    { value: 'high', name: $localize`High` },
    { value: 'medium', name: $localize`Medium` },
    { value: 'low', name: $localize`Low` },
    { value: 'lowest', name: $localize`Lowest` },
  ];
  protected readonly sizes: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];
  protected readonly keys = ['FLT-449', 'FLEETOPS10-1234'];
  /** Ids chosen so that each picks one of the four drawings, in order. */
  protected readonly people = [
    { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Tom R.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Piotr', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Jan S.', image: null },
  ];
}
