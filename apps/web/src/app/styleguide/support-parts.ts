import { Component } from '@angular/core';
import { AuthFrame } from '../support/auth-frame';
import { PortalHeader } from '../support/portal-header';
import { PreviewBar } from '../support/preview-bar';
import { LENA_ME, PREVIEW_ME } from '../support/testing';

/** The support portal's parts (Customer Service design; customer-service prototype round 3, approved 2026-12-17), each drawn from its inputs alone: the header for a customer and in a team member's preview, the preview bar. Invented data only. */
@Component({
  selector: 'app-support-parts',
  imports: [AuthFrame, PortalHeader, PreviewBar],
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
}
