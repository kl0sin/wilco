import { Component, input, output, viewChild } from '@angular/core';
import type { Issue, Status } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { TypeIcon } from '../ui/atoms/type-icon';
import { IssueTitle } from './issue-title';
import { StatusControl } from './status-control';

/** The top of the issue page: type and key, the title, the status and who the issue is assigned to. Sends nothing itself. */
@Component({
  selector: 'app-issue-header',
  imports: [Face, IssueKey, TypeIcon, IssueTitle, StatusControl],
  template: `
    <div class="keyline">
      <app-type-icon [icon]="issue().type.icon" [name]="issue().type.name" />
      <app-issue-key [key]="issue().key" />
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
      <span class="quiet" i18n>Assigned to</span>&ngsp;
      @if (issue().assignee; as assignee) {
        <app-face [person]="assignee" [size]="22" />{{ assignee.name }}
      } @else {
        <span i18n>Unassigned</span>
      }
    </div>
  `,
  styles: `
    :host {
      display: contents;
    }
    .keyline,
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
    }
    .quiet {
      color: var(--text3);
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

  focusStatus(): void {
    this.status().focus();
  }
}
