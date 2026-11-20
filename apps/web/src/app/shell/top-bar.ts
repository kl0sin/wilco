import { Component, inject } from '@angular/core';
import { SessionStore } from '../session/session.store';
import { ProjectSwitcher } from './project-switcher';
import { UserMenu } from './user-menu';
import { ButtonDirective } from '../ui/atoms/button';
import { Mark } from '../ui/atoms/mark';

@Component({
  selector: 'app-top-bar',
  imports: [ProjectSwitcher, UserMenu, ButtonDirective, Mark],
  templateUrl: './top-bar.html',
  styles: `
    /* Its own view-transition group: the bar stays still while the page under it changes. */
    :host {
      display: block;
      view-transition-name: top-bar;
    }
    header {
      display: flex;
      align-items: center;
      gap: 8px 24px;
      min-height: 64px;
      padding: 0 24px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-display);
      font-size: 28px;
      line-height: 28px;
      font-weight: 800;
      color: var(--text);
    }
    .brand > span {
      margin-top: -3px;
    }
    app-user-menu,
    .sign-out {
      margin-left: auto;
    }
  `,
})
export class TopBar {
  private readonly store = inject(SessionStore);
  protected readonly person = this.store.person;

  protected signOut(): void {
    void this.store.signOut();
  }
}
