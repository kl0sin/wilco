import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { Icon } from '../ui/atoms/icon';
import { Page } from '../ui/layout/page';
import { Split } from '../ui/layout/split';
import { PageHeader } from '../ui/molecules/page-header';
import { SettingsNav } from './settings-nav';

/** `/settings`, the organisation's settings (org-settings prototype, variant B, approved 2026-11-25), built as a project's settings are so the two read as one product: the crumb "Workspace › Organisation", the h1, a lead for those who may not change the name and zone, the section links (`app-settings-nav`) for those who also see Custom fields or GitHub, and the section with the "What settings change" note in a split, the note under the section from 844 px of sheet, where the page takes the whole sheet (settings-width option 3). The sections load what they show themselves: General the organisation, Custom fields the fields. */
@Component({
  selector: 'app-org-settings-page',
  imports: [RouterOutlet, Icon, Page, PageHeader, SettingsNav, Split],
  template: `
    <app-page width="settings">
      <app-page-header [lead]="mayChange() ? undefined : readOnlyLead">
        <nav crumb class="wl-crumbs" aria-label="Breadcrumb" i18n-aria-label>
          <span i18n>Workspace</span>
          <app-icon class="crumb-sep" name="chevron-right" [size]="12" />
          <span [attr.aria-current]="'page'" i18n>Organisation</span>
        </nav>
        <h1 heading class="wl-page-title" i18n>Organisation settings</h1>
      </app-page-header>
      <div class="grid">
        @if (sections().length > 1) {
          <app-settings-nav label="Organisation settings" i18n-label [items]="sections()" />
        }
        <!-- From 844 px of sheet the aside's words stand under the section and the section takes the width (settings-width option 3, 2026-12-14). -->
        <app-split class="under">
          <div main><router-outlet /></div>
          <aside aside>
            <h2 class="wl-heading-small" i18n>What settings change</h2>
            <p i18n>Changes apply to every project in the organisation at once.</p>
          </aside>
        </app-split>
      </div>
    </app-page>
  `,
  styles: `
    /* As the project's settings: the section links under the header, the section and its aside under them. */
    .grid {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
    }
    aside {
      padding-block-start: var(--space-6);
    }
    aside h2 {
      margin: 0 0 var(--space-8);
    }
    aside p {
      margin: 0;
      color: var(--text2);
    }
    @media (width < 640px) {
      .grid {
        gap: var(--space-20);
      }
    }
    /* The whole sheet from 844 px of it, as a project's settings: the aside's words under the section, at a reading measure. */
    @container sheet (width >= 844px) {
      app-split.under {
        grid-template-columns: minmax(0, 1fr);
      }
      .under > aside {
        max-inline-size: var(--measure-reading);
      }
    }
  `,
})
export class OrgSettingsPage {
  private readonly session = inject(SessionStore);

  protected readonly mayChange = computed(() => this.session.can('updateSettings', 'Organisation'));
  protected readonly readOnlyLead = $localize`Only an Owner can change the name and time zone.`;
  /** Members see General alone, so no links (the prototype's Member view); Custom fields for those who define them, GitHub for an organisation Owner or Admin (who connect it). */
  protected readonly sections = computed(() => [
    { label: $localize`General`, link: ['/settings'] },
    ...(this.session.can('defineFields', 'Organisation')
      ? [{ label: $localize`Custom fields`, link: ['/settings', 'fields'] }]
      : []),
    ...(['Owner', 'Admin'].includes(this.session.role() ?? '')
      ? [
          { label: $localize`GitHub`, link: ['/settings', 'github'] },
          // Customer companies (Customer Service design, "Who manages what"): the organisation's Owners and Admins.
          { label: $localize`Customers`, link: ['/settings', 'customers'] },
        ]
      : []),
  ]);
}
