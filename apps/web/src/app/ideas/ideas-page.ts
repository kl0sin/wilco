import { Component } from '@angular/core';
import { Page } from '../ui/layout/page';
import { PageHeader } from '../ui/molecules/page-header';

/** The Ideas board's list (`/ideas`, ideas design, "The web: the list"), its own route chunk: nothing of Ideas enters the initial bundle beyond the shell's share, and its host class is the chunk's marker for `scripts/initial-bundle.mjs`. The list itself, its states and the adder come with tasks 2.3 to 2.5 of the plan. */
@Component({
  selector: 'app-ideas-page',
  host: { class: 'wl-ideas-page' },
  imports: [Page, PageHeader],
  template: `
    <app-page>
      <app-page-header
        heading="Ideas"
        i18n-heading
        lead="What the business asked for, and how far each thing has come."
        i18n-lead
      />
    </app-page>
  `,
})
export class IdeasPage {}
