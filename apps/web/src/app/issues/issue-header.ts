import { Component, input, output, viewChild } from '@angular/core';
import type { Issue, Status } from '@wilco/contracts';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { TypeIcon } from '../ui/atoms/type-icon';
import { IssueTitle } from './issue-title';
import { StatusControl } from './status-control';

/** The top of the issue page (issue-c frames 01 and 08): the key line (type icon, key at `sm`), the title 10 under it, and 16 under the title the status pill and who the issue is assigned to, as text (not a control: the rail's Assignee is the control). At 390 "Assigned to" takes its own line. Sends nothing itself. */
@Component({
  selector: 'app-issue-header',
  imports: [IssueKey, PersonLabel, TypeIcon, IssueTitle, StatusControl],
  template: `
    <div class="keyline">
      <app-type-icon [icon]="issue().type.icon" [name]="issue().type.name" />
      <app-issue-key [key]="issue().key" size="sm" />
    </div>
    <app-issue-title
      [title]="issue().title"
      [canEdit]="canUpdate()"
      [editing]="editingTitle()"
      [draft]="titleDraft()"
      (edit)="editTitle.emit()"
      (save)="saveTitle.emit($event)"
      (closeEditor)="closeTitle.emit($event)"
    />
    <div class="row">
      <app-status-control
        [status]="issue().status"
        [transitions]="issue().transitions"
        [statuses]="statuses()"
        [canMove]="canMove()"
        (picked)="startMove.emit($event)"
      />
      <span class="assigned"
        ><span i18n>Assigned to</span>&ngsp;<span class="who" [class.nobody]="!issue().assignee"
          ><app-person-label [person]="issue().assignee" [size]="22" /></span
      ></span>
    </div>
  `,
  styles: `
    :host {
      --keyline-height: 20px;
      display: block;
      min-inline-size: 0;
    }
    .keyline {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--keyline-height);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-12);
      margin-block-start: var(--space-16);
    }
    .assigned {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
      min-inline-size: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .who {
      display: inline-flex;
      min-inline-size: 0;
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .who.nobody {
      font-weight: var(--fw-medium);
    }
    /* Under 640 "Assigned to" has its own line, and a long name wraps there instead of ending in an ellipsis (design system 9). */
    @media (width < 640px) {
      .assigned {
        flex-basis: 100%;
      }
      .who {
        --value-label-white-space: normal;
      }
    }
  `,
})
export class IssueHeader {
  readonly issue = input.required<Issue>();
  readonly canUpdate = input(false);
  readonly canMove = input(false);
  readonly statuses = input.required<readonly Status[]>();
  readonly editingTitle = input(false);
  readonly titleDraft = input('');
  readonly editTitle = output();
  readonly saveTitle = output<{ typed: string; back: boolean }>();
  readonly closeTitle = output<{ back: boolean }>();
  readonly startMove = output<Status>();
  private readonly title = viewChild.required(IssueTitle);
  private readonly status = viewChild.required(StatusControl);

  focusTitle(): void {
    this.title().focus();
  }

  focusTitleField(): void {
    this.title().focusField();
  }

  focusStatus(): boolean {
    return this.status().focus();
  }
}
