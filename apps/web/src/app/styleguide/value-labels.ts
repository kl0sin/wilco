import { Component } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { Face } from '../ui/atoms/face';
import { PersonLabel } from '../ui/atoms/person-label';
import { PRIORITY_NAMES, PriorityLabel } from '../ui/atoms/priority-label';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeLabel } from '../ui/atoms/type-label';

/** The value labels in every value and empty (issue-c-rail frames 01 and 03) in a narrow column, so long names show their ellipsis, and the sixteen face looks (frame 09). Invented data only. */
@Component({
  selector: 'app-value-labels',
  imports: [Chip, Face, PersonLabel, PriorityLabel, StatusLabel, TypeLabel],
  template: `
    <h3 i18n>Person label, Unassigned last</h3>
    <ul>
      @for (person of people; track $index) {
        <li><app-person-label [person]="person" [size]="22" /></li>
      }
    </ul>

    <h3 i18n>Status label, all eight colours</h3>
    <ul>
      @for (status of statuses; track status.color) {
        <li><app-status-label [status]="status" /></li>
      }
    </ul>

    <h3 i18n>Type label</h3>
    <ul>
      @for (type of types; track type.icon) {
        <li><app-type-label [type]="type" /></li>
      }
    </ul>

    <h3 i18n>Priority label, all five, and a value it does not know</h3>
    <ul>
      @for (priority of priorities; track priority) {
        <li><app-priority-label [priority]="priority" /></li>
      }
    </ul>

    <h3 i18n>Label chips: a 50-character label ends in an ellipsis, its whole text kept</h3>
    <ul>
      @for (label of labels; track label) {
        <li>
          <app-chip tone="label" [title]="label">{{ label }}</app-chip>
        </li>
      }
    </ul>

    <h3 i18n>Face, the sixteen looks: drawing by row, tone by column</h3>
    <ul class="looks">
      @for (person of looks; track person.id) {
        <li><app-face [person]="person" [size]="28" /></li>
      }
    </ul>
  `,
  styles: `
    :host {
      --value-labels-width: 220px;
      display: block;
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    ul {
      display: grid;
      gap: var(--space-8);
      inline-size: var(--value-labels-width);
      max-inline-size: 100%;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    li {
      display: flex;
      min-inline-size: 0;
    }
    .looks {
      grid-template-columns: repeat(4, max-content);
      gap: var(--space-12);
    }
  `,
})
export class ValueLabels {
  /** The four invented people with the ids the fixtures give them (four looks), a long name and nobody. */
  protected readonly people: readonly (PersonRef | null)[] = [
    { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Tom R.', image: null },
    {
      id: '019aa0c0-0000-7000-8000-000000000005',
      name: 'Jan S. – test account for the maintenance crew and the central warehouse staff',
      image: null,
    },
    null,
  ];
  protected readonly statuses = [
    { color: 'st-todo', name: $localize`To do` },
    { color: 'st-reopened', name: $localize`Reopened` },
    { color: 'st-progress', name: $localize`In progress` },
    { color: 'st-review', name: $localize`Code review` },
    { color: 'st-readyqa', name: $localize`Ready for QA` },
    { color: 'st-inqa', name: $localize`In QA` },
    { color: 'st-done', name: $localize`Done` },
    { color: 'st-closed', name: $localize`Closed` },
  ];
  protected readonly types = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
  ];
  protected readonly priorities = [...Object.keys(PRIORITY_NAMES), 'urgent'];
  protected readonly labels = [
    'auth',
    'periodic tachograph inspection and tractor licence',
    'Rechnungsprüfung',
  ];
  /** Ids chosen so that each picks one of the sixteen looks: drawing 1 to 4 by row, tone 1 to 4 by column. */
  protected readonly looks: readonly PersonRef[] = [
    ['1000', '1035', '1008', '1004'],
    ['1018', '1007', '1003', '1029'],
    ['1006', '1002', '1028', '1019'],
    ['1001', '1034', '1009', '1005'],
  ].flatMap((row, drawing) =>
    row.map((end, tone) => ({
      id: `019aa0c0-0000-7000-8000-00000000${end}`,
      name: $localize`Drawing ${drawing + 1}:drawing:, tone ${tone + 1}:tone:`,
      image: null,
    })),
  );
}
