import { Component, input } from '@angular/core';
import { SkeletonWords } from './skeleton-words';

/** What the issue page's crumbs will say, known before the read (`IssueWork.skeletonCrumbs`). An idea's: the name of the project whose Ideas it is, null for the organisation's. An issue's: its project's name as the person's list has it (null until the list is read), the title of its epic as a row said it (null for none, or when no row said it) and its key. */
export type SkeletonCrumbs =
  | { readonly idea: true; readonly project: string | null }
  | {
      readonly idea: false;
      readonly project: string | null;
      readonly epic: string | null;
      readonly key: string;
    };

/** The issue skeleton's crumbs (review-phone I-2): the page's crumbs laid out unseen in the strip's own type and rules (`wl-crumbs`, page-text.css), each crumb's words under a bar, so the strip wraps where the drawn one will and nothing under it moves when the issue arrives. An idea's title stands at its least room (`wl-crumb-title`), which alone decides whether it shares the line "Ideas ›" ends on; a project's name not read yet stands as a bar of a short name's width. Drawn by `app-issue-skeleton-head` alone; presentational. */
@Component({
  selector: 'app-issue-crumbs-skeleton',
  imports: [SkeletonWords],
  host: { class: 'wl-crumbs' },
  template: `
    @let said = crumbs();
    @if (said.idea) {
      @if (said.project !== null) {
        <span class="crumb"><app-skeleton-words [text]="said.project" /></span>
        <span class="sep"></span>
      }
      <span class="crumb"><app-skeleton-words i18n>Ideas</app-skeleton-words></span>
      <span class="sep"></span>
      <span class="wl-crumb-title title"><span class="wl-skeleton"></span></span>
    } @else {
      <span class="crumb"
        ><span class="wl-skeleton tile"></span>
        @if (said.project !== null) {
          <app-skeleton-words [text]="said.project" />
        } @else {
          <span class="wl-skeleton name"></span>
        }
      </span>
      <span class="sep"></span>
      <span class="crumb"><app-skeleton-words i18n>Issues</app-skeleton-words></span>
      <span class="sep"></span>
      @if (said.epic !== null) {
        <span class="crumb epic"><app-skeleton-words [text]="said.epic" /></span>
        <span class="sep"></span>
      }
      <app-skeleton-words [text]="said.key" />
    }
  `,
  styles: `
    /* The drawn crumbs' sizes: a link's 500 weight and 24 px least height (link.css), the project's tile of 28 and the 12 px chevrons (issue-page.ts). */
    :host {
      --crumbs-tile: 28px;
      --crumbs-name: 120px;
      font-weight: var(--fw-medium);
    }
    .crumb {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--space-24);
    }
    app-skeleton-words {
      --words-bar: var(--space-12);
      --words-full: 100%;
      --words-last: 100%;
    }
    /* The epic's crumb keeps to one line, cut where the strip ends. */
    .epic > app-skeleton-words {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
    }
    .tile {
      flex-shrink: 0;
      inline-size: var(--crumbs-tile);
      block-size: var(--crumbs-tile);
      border-radius: 30%;
    }
    .name {
      inline-size: var(--crumbs-name);
      block-size: var(--space-12);
    }
    .sep {
      inline-size: var(--space-12);
      block-size: var(--space-12);
    }
    .title {
      display: flex;
      align-items: center;
      block-size: var(--lh-body);
    }
    .title > .wl-skeleton {
      inline-size: min(100%, calc(var(--space-40) * 6));
      block-size: var(--space-12);
    }
  `,
})
export class IssueCrumbsSkeleton {
  readonly crumbs = input.required<SkeletonCrumbs>();
}
