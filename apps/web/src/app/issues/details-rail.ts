import { CdkMenu, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { DatePipe } from '@angular/common';
import { Component, computed, input, output, viewChild } from '@angular/core';
import type {
  Issue,
  PersonRef,
  Priority,
  ProjectDetail,
  Size,
  UpdateIssue,
} from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { LabelsProperty } from './labels-property';
import { PRIORITY_NAMES } from '../ui/atoms/priority-label';

const UNASSIGNED = $localize`Unassigned`;
const NONE = $localize`None`;
const PRIORITIES: readonly Priority[] = ['highest', 'high', 'medium', 'low', 'lowest'];
const SIZES: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];

/** The issue's Details: each field with its value, and for a person who may change the issue a menu per value and the Labels field. Emits each change; the page saves it. */
@Component({
  selector: 'app-details-rail',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItemRadio,
    DatePipe,
    ButtonDirective,
    Face,
    PriorityGlyph,
    SizeChip,
    StatusGlyph,
    TypeIcon,
    LabelsProperty,
  ],
  templateUrl: './details-rail.html',
  styles: `
    :host {
      display: contents;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
    .rail {
      padding: var(--space-16) var(--space-20) var(--space-18);
      border-radius: var(--radius-panel);
      background: var(--panel);
      box-shadow: var(--panel-shadow);
    }
    dl {
      display: grid;
      grid-template-columns: 96px minmax(0, 1fr);
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
    }
    dt,
    dd {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      min-height: var(--space-28);
      margin: 0;
    }
    dt {
      color: var(--text2);
    }
    /* A ghost button the height of the row, its text where a plain value would stand. */
    .value {
      --button-height: var(--control-sm);
      --button-pad: var(--space-6);
      min-inline-size: var(--space-24);
      margin-inline-start: calc(-1 * var(--space-6));
    }
  `,
})
export class DetailsRail {
  readonly issue = input.required<Issue>();
  readonly project = input.required<ProjectDetail | null>();
  /** Who the issue can be assigned to. */
  readonly people = input.required<readonly PersonRef[]>();
  readonly canUpdate = input(false);
  readonly labelsDraft = input<string | null>(null);
  readonly labelsError = input('');
  readonly changed = output<Omit<UpdateIssue, 'version'>>();
  readonly labelsTyped = output<string>();
  readonly labelsSave = output();
  readonly labelsCancel = output();
  protected readonly priorities = PRIORITIES;
  protected readonly priorityNames = PRIORITY_NAMES;
  protected readonly sizes = SIZES;
  protected readonly priorityName = computed(() => PRIORITY_NAMES[this.issue().priority] ?? '');
  /** The rail's buttons say which field they change, not only its value. */
  protected readonly names = computed(() => {
    const issue = this.issue();
    return {
      assignee: $localize`Assignee: ${issue.assignee?.name ?? UNASSIGNED}:value:`,
      type: $localize`Type: ${issue.type.name}:value:`,
      priority: $localize`Priority: ${this.priorityName()}:value:`,
      size: $localize`Size: ${issue.size ?? NONE}:value:`,
    };
  });
  private readonly labels = viewChild(LabelsProperty);

  focusLabels(): void {
    this.labels()?.focus();
  }
}
