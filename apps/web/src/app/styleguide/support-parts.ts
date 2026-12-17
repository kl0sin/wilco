import { Component } from '@angular/core';
import { PortalHeader } from '../support/portal-header';
import { PreviewBar } from '../support/preview-bar';
import { LENA_ME, PREVIEW_ME } from '../support/testing';

/** The support portal's parts (Customer Service design; customer-service prototype round 3, approved 2026-12-17), each drawn from its inputs alone: the header for a customer and in a team member's preview, the preview bar. Invented data only. */
@Component({
  selector: 'app-support-parts',
  imports: [PortalHeader, PreviewBar],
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
    app-portal-header.frame {
      display: flex;
    }
  `,
})
export class SupportParts {
  protected readonly lena = LENA_ME;
  protected readonly preview = PREVIEW_ME;
}
