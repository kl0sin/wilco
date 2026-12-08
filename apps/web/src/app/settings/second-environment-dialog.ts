import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CodeRelease } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { DialogCard } from '../ui/molecules/confirm-dialog';

/** What the dialog says: the new environment's name, the one releases would be cut from, and the next release's Done issues whose code is not there (none when the release could not be read). */
export interface SecondEnvironmentAsk {
  project: string;
  projectName: string;
  name: string;
  cutFrom: string;
  release: string | null;
  issues: readonly CodeRelease['issues'][number][];
}

/**
 * Adding the project's second environment (github-polish prototype, 6a option B "Confirm, with what it means"): "Add production?", what changes in two sentences, then the next release's Done issues whose code is not on staging, listed as the Cut dialog lists them, and "To ship them by Done, ship 1.1 first." with "Open 1.1". Cancel has first focus; "Add production" is in ink, never orange. It never blocks: the action always adds.
 */
@Component({
  selector: 'app-second-environment-dialog',
  imports: [ButtonDirective, DialogCard, IssueKey, LinkDirective, RouterLink, StatusGlyph],
  template: `
    <app-dialog-card [heading]="heading">
      <ng-container i18n
        >{{ data.projectName }} then releases by environments. A release is cut from
        {{ data.cutFrom }} and ships when {{ data.name }} gets it.</ng-container
      >
      @if (data.issues.length && data.release) {
        <div cardExtra>
          <p i18n>
            These issues in {{ data.release }} are Done, but their code is not on
            {{ data.cutFrom }}. They go out only once it is:
          </p>
          <ul class="rows">
            @for (issue of data.issues; track issue.key) {
              <li>
                <app-status-glyph [color]="issue.status.color" /><app-issue-key
                  [key]="issue.key"
                /><span class="title">{{ issue.title }}</span>
              </li>
            }
          </ul>
          <p class="note">
            <ng-container i18n>To ship them by Done, ship {{ data.release }} first.</ng-container
            >&ngsp;<a
              appLink
              [routerLink]="['/projects', data.project, 'releases', data.release]"
              (click)="ref.close(false)"
              i18n
              >Open {{ data.release }}</a
            >
          </p>
        </div>
      }
      <button type="button" cardAction appButton data-autofocus (click)="ref.close(false)" i18n>
        Cancel
      </button>
      <button type="button" cardAction appButton="ink" (click)="ref.close(true)" i18n>
        Add {{ data.name }}
      </button>
    </app-dialog-card>
  `,
  styles: `
    p {
      margin: var(--space-10) 0 0;
      line-height: var(--lh-long);
      color: var(--text2);
      overflow-wrap: anywhere;
    }
    /* The rows as the Cut dialog draws them. */
    .rows {
      margin: var(--space-8) 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: var(--space-14) var(--space-72) minmax(0, 1fr);
      column-gap: var(--space-10);
      align-items: center;
      min-block-size: var(--control-lg);
      box-shadow: var(--divider);
    }
    li:first-child {
      box-shadow: none;
    }
    .title {
      color: var(--text);
      font-weight: var(--fw-medium);
      overflow-wrap: anywhere;
    }
    .note {
      margin-block-start: var(--space-12);
    }
    .note a {
      font-weight: var(--fw-semibold);
    }
    @media (width < 640px) {
      li {
        grid-template-columns: var(--space-14) var(--space-56) minmax(0, 1fr);
      }
    }
  `,
})
export class SecondEnvironmentDialog {
  protected readonly data = inject<SecondEnvironmentAsk>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly heading = $localize`Add ${this.data.name}:name:?`;
}
