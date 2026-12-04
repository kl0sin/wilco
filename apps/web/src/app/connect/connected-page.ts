import { Component } from '@angular/core';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';

/** Where the browser lands after Allow from Claude Desktop's add-on (its `--auth-success-url`, apps/api/src/connect/mcpb.ts): the consent page's frame, saying it worked and where to go next. */
@Component({
  selector: 'app-connected-page',
  imports: [Page, PageHeader],
  template: `
    <app-page width="reading">
      <app-page-header heading="Connected" i18n-heading lead="Go back to Claude." i18n-lead />
    </app-page>
  `,
})
export class ConnectedPage {}
