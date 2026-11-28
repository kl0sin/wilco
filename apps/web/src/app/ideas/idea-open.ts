import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IdeasStore } from './ideas.store';

/** Where an idea was opened from: a row of the list, the adder's "Just put in" line, Briefing (delivery 3). */
export type IdeaFrom = 'list' | 'added' | 'briefing';

/**
 * The preview's hook (ideas design, "The preview's hook"): every way of opening an idea from the list and Briefing goes through `openIdea`. Today it navigates to the idea's page; from the list it first notes the row and the page's scroll, so Back finds the list where it was, its row focused (`IdeasStore.back`). A preview, when the owner picks one, replaces this body and nothing else.
 */
@Injectable({ providedIn: 'root' })
export class IdeaOpen {
  private readonly router = inject(Router);
  private readonly store = inject(IdeasStore);

  openIdea(key: string, from: IdeaFrom): Promise<boolean> {
    if (from === 'list') this.store.leaveFrom(key, window.scrollY);
    return this.router.navigateByUrl(`/issues/${key}`);
  }
}
