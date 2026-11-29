import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IdeasStore } from './ideas.store';

/** Where an idea was opened from: a row of the list, the adder's "Just put in" line, Briefing (delivery 3). */
export type IdeaFrom = 'list' | 'added' | 'briefing';

/** The gesture that opened it (issue preview design, "What each gesture does"): a plain click, Space or Alt-click on a title may preview; Enter goes to the page. */
export type IdeaHow = 'click' | 'space' | 'alt' | 'enter';

/**
 * The preview's hook (ideas design, "The preview's hook"; issue preview design, "On the Ideas list"): every way of opening an idea from the list and Briefing goes through `openIdea`. It answers true when the idea previews in the pane, which the Ideas page's gesture (`commands/preview-gesture.ts`) then opens: a click, Space or Alt-click while the pane fits over the state zone (`fits`, which the Ideas page measures while it is drawn). Otherwise, and for Enter, it goes to the idea's page and answers false; from the list it first notes the row and the page's scroll, so Back finds the list where it was, its row focused (`IdeasStore.back`). It never imports the preview (design, "Constraints", rule (d)). The click setting "Opens the page" and a window under 900 px are the gesture's: a plain click then reaches the title's own handler, which asks for the page.
 */
@Injectable({ providedIn: 'root' })
export class IdeaOpen {
  private readonly router = inject(Router);
  private readonly store = inject(IdeasStore);
  /** Whether the pane fits over the state zone now; nothing previews until the page says so. */
  fits: () => boolean = () => false;

  openIdea(key: string, from: IdeaFrom, how: IdeaHow = 'enter'): boolean {
    if (how !== 'enter' && this.fits()) return true;
    if (from === 'list') this.store.leaveFrom(key, window.scrollY);
    void this.router.navigateByUrl(`/issues/${key}`);
    return false;
  }
}
