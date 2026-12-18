import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { keepOnlyDraftsOf } from '../session/drafts-sweep';
import { SessionClient } from '../session/session.client';
import { Mark } from '../ui/atoms/mark';
import { PageState } from '../ui/molecules/page-state';
import { PortalHeader } from './portal-header';
import { PORTAL_LOAD } from './portal.client';
import { PortalStore } from './portal.store';
import { PreviewBar } from './preview-bar';

/** The support portal's frame (Customer Service design, "The look"; customer-service prototype): its own slim header (the organisation's mark and name with "Support", the person's menu with Sign out), the page at the app's width with the sheet's sides, and a quiet foot. No sidebar and nothing of the team's app. In a team member's preview, the preview bar above the header, and Sign out unavailable (it would end the team member's own session). The page's one h1 comes from the page. */
@Component({
  selector: 'app-support-shell',
  imports: [Mark, PageState, PortalHeader, PreviewBar, RouterOutlet],
  providers: [PortalStore],
  template: `
    @let me = store.me();
    <div class="top">
      @if (me?.preview; as preview) {
        <app-preview-bar
          [company]="me!.company.name"
          [person]="me!.person?.name ?? null"
          [cut]="preview.cut"
          (back)="back()"
        />
      }
      @if (me) {
        <app-portal-header [me]="me" (signOut)="signOut()" />
      }
    </div>
    @if (signOutFailed()) {
      <p class="failed" role="alert" i18n>Could not sign out. Try again.</p>
    }
    <div class="page">
      @switch (store.state()) {
        @case ('loading') {
          <app-page-state kind="loading" message="Loading your support…" i18n-message />
        }
        @case ('error') {
          <app-page-state
            kind="failed"
            heading="Support"
            i18n-heading
            message="Your support could not be loaded."
            i18n-message
            (retry)="store.refresh()"
          />
        }
        @default {
          <router-outlet />
        }
      }
    </div>
    @if (me) {
      <footer class="foot">
        <span i18n
          >{{ me.organisation.name }} answers here. Questions about your access go to your contact
          at {{ me.organisation.name }}.</span
        >
        <span class="grow"></span>
        <span class="runs" i18n>Runs on <app-mark lockup tone="quiet" /> wilco</span>
      </footer>
    }
  `,
  styles: `
    :host {
      --portal-max: 1680px;
      --portal-pad: var(--space-32);
      display: flex;
      flex-direction: column;
      min-block-size: 100dvh;
      background: var(--canvas);
      container: sheet / inline-size;
    }
    .top {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--z-sticky);
      background: var(--canvas);
    }
    .failed {
      margin: var(--space-8) auto 0;
      color: var(--danger-text);
      font-size: var(--fs-small);
    }
    .page {
      flex: 1;
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: var(--portal-max);
      margin-inline: auto;
      padding: var(--space-32) var(--portal-pad) var(--space-48);
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-16);
      box-sizing: border-box;
      inline-size: 100%;
      max-inline-size: var(--portal-max);
      margin-inline: auto;
      padding: var(--space-16) var(--portal-pad) var(--space-24);
      color: var(--text3);
      font-size: var(--fs-small);
    }
    .grow {
      flex: 1;
    }
    .runs {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
    }
    @media (width < 640px) {
      :host {
        --portal-pad: var(--gutter-narrow);
      }
      /* On a phone the bar and the header scroll away with the page: together they would hold a seventh of the screen. */
      .top:has(app-preview-bar) {
        position: static;
      }
    }
  `,
})
export class SupportShell {
  protected readonly store = inject(PortalStore);
  private readonly session = inject(SessionClient);
  private readonly router = inject(Router);
  private readonly load = inject(PORTAL_LOAD);
  protected readonly signOutFailed = signal(false);
  constructor() {
    void this.store.load();
  }

  protected async signOut(): Promise<void> {
    if (this.store.preview()) return;
    if (!(await this.session.signOut())) {
      this.signOutFailed.set(true);
      return;
    }
    keepOnlyDraftsOf(null);
    // A full load: nothing of the person stays in the tab's memory, and the team's app, opened next, reads its own session.
    this.load('/support/sign-in');
  }

  /** "Back to wilco": the tab leaves the preview for the team's app. */
  protected back(): void {
    this.store.leavePreview();
    void this.router.navigateByUrl('/');
  }
}
