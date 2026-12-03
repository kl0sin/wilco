import { Component, computed, input } from '@angular/core';
import { shareOf, type ChildCounts, type Share } from '@wilco/contracts';

/** "40% done", the share's words beside its bar. */
export const doneWords = ({ done }: Share): string => $localize`${done}:done:% done`;

/** "40% done, 20% in progress", what a screen reader hears for the bar. */
export const shareWords = ({ done, inProgress }: Share): string =>
  $localize`${done}:done:% done, ${inProgress}:inProgress:% in progress`;

export const NO_ISSUES_YET = $localize`No issues yet`;

/**
 * A share bar (epics design, "Shares, exactly"; release planning design): done, then in progress, as floored percentages of the counts (`shareOf`), with "40% done" beside it; never a count. One image to a screen reader, named "40% done, 20% in progress"; the words beside it are hidden from it, so nothing is read twice. "No issues yet" with no issues. 220 px, 140 under 640 (and in a preview's narrow frame). The parts grow from the left when the bar arrives and when the share changes (transform only; still under reduced motion). Used by the epic's header, Releases and a release.
 */
@Component({
  selector: 'app-share-bar',
  template: `
    @if (share(); as share) {
      <span class="share" role="img" [attr.aria-label]="label(share)">
        <span
          class="bar"
          aria-hidden="true"
          [style.--done]="share.done / 100"
          [style.--moving]="share.inProgress / 100"
          ><i class="done"></i><i class="moving"></i
        ></span>
        <span class="percent" aria-hidden="true">{{ words(share) }}</span>
      </span>
    } @else {
      <span class="share none">{{ none }}</span>
    }
  `,
  styles: `
    :host {
      --share-bar: 220px;
      --share-bar-narrow: 140px;
      --share-line: 4px;
      display: inline-flex;
      min-inline-size: 0;
    }
    .share {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .none {
      color: var(--text3);
    }
    .bar {
      position: relative;
      inline-size: var(--share-bar);
      block-size: var(--share-line);
      border-radius: var(--share-line);
      background: var(--strip-track);
      overflow: hidden;
    }
    /* As the backlog's group heads: each part the bar's full width, scaled to its share (in progress after done); only the transform changes. */
    .bar i {
      position: absolute;
      inset: 0;
      transform-origin: left;
      transition: transform var(--dur-slow) var(--curve-move);
      animation: wl-share-grow var(--dur-slow) var(--curve-move) both;
    }
    .done {
      background: var(--st-done);
      transform: scaleX(var(--done));
    }
    .moving {
      background: var(--st-progress);
      transform: translateX(calc(var(--done) * 100%)) scaleX(var(--moving));
    }
    @keyframes wl-share-grow {
      from {
        transform: scaleX(0);
      }
    }
    @media (width < 640px) {
      .bar {
        inline-size: var(--share-bar-narrow);
      }
    }
    @container frame (width < 640px) {
      .bar {
        inline-size: var(--share-bar-narrow);
      }
    }
  `,
})
export class ShareBar {
  /** The status counts (the epic's children, a release's issues). */
  readonly counts = input.required<ChildCounts>();
  protected readonly share = computed(() => shareOf(this.counts()));
  protected readonly label = shareWords;
  protected readonly words = doneWords;
  protected readonly none = NO_ISSUES_YET;
}
