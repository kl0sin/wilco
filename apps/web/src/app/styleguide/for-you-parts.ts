import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYouItem } from '@wilco/contracts';
import { ForYouRow } from '../for-you/for-you-row';
import {
  FY_ANNA,
  FY_FOLLOW,
  FY_JAN,
  FY_NEEDS,
  FY_NOW,
  FY_PIOTR,
  FY_TOM,
  fyAct,
  fyAt,
  fyItem,
} from '../for-you/testing';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Icon } from '../ui/atoms/icon';
import { NOW } from '../ui/format/now';

const WAITING = '019aa0c0-0000-7000-8000-0000000007c9';
const key = (wanted: string) =>
  [...FY_NEEDS, ...FY_FOLLOW].find((item) => item.issue.key === wanted) as ForYouItem;

/** For you's parts (For you design, "The page" and "The mark on the sidebar's row"), on Anna K.'s Monday: the row new, opened, waiting on an answer with Nothing to answer, an idea, a visible delivery, the person's own token over MCP, a long title and reason, in the page's card and in a 390 px list; then the sidebar's row with and without the mark, folded to icons and as the slim top line's button, drawn with the shell's own classes (shell.css). Invented data only. */
@Component({
  selector: 'app-for-you-parts',
  imports: [ForYouRow, ChangedMark, Icon, RouterLink],
  providers: [{ provide: NOW, useValue: () => FY_NOW }],
  template: `
    <h3 i18n>The rows, in the page's card</h3>
    <div class="wl-card list wide">
      <ul class="wl-list" aria-label="For you rows" i18n-aria-label>
        @for (item of rows; track item.issue.key) {
          <li appForYouRow [item]="item" [me]="me"></li>
        }
      </ul>
    </div>

    <h3 i18n>The rows in a 390 px list: the title on its own line, the key and time under it</h3>
    <div class="wl-card list narrow">
      <ul class="wl-list" aria-label="For you rows, narrow" i18n-aria-label>
        @for (item of rows; track item.issue.key) {
          <li appForYouRow [item]="item" [me]="me"></li>
        }
      </ul>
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
    .list {
      container: for-you-list / inline-size;
      margin-block-end: var(--space-24);
    }
    .narrow {
      --sample-narrow: 390px;
      max-inline-size: var(--sample-narrow);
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
  protected readonly rows: ForYouItem[] = [
    // Opened, and its mention still waits (rule (c)): "Waiting on your answer since …" with Nothing to answer.
    {
      ...fyItem(
        'DSP-221',
        'Retry queue stalls after 200 photos',
        [fyAct('mentioned', FY_PIOTR, fyAt(30, 8, 52))],
        {
          opened: true,
          waits: { since: fyAt(30, 8, 52), by: FY_PIOTR, commentId: WAITING },
        },
      ),
      quote: {
        commentId: WAITING,
        text: 'can you check whether the lock is released on the tablets too? I can only test on phones.',
      },
    },
    key('DSP-253'),
    key('DSP-266'),
    key('IDEA-3'),
    key('DPF-88'),
    fyItem('IDEA-7', 'Billing export for the depots', [
      fyAct('delivered', FY_JAN, fyAt(27, 8, 15), { delivery: { key: 'DPF-140' } }),
    ]),
    fyItem(
      'DSP-2148',
      'Proof-of-delivery photos queue offline and upload in the order they were taken when the van is back in range, even after a restart of the tablet',
      [
        fyAct('moved', FY_PIOTR, fyAt(30, 8, 2), { status: 'Review' }),
        fyAct('changed', FY_PIOTR, fyAt(30, 8, 3), { field: 'priority', value: 'high' }),
        fyAct('commented', FY_TOM, fyAt(30, 8, 40)),
      ],
      {
        status: 'review',
        quote:
          'Ready for your eyes: the queue survives a restart now, and the photos go up in the order they were taken. If it reads well, send it to QA; the Riverside depot has the oldest tablets, so test there first.',
      },
    ),
  ];
}
