import { Component, input } from '@angular/core';
import { OrgMark } from './portal-marks';

/** The frame of the portal's sign-in pages (customer-service prototype screen 1): the organisation's line ("HS Harbor Systems Support") over one card in the middle of the screen, the way in for team members and "Runs on wilco" under it. The card's content is the page's. */
@Component({
  selector: 'app-auth-frame',
  imports: [OrgMark],
  template: `
    <div class="in">
      <p class="org">
        <app-org-mark [name]="organisation()" /><span class="words"
          ><b>{{ organisation() }}</b
          >&ngsp;<span class="quiet" i18n>Support</span></span
        >
      </p>
      <section class="wl-card card">
        <ng-content />
      </section>
      <div class="foot">
        <!-- A full page load: the team's app starts from its own session, never one the portal's tab left behind. -->
        @if (teamMail()) {
          <a href="/sign-in" i18n>Team members: sign in</a>
        } @else {
          <a href="/sign-in" i18n>Team members: sign in with Google</a>
        }
        <span i18n>Runs on wilco</span>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      box-sizing: border-box;
      min-block-size: 100dvh;
      padding: var(--space-32) var(--gutter-narrow);
      background: var(--canvas);
    }
    .in {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
      inline-size: 100%;
      max-inline-size: var(--auth-width);
    }
    .org {
      display: inline-flex;
      align-items: center;
      align-self: center;
      gap: var(--space-10);
      margin: 0;
    }
    .words {
      display: inline-flex;
      flex-wrap: wrap;
      column-gap: var(--space-4);
    }
    b {
      font-weight: var(--fw-strong);
    }
    .quiet {
      color: var(--text2);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      padding: var(--space-32);
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: var(--space-8);
      color: var(--text3);
      font-size: var(--fs-small);
    }
    .foot a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      color: var(--text2);
      font-size: var(--fs-caption);
      text-decoration: underline;
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-20) var(--space-16);
      }
    }
  `,
})
export class AuthFrame {
  readonly organisation = input.required<string>();
  /** The team has links by email too, so its line does not name Google. */
  readonly teamMail = input(false);
}
