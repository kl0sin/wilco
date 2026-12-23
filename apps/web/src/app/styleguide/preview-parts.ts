import { Component } from '@angular/core';
import { CODE_BRANCH_PREFIX_DEFAULT, branchName, type Status } from '@wilco/contracts';
import type { IdeaShape } from '../issues/idea-skeleton-head';
import { IssueHeader, type HeaderIssue } from '../issues/issue-header';
import { IssueSkeleton } from '../issues/issue-skeleton';
import { PreviewHead } from '../issues/preview-head';
import { FLEET, fleetIssue } from '../issues/testing';
import { PageState } from '../ui/molecules/page-state';

const live = fleetIssue({
  key: 'FLT-221',
  title: 'Retry queue stalls after 200 photos',
  status: FLEET.statuses[1]!,
});
/** The same issue as a row's seed draws it (issue preview design, call 34): what the row knows, with the moves from its status. */
const seeded: HeaderIssue = { ...live, delivers: null, children: null };
const next: Status = FLEET.statuses[2]!;
/** "Copy branch name", as the issue page names it from the seed and from the issue alike. */
const branch = branchName(CODE_BRANCH_PREFIX_DEFAULT, live.key, live.title);
/** An idea as its row on the Ideas list says it before the read (`ideaShapeOf`): its share moving, its latest update with a sentence. */
const idea: IdeaShape = {
  share: 'line',
  last: 'sentence',
  words: {
    stage: 'Exploring',
    title: 'Drivers pick their own Saturday slots at Depot floor',
    pitch: 'The depot stops calling round every Friday to fill the weekend.',
    say: 'Two depots tried it this week, and both filled every slot.',
  },
};

/** The issue preview's head and states (issue preview design, "The pane", "States"): the pane's head with the walk hint, Open and its ↵ cap, More for the preview and Close; the missing state's head without Open. Then the states in a frame of the pane's 420 and in a wide one (the board's modal at a 1440 window, about 1120): the header drawn from a seed, held, above the live header in the same boxes, the body's skeleton, the whole skeleton with its head (an issue's; in the pane also an idea's as its row on the Ideas list says it, since an idea never opens in the board's modal: an Ideas has no board), and the page's missing and failed states. The skeletons stand on the issue page's grid, as the app draws them. Invented data only. */
@Component({
  selector: 'app-preview-parts',
  imports: [PreviewHead, IssueHeader, IssueSkeleton, PageState],
  template: `
    <h3 i18n>Preview: the head of the pane</h3>
    <div class="strip" [attr.data-head]="'pane'">
      <app-preview-head [key]="'DSP-221'" [walk]="true" />
    </div>
    <h3 i18n>Preview: the head of the board's modal</h3>
    <div class="strip" [attr.data-head]="'modal'">
      <app-preview-head [key]="'DSP-221'" [walk]="true" [lanes]="true" />
    </div>
    <h3 i18n>Preview: the head of an idea on the Ideas list</h3>
    <div class="strip" [attr.data-head]="'idea'">
      <app-preview-head [key]="'IDEA-3'" [walk]="true" [idea]="true" />
    </div>
    <h3 i18n>Preview: the head of an issue not found</h3>
    <div class="strip" [attr.data-head]="'missing'">
      <app-preview-head [key]="'DSP-999'" [open]="false" />
    </div>
    <h3 i18n>Preview: the states</h3>
    @for (frame of frames; track frame) {
      <div class="frame" [class.wide]="frame === 'wide'" [attr.data-frame]="frame">
        <div class="state" [attr.data-state]="'seeded'">
          <app-issue-header
            [issue]="seeded"
            [held]="true"
            [statuses]="statuses"
            [canUpdate]="true"
            [canMove]="true"
            [canCopy]="true"
            [next]="next"
            [level]="2"
            [branchName]="branch"
          />
        </div>
        <div class="state" [attr.data-state]="'live'">
          <app-issue-header
            [issue]="live"
            [statuses]="statuses"
            [canUpdate]="true"
            [canMove]="true"
            [canCopy]="true"
            [next]="next"
            [level]="2"
            [branchName]="branch"
          />
        </div>
        <div class="state skeleton body-only" [attr.data-state]="'skeleton'" aria-hidden="true">
          <app-issue-skeleton [part]="'body'" [framed]="true" />
        </div>
        <div class="state skeleton" [attr.data-state]="'skeleton-issue'" aria-hidden="true">
          <app-issue-skeleton [framed]="true" />
        </div>
        @if (frame === 'pane') {
          <div class="state skeleton" [attr.data-state]="'skeleton-idea'" aria-hidden="true">
            <app-issue-skeleton [framed]="true" [idea]="idea" />
          </div>
        }
        <app-page-state
          [attr.data-state]="'missing'"
          kind="missing"
          heading="Issue not found"
          i18n-heading
          [level]="2"
          message="There is no issue with this key, or you cannot see it."
          i18n-message
        />
        <app-page-state
          [attr.data-state]="'failed'"
          kind="failed"
          look="framed"
          message="The issue could not be loaded."
          i18n-message
        />
      </div>
    }
  `,
  styles: `
    .strip {
      inline-size: min(100%, calc(var(--side-panel) + var(--space-40)));
      margin-block-end: var(--space-24);
      background: var(--canvas);
    }
    /* The pane's surface and padding (20/20/32) as a sheet container, as the frames are; the wide one as the board's modal stands at a 1440 window. */
    .frame {
      container: sheet frame / inline-size;
      box-sizing: border-box;
      inline-size: min(100%, calc(var(--side-panel) + var(--space-40)));
      margin-block-end: var(--space-24);
      padding: var(--space-20) var(--space-20) var(--space-32);
      background: var(--canvas);
    }
    .frame.wide {
      inline-size: min(100%, calc(var(--side-panel) * 3 - var(--space-20)));
    }
    .frame > * + * {
      margin-block-start: var(--space-28);
    }
    /* The pane's body sets the missing title to the section size, as a page under 640 does (issue-preview.ts). */
    .frame:not(.wide) {
      --page-title-size: var(--fs-display-section);
      --page-title-line: var(--lh-display-section);
    }
    /* The issue page's grid (issue-work.ts, .layout), on which the skeleton's parts take their areas: Details beside the head and the body from 960 px of sheet, in one column under it. */
    .skeleton {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
      grid-template-rows: auto 1fr;
      grid-template-areas:
        'head rail'
        'body rail';
      gap: var(--space-28) var(--space-32);
      align-items: start;
    }
    /* The body's skeleton alone: in the app the header drawn from a seed stands above the body. */
    .skeleton.body-only {
      grid-template-rows: none;
      grid-template-areas: 'body rail';
    }
    @container sheet (width < 960px) {
      .skeleton {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: none;
        grid-template-areas: 'head' 'rail' 'body';
        row-gap: var(--space-24);
      }
      .skeleton.body-only {
        grid-template-areas: 'rail' 'body';
      }
    }
  `,
})
export class PreviewParts {
  protected readonly frames = ['pane', 'wide'] as const;
  protected readonly live = live;
  protected readonly seeded = seeded;
  protected readonly next = next;
  protected readonly branch = branch;
  protected readonly idea = idea;
  protected readonly statuses = FLEET.statuses;
}
