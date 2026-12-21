import { Component } from '@angular/core';
import type { PortalMessage } from '@wilco/contracts';
import { AuthFrame } from '../support/auth-frame';
import { MessageEntry, PortalFiles, type PortalFileLine } from '../support/message-entry';
import { PortalHeader } from '../support/portal-header';
import { PreviewBar } from '../support/preview-bar';
import { ProductCard } from '../support/product-card';
import { ReplyBox } from '../support/reply-box';
import { RequestList } from '../support/request-list';
import { StateWords } from '../support/state-words';
import { EIGHT, LENA_ME, PREVIEW_ME, PRODUCTS, REQUEST_14, ROWS } from '../support/testing';

/** A picture the styleguide can show without the API: a scanner on a desk, drawn plainly. */
const PHOTO =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="192"><rect width="256" height="192" fill="lightsteelblue"/><rect y="128" width="256" height="64" fill="tan"/><rect x="56" y="78" width="144" height="72" rx="10" fill="dimgray"/><rect x="72" y="92" width="80" height="28" rx="4" fill="palegreen"/><circle cx="178" cy="132" r="7" fill="gainsboro"/></svg>',
  );
/** Messages with files: a customer's with two pictures and a PDF, a team member's with a PDF and a CSV. */
const WITH_FILES: readonly PortalMessage[] = [
  {
    id: '019aa0c0-0000-7000-8000-00000000f201',
    by: { name: 'Lena P.', image: null, team: false, you: true },
    at: '2026-12-15T07:40:00.000Z',
    text: 'The scanner at bay 3 shows this since the update. The route sheet it printed is attached.',
    files: [
      {
        id: '019aa0c0-0000-7000-8000-0000000f0201',
        name: 'scanner-bay-3.jpg',
        kind: 'jpeg',
        size: 245_760,
      },
      {
        id: '019aa0c0-0000-7000-8000-0000000f0202',
        name: 'scanner-close.png',
        kind: 'png',
        size: 182_000,
      },
      {
        id: '019aa0c0-0000-7000-8000-0000000f0203',
        name: 'route-sheet-15-12.pdf',
        kind: 'pdf',
        size: 88_000,
      },
    ],
  },
  {
    id: '019aa0c0-0000-7000-8000-00000000f202',
    by: { name: 'Piotr', image: null, team: true, you: false },
    at: '2026-12-15T09:10:00.000Z',
    text: 'Thanks, Lena. The fixed sheet and the stops it reads are below.',
    files: [
      {
        id: '019aa0c0-0000-7000-8000-0000000f0204',
        name: 'route-sheet-fixed.pdf',
        kind: 'pdf',
        size: 91_000,
      },
      {
        id: '019aa0c0-0000-7000-8000-0000000f0205',
        name: 'stops-15-12.csv',
        kind: 'csv',
        size: 4_200,
      },
    ],
  },
];

/** The support portal's parts (Customer Service design; customer-service prototype round 3, approved 2026-12-17), each drawn from its inputs alone: the header for a customer and in a team member's preview, the preview bar. Invented data only. */
@Component({
  selector: 'app-support-parts',
  imports: [
    AuthFrame,
    MessageEntry,
    PortalFiles,
    PortalHeader,
    PreviewBar,
    ProductCard,
    ReplyBox,
    RequestList,
    StateWords,
  ],
  template: `
    <h3 i18n>The header, for Lena P. of Northwind Logistics</h3>
    <app-portal-header class="frame" [me]="lena" />
    <h3 i18n>View as customer: the bar over the header</h3>
    <div class="frame">
      <app-preview-bar [company]="'Northwind Logistics'" [person]="'Lena P.'" />
      <app-portal-header [me]="preview" />
    </div>
    <h3 i18n>The bar for the company as a whole, with products left out</h3>
    <app-preview-bar class="frame" [company]="'Northwind Logistics'" [cut]="true" />
    <h3 i18n>A request's state in words</h3>
    <p class="states">
      <app-state-words [state]="'team_replied'" /><app-state-words
        [state]="'with_team'"
      /><app-state-words [state]="'fixed'" /><app-state-words [state]="'solved'" /><app-state-words
        [state]="'closed'"
      />
    </p>
    <h3 i18n>The company's requests</h3>
    <app-request-list [rows]="rows" label="Requests" i18n-label [none]="none" />
    <h3 i18n>On a product's own page, and with nothing to show</h3>
    <app-request-list [rows]="two" label="Requests" i18n-label [none]="none" oneProduct />
    <app-request-list [rows]="[]" label="Requests" i18n-label [none]="none" />
    <h3 i18n>Products in the rail, in full and, beyond three, as rows that open</h3>
    <div class="rails">
      <div class="frame rail">
        @for (product of products; track product.id) {
          <app-product-card [product]="product" />
        }
      </div>
      <div class="frame rail">
        @for (product of four; track product.id) {
          <app-product-card [product]="product" row />
        }
      </div>
    </div>
    <h3 i18n>A request's conversation and its reply box</h3>
    <div class="frame talk">
      <ol>
        @for (message of conversation; track message.id) {
          <li>
            <app-message-entry
              [message]="message"
              [organisation]="'Harbor Systems'"
              [company]="'Northwind Logistics'"
              [fileUrl]="fileUrl"
            />
          </li>
        }
      </ol>
      <app-reply-box class="reply" [say]="'Piotr replied. Write here if you need anything else.'" />
    </div>
    <h3 i18n>Solved, within its week: the day over the box, and until when to write</h3>
    <div class="frame talk">
      <p class="week" i18n>Solved on Thu 24 Dec. The fix came with that day’s update.</p>
      <app-reply-box
        class="reply under"
        [say]="'Still something wrong? Tell us here until Thu 31 Dec. The team gets it back.'"
      />
    </div>
    <h3 i18n>Messages with files: pictures as thumbnails, a PDF and any other file as a line</h3>
    <div class="frame talk files">
      <ol>
        @for (message of withFiles; track message.id) {
          <li>
            <app-message-entry
              [message]="message"
              [organisation]="'Harbor Systems'"
              [company]="'Northwind Logistics'"
              [fileUrl]="pictureUrl"
            />
          </li>
        }
      </ol>
    </div>
    <h3 i18n>Files on their way: sending, and one that failed</h3>
    <app-portal-files [files]="uploads" [label]="'Files on their way'" />
    <h3 i18n>The sign-in's frame, after the link was sent</h3>
    <app-auth-frame class="frame auth" [organisation]="'Harbor Systems'">
      <h4 class="wl-page-title" i18n>Check your email</h4>
      <p class="say" i18n>
        If <b>lena.p&#64;northwind.example</b> may use Harbor Systems’s support, a link is on its
        way. It works once, for 15 minutes.
      </p>
    </app-auth-frame>
  `,
  styles: `
    h3 {
      margin: var(--space-24) 0 var(--space-12);
    }
    .frame {
      display: block;
      overflow: clip;
      border-radius: var(--radius-card);
      box-shadow: var(--ring-hairline);
    }
    app-request-list + app-request-list {
      margin-block-start: var(--space-16);
    }
    .states {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-24);
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .rails {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--side-panel)), 1fr));
      gap: var(--space-20);
    }
    .rail {
      padding: 0 var(--space-24);
      background: var(--card);
    }
    .talk {
      background: var(--card);
    }
    .talk ol {
      margin: 0;
      padding: 0 var(--space-28);
      list-style: none;
    }
    .talk li {
      padding-block: var(--space-24);
    }
    .talk li + li,
    .reply {
      box-shadow: var(--divider);
    }
    .reply {
      display: block;
      padding: var(--space-24) var(--space-28) var(--space-28);
    }
    /* The request page's line over the box within the week (support/request-page.ts .on-way.week). */
    .week {
      margin: 0;
      padding: var(--space-20) var(--space-28) 0;
      font-weight: var(--fw-semibold);
      line-height: var(--lh-long);
    }
    .reply.under {
      box-shadow: none;
      padding-block-start: var(--space-16);
    }
    app-portal-files {
      max-inline-size: var(--side-panel);
    }
    /* The frame fills the screen on its page; here it is one sample among others. */
    .auth {
      --page-title-size: var(--fs-display-reading);
      --page-title-line: var(--lh-display-reading);
      min-block-size: 0;
    }
    .say {
      margin: 0;
      color: var(--text2);
    }
    .say b {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
  `,
})
export class SupportParts {
  protected readonly lena = LENA_ME;
  protected readonly preview = PREVIEW_ME;
  protected readonly rows = ROWS;
  protected readonly products = PRODUCTS;
  protected readonly two = ROWS.slice(0, 2);
  protected readonly four = EIGHT.slice(0, 4);
  protected readonly none = $localize`No requests yet.`;
  protected readonly conversation = REQUEST_14.messages;
  /** The samples' files lead nowhere. */
  protected readonly fileUrl = () => '#';
  protected readonly withFiles = WITH_FILES;
  /** A thumbnail is the plain picture; a file leads nowhere. */
  protected readonly pictureUrl = (_id: string, part?: 'thumb') => (part ? PHOTO : '#');
  protected readonly uploads: PortalFileLine[] = [
    {
      key: '1',
      name: 'route-export-15-12.csv',
      size: 18_400,
      href: null,
      progress: 0.4,
      problem: null,
      again: false,
      removable: false,
    },
    {
      key: '2',
      name: 'scanner-photo.jpg',
      size: 2_400_000,
      href: null,
      progress: null,
      problem: $localize`Could not be sent.`,
      again: true,
      removable: true,
    },
  ];
}
