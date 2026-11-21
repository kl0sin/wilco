import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { currentUrl, projectKeyOf } from './current-url';
import { ProjectSwitcher } from './project-switcher';
import { UserMenu } from './user-menu';
import { ButtonDirective } from '../ui/atoms/button';
import { Mark } from '../ui/atoms/mark';

/** The bar of every page (projects mockup): the wordmark home; signed in, the Projects pill, the project switcher inside a project, and the user menu. */
@Component({
  selector: 'app-top-bar',
  imports: [RouterLink, ProjectSwitcher, UserMenu, ButtonDirective, Mark],
  templateUrl: './top-bar.html',
  styles: `
    /* Its own view-transition group: the bar stays still while the page under it changes. */
    :host {
      --wordmark-nudge: -3px;
      display: block;
      position: relative;
      z-index: var(--z-bar);
      view-transition-name: top-bar;
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--space-8) var(--space-24);
      min-block-size: var(--bar-height);
      padding: 0 var(--gutter);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      font-family: var(--font-display);
      font-size: var(--fs-display-brand);
      line-height: var(--lh-display-brand);
      font-weight: var(--fw-display);
      color: var(--text);
      text-decoration: none;
    }
    .brand > span {
      margin-block-start: var(--wordmark-nudge);
    }
    nav {
      display: flex;
      gap: var(--space-4);
      font-weight: var(--fw-medium);
      color: var(--text2);
    }
    app-user-menu,
    .sign-out {
      margin-inline-start: auto;
    }
    @media (width < 640px) {
      header {
        padding-inline: var(--gutter-narrow);
      }
    }
  `,
})
export class TopBar {
  private readonly store = inject(SessionStore);
  protected readonly person = this.store.person;
  private readonly url = currentUrl();
  private readonly path = computed(() => this.url().split(/[?#]/)[0]);
  /** The list is the page the pill opens; the new project page is drawn under it too (new-project mockup). */
  protected readonly projectsCurrent = computed(() => {
    const path = this.path();
    return path === '/' ? 'page' : path === '/projects/new' ? 'true' : null;
  });
  /** The switcher is for moving between projects, so it shows inside one only (projects mockup). */
  protected readonly inProject = computed(() => projectKeyOf(this.url()) !== null);

  protected signOut(): void {
    void this.store.signOut();
  }
}
