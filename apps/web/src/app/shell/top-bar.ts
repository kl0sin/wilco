import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionStore } from '../session/session.store';
import { currentUrl, projectKeyOf } from './current-url';
import { ProjectNav } from './project-nav';
import { ProjectSwitcher } from './project-switcher';
import { UserMenu } from './user-menu';
import { ButtonDirective } from '../ui/atoms/button';
import { Mark } from '../ui/atoms/mark';

/** The bar of every page (projects and people mockups): the wordmark home; signed in, the Projects and People pills, inside a project the switcher and the project's own nav (Issues, Backlog: backlog-c frame 01, on its own line under 900), and the user menu. */
@Component({
  selector: 'app-top-bar',
  imports: [RouterLink, ProjectSwitcher, ProjectNav, UserMenu, ButtonDirective, Mark],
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
    /* One line from 900 px whatever the project's name: the switcher shrinks and its name ellipsizes (its host's min-inline-size: 0). */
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
    /* Under 900 a project's bar has two lines (backlog-c frame 24): the first as tall as the bar, its items centred in it as on every other page, and the project nav on its own line under it (project-nav.ts). The switcher takes the room left on the first line (its name ellipsizes), so the face stays beside it. */
    @media (width < 900px) {
      header.in-project {
        flex-wrap: wrap;
        row-gap: 0;
      }
      header.in-project .brand {
        min-block-size: var(--bar-height);
      }
      header.in-project app-project-switcher {
        flex: 1 1 0;
      }
    }
    @media (width < 640px) {
      header {
        padding-inline: var(--gutter-narrow);
      }
      /* Inside a project the bar holds the mark, Projects, People, the switcher and the face: at 390 px the word gives its room to the switcher (it stays the link's name) and the gaps narrow, so the switcher keeps its key and chevron (app-designed: no narrow mockup draws a project's bar). */
      header.in-project {
        column-gap: var(--space-12);
      }
      header.in-project .brand > span {
        --brand-hidden: 1px;
        position: absolute;
        inline-size: var(--brand-hidden);
        block-size: var(--brand-hidden);
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
})
export class TopBar {
  private readonly store = inject(SessionStore);
  protected readonly person = this.store.person;
  private readonly url = currentUrl();
  private readonly path = computed(() => this.url().split(/[?#]/)[0] ?? '');
  /** The list is the page the pill opens; the new project page and a project's members page are drawn under it too (new-project and people-members mockups). */
  protected readonly projectsCurrent = computed(() => {
    const path = this.path();
    if (path === '/') return 'page';
    return path === '/projects/new' || /^\/projects\/[^/]+\/members$/.test(path) ? 'true' : null;
  });
  protected readonly peopleCurrent = computed(() => (this.path() === '/people' ? 'page' : null));
  /** The switcher is for moving between projects, so it shows inside one only (projects mockup). */
  protected readonly inProject = computed(() => projectKeyOf(this.url()) !== null);

  protected signOut(): void {
    void this.store.signOut();
  }
}
