import { Component, computed, inject } from '@angular/core';
import { VIEW_WORDS } from '../issues/views.store';
import { SessionStore } from '../session/session.store';
import { currentUrl } from './current-url';
import { ViewRows } from './view-rows';

/** The organisation's Ideas' saved views, under its Workspace row, one icon step in, with no heading (views design, delivery B): the project's rows, fold and menu, drawn (and read) while the Ideas list is the page, as the prototype draws them. People on the board change them; everyone else copies their address. The open one is marked as the current item (`aria-current="true"`) under Ideas, which stays the current page; the shell's styles then give Ideas its weight without the card and edge, which go to the view's row. Deferred from the sidebar, so nothing of it is in the initial bundle. */
@Component({
  selector: 'app-org-views',
  imports: [ViewRows],
  template: `
    @if (onIdeas() ? board() : null; as board) {
      <app-view-rows
        [key]="board.key"
        [place]="words.theBoard"
        [whose]="words.orgWhose"
        [mayPlan]="board.onBoard && !board.archived"
        [heading]="false"
        [nested]="true"
        [label]="label"
        [mark]="'true'"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class OrgViews {
  protected readonly words = VIEW_WORDS;
  protected readonly label = $localize`Views of the organisation’s Ideas`;
  protected readonly board = inject(SessionStore).ideasBoard;
  private readonly url = currentUrl();
  /** On the organisation's list: at `/ideas`, or under its own key, where `/ideas` with a query lands once a person reads more than one Ideas. */
  protected readonly onIdeas = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    return path === '/ideas' || path === `/projects/${this.board()?.key}/ideas`;
  });
}
