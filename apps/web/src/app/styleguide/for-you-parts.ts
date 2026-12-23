import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYou, ForYouComing, ForYouItem } from '@wilco/contracts';
import { ComingStrip } from '../for-you/coming-strip';
import { ForYouDesk } from '../for-you/for-you-desk';
import {
  FY_ANNA,
  FY_COMING,
  FY_FOLLOW,
  FY_JAN,
  FY_MAJA,
  FY_NEEDS,
  FY_NOW,
  FY_PIOTR,
  FY_REPLY_DUE,
  FY_WORK,
  fyAct,
  fyAt,
  fyItem,
  fyMonday,
  fyWork,
} from '../for-you/testing';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Icon } from '../ui/atoms/icon';
import { NOW } from '../ui/format/now';

const WAITING = '019aa0c0-0000-7000-8000-0000000007c9';

const MONDAY_NINE = fyAt(25, 9, 0);

/** Anna K.'s Monday on the desk: every group; a mention waiting with Nothing to answer; a Needs-you row with its fact line; an idea with its place, and one whose stage wraps to two lines; a request due soon and one late; Review Focus 4's long title, company and fact line; Done lately and Moved quiet. */
const DESK: ForYou = fyMonday({
  needs: [
    {
      ...fyItem(
        'DSP-221',
        'Retry queue stalls after 200 photos',
        [fyAct('mentioned', FY_PIOTR, fyAt(30, 8, 52))],
        { opened: true, waits: { since: fyAt(30, 8, 52), by: FY_PIOTR, commentId: WAITING } },
      ),
      quote: {
        commentId: WAITING,
        text: 'can you check whether the lock is released on the tablets too? I can only test on phones.',
      },
    },
    ...FY_NEEDS,
    fyItem(
      'IDEA-15',
      'Drivers swap shifts in the app',
      [fyAct('assigned_you', FY_PIOTR, fyAt(27, 18, 20))],
      { status: 'fresh' },
    ),
    fyItem(
      'DSP-1215',
      'Audit trail for manual ETA overrides',
      [fyAct('created_assigned_you', FY_PIOTR, fyAt(27, 18, 5))],
      {
        status: 'todo',
        plan: { sprint: 'Sprint 2', release: '1.2' },
        stands: {
          kind: 'blocked',
          blocker: { key: 'DSP-207', status: 'In progress', assignee: FY_JAN },
          more: false,
        },
      },
    ),
  ],
  work: {
    ...FY_WORK,
    progress: [
      ...FY_WORK.progress,
      fyWork('DSP-1243', 'Proof of delivery photos arrive rotated', MONDAY_NINE, {
        request: {
          ...FY_REPLY_DUE,
          clock: { kind: 'due', target: 'reply', at: fyAt(30, 8, 0), soonAt: fyAt(30, 7, 0) },
        },
      }),
    ],
    blocked: [
      ...FY_WORK.blocked,
      fyWork(
        'DSP-1240',
        'Route sheet export leaves out the last stop when a driver swaps vans at the depot and the dispatcher reprints it later',
        MONDAY_NINE,
        {
          status: 'todo',
          request: { ...FY_REPLY_DUE, company: 'Northwind Logistics and Freight Forwarding' },
          stands: {
            kind: 'blocked',
            blocker: {
              key: 'DSP-1234',
              status: 'Waiting for parts from the depot',
              assignee: FY_MAJA,
            },
            more: false,
          },
        },
      ),
    ],
  },
  follow: FY_FOLLOW,
});

/** What is coming on Anna K.'s Monday, with a sprint on its last day and a release whose target passed. */
const COMING: ForYouComing = {
  ...FY_COMING,
  sprints: [
    ...FY_COMING.sprints,
    {
      project: { key: 'DPF', name: 'Depot floor' },
      name: 'Week 48',
      startDate: '2026-11-23',
      endDate: '2026-11-30',
      today: '2026-11-30',
    },
  ],
  releases: [
    ...FY_COMING.releases,
    {
      project: { key: 'DPF', name: 'Depot floor' },
      name: '2.4',
      target: '2026-11-27',
      beforeSprint: null,
      mine: [{ key: 'DPF-6' }],
      more: false,
    },
  ],
};

/** For you's desk (2026-12-21 For you home design, "The desk"), on Anna K.'s Monday: the whole sheet, beside the docked pane at 1920 (860 px: the plan under the title), at 760 px (a tablet: the narrowest columns) and on a phone (390 px: stacked, the strip under Needs you); then the sidebar's row with and without the mark, folded to icons and as the slim top line's button, drawn with the shell's own classes (shell.css). Invented data only. */
@Component({
  selector: 'app-for-you-parts',
  imports: [ForYouDesk, ChangedMark, Icon, RouterLink],
  providers: [{ provide: NOW, useValue: () => FY_NOW }],
  template: `
    <h3 i18n>The desk on the whole sheet</h3>
    <div class="frame whole">
      <app-for-you-desk
        [read]="desk"
        [me]="me"
        [placeOf]="placeOf"
        [showAll]="showAll()"
        (showAllNext)="showAll.set(true)"
      />
    </div>

    <h3 i18n>Beside the docked pane: the plan under the title</h3>
    <div class="frame beside">
      <app-for-you-desk [read]="desk" [me]="me" [placeOf]="placeOf" />
    </div>

    <h3 i18n>At 760 px, a tablet: the plan under the title, Where it stands kept wide</h3>
    <div class="frame fold">
      <app-for-you-desk [read]="desk" [me]="me" [placeOf]="placeOf" />
    </div>

    <h3 i18n>On a phone: each row stacked, the strip under Needs you</h3>
    <div class="frame phone">
      <app-for-you-desk [read]="desk" [me]="me" [placeOf]="placeOf" [narrow]="true" />
    </div>

    <h3 i18n>
      The sidebar's row: with the mark, without it, folded to icons, and the slim top line
    </h3>
    <div class="side-samples">
      <div class="wl-nav sample-open">
        @for (marked of [true, false]; track marked) {
          <a class="wl-nav-link wl-you-link" routerLink="/styleguide" [attr.data-tip]="label"
            ><span class="wl-box"><app-icon name="for-you" [size]="16" /></span
            ><span class="wl-nav-label">{{ label }}</span
            ><span class="wl-end">
              @if (marked) {
                <app-changed-mark size="line" [label]="newLabel" />
              }
            </span>
          </a>
        }
      </div>
      <div class="wl-collapsed sample-folded">
        <a class="wl-nav-link wl-you-link" routerLink="/styleguide" [attr.data-tip]="label"
          ><span class="wl-box"
            ><app-icon name="for-you" [size]="16" /><span class="wl-dot"
              ><app-changed-mark size="line" [label]="newLabel" /></span></span
          ><span class="wl-nav-label">{{ label }}</span></a
        >
      </div>
      <div class="sample-slim">
        <a class="wl-icon-button wl-you-slim" routerLink="/styleguide"
          ><app-icon name="for-you" [size]="16" /><span class="tw:sr-only">{{ label }}</span>
          <app-changed-mark size="line" [label]="newLabel" />
        </a>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .frame {
      --sample-beside: 860px;
      --sample-fold: 760px;
      --sample-phone: 390px;
      margin-block-end: var(--space-24);
    }
    .beside {
      max-inline-size: var(--sample-beside);
    }
    .fold {
      max-inline-size: var(--sample-fold);
    }
    .phone {
      max-inline-size: var(--sample-phone);
    }
    .side-samples {
      --sample-side: 248px;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-24);
      padding: var(--space-12);
      border-radius: var(--radius-card);
      background: var(--rail);
    }
    .sample-open {
      inline-size: var(--sample-side);
    }
    .sample-folded {
      inline-size: var(--sidebar-box);
      overflow: hidden;
    }
  `,
})
export class ForYouParts {
  protected readonly me = FY_ANNA.id;
  protected readonly label = $localize`For you`;
  protected readonly newLabel = $localize`Something new for you`;
  protected readonly desk = DESK;
  protected readonly showAll = signal(false);
  /** An idea's place as the page says it with two Ideas readable (session/ideas-places.ts, not imported: it reaches the session's store). */
  protected readonly placeOf = (item: ForYouItem): string | null =>
    item.issue.kind === 'idea' ? $localize`in the organisation's ideas` : null;
}

/** The strip of what is coming (2026-12-21 For you home design, "The strip"): a sprint mid-way, one beginning today, one on its last day; a release due Thursday before the sprint ends with four keys, one whose target passed; a request's reply late and one due soon; then on a phone, two facts a line. Invented data only. */
@Component({
  selector: 'app-for-you-strip-parts',
  imports: [ComingStrip],
  providers: [{ provide: NOW, useValue: () => FY_NOW }],
  template: `
    <h3 i18n>On the sheet</h3>
    <app-coming-strip class="wide" [coming]="coming" />
    <h3 i18n>On a phone</h3>
    <div class="phone"><app-coming-strip [coming]="coming" [narrow]="true" /></div>
  `,
  styles: `
    :host {
      display: block;
    }
    .wide {
      margin-block-end: var(--space-24);
    }
    .phone {
      --sample-phone: 358px;
      max-inline-size: var(--sample-phone);
    }
  `,
})
export class ForYouStripParts {
  protected readonly coming = COMING;
}
