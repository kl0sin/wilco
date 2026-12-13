import { Component } from '@angular/core';

/** The skeleton of an idea's header (ideas design, "The web: the idea's page"), drawn under the crumbs by `app-issue-skeleton-head` when the key is known to be an idea's: the key line with the stage, a display title of two lines, the follow line, the pitch of two lines, the Raised-by line, the share over its hairline with its line, and the latest update with its sentence (under 640 a line more for the title and the pitch, two for the sentence, as a phone's column wraps them), each on the drawn part's own line, so nothing under it jumps when a typical idea arrives. Its own part only to keep each part's style under its budget. */
@Component({
  selector: 'app-idea-skeleton-head',
  template: `
    <div class="key">
      <span class="wl-skeleton stage"></span><span class="wl-skeleton kicker"></span>
    </div>
    <div class="title">
      <span class="wl-skeleton" [style.--w]="'78%'"></span
      ><span class="wl-skeleton" [style.--w]="'56%'"></span
      ><span class="wl-skeleton small" [style.--w]="'40%'"></span>
    </div>
    <div class="line follow"><span class="wl-skeleton" [style.--w]="'200px'"></span></div>
    <div class="pitch">
      <span class="line"><span class="wl-skeleton" [style.--w]="'94%'"></span></span
      ><span class="line"><span class="wl-skeleton" [style.--w]="'30%'"></span></span
      ><span class="line small"><span class="wl-skeleton" [style.--w]="'24%'"></span></span>
    </div>
    <div class="line raised"><span class="wl-skeleton" [style.--w]="'112px'"></span></div>
    <div class="share">
      <div class="line bar">
        <span class="wl-skeleton track"></span
        ><span class="wl-skeleton" [style.--w]="'64px'"></span>
      </div>
      <div class="line share-line">
        <span class="wl-skeleton" [style.--w]="'120px'"></span>
      </div>
    </div>
    <div class="line now">
      <span class="wl-skeleton health" [style.--w]="'64px'"></span
      ><span class="wl-skeleton face"></span><span class="wl-skeleton" [style.--w]="'96px'"></span
      ><span class="wl-skeleton post" [style.--w]="'88px'"></span>
    </div>
    <div class="say">
      <span class="line"><span class="wl-skeleton" [style.--w]="'64%'"></span></span
      ><span class="line narrow"><span class="wl-skeleton" [style.--w]="'36%'"></span></span>
    </div>
  `,
  styles: `
    /* The drawn header's lines (issue-header.ts, idea-sections.ts, 2026-12-13): the key line's 20 with the stage's 32 inside it, the title 12 under it at 48 a line, the follow line's 28 12 under the title, the pitch 12 under it at 28 a line, Raised by 10 under it, the share 22 under that over its hairline (18 in, its row and its line 6 apart), the latest update 16 under the share, its sentence 6 under its signed line. */
    :host {
      display: block;
      --idea-skeleton-stage: 128px;
      --idea-skeleton-kicker: 64px;
      --idea-skeleton-title: var(--space-32);
      --idea-skeleton-title-line: calc(var(--lh-display-reading) + var(--space-2));
      --idea-skeleton-pitch: calc(var(--lh-lead) + var(--space-4));
      --idea-skeleton-share-row: calc(var(--space-20) + var(--space-2));
      --idea-skeleton-share-line: calc(var(--lh-small) + 1px);
      --idea-skeleton-track: 220px;
      --idea-skeleton-say: calc(var(--lh-long) + 1px);
    }
    .wl-skeleton {
      display: block;
      block-size: var(--space-10);
    }
    .key,
    .line {
      display: flex;
      align-items: center;
      gap: var(--space-8);
    }
    .key {
      min-block-size: var(--space-20);
    }
    .stage {
      inline-size: var(--idea-skeleton-stage);
      block-size: var(--control-md);
      margin-block: calc(-1 * var(--space-6));
      border-radius: var(--radius-pill);
    }
    .kicker {
      inline-size: var(--idea-skeleton-kicker);
    }
    .title {
      display: flex;
      flex-direction: column;
      margin-block-start: var(--space-12);
    }
    /* Each bar centred on the title's line. */
    .title > *,
    .line > [style] {
      inline-size: var(--w);
    }
    .title > * {
      block-size: var(--idea-skeleton-title);
      margin-block: calc((var(--idea-skeleton-title-line) - var(--idea-skeleton-title)) / 2);
    }
    .follow {
      min-block-size: var(--control-sm);
      margin-block-start: var(--space-12);
    }
    .follow > *,
    .say .wl-skeleton {
      block-size: var(--space-12);
    }
    .pitch,
    .say {
      display: flex;
      flex-direction: column;
      max-inline-size: 62ch;
      margin-block-start: var(--space-12);
    }
    .pitch > .line {
      min-block-size: var(--idea-skeleton-pitch);
    }
    .pitch .wl-skeleton {
      block-size: var(--space-14);
    }
    .raised {
      min-block-size: var(--space-20);
      margin-block-start: var(--space-10);
    }
    .share {
      margin-block-start: calc(var(--space-20) + var(--space-2));
      padding-block-start: var(--space-18);
      box-shadow: var(--divider);
    }
    .bar {
      min-block-size: var(--idea-skeleton-share-row);
    }
    .track {
      inline-size: var(--idea-skeleton-track);
    }
    .share-line {
      min-block-size: var(--idea-skeleton-share-line);
      margin-block-start: var(--space-6);
    }
    .now {
      gap: var(--space-8);
      min-block-size: var(--space-20);
      margin-block-start: var(--space-16);
    }
    .health {
      margin-inline-end: var(--space-8);
    }
    .face {
      inline-size: var(--space-16);
      block-size: var(--space-16);
      border-radius: var(--radius-round);
    }
    .post {
      margin-inline-start: auto;
    }
    .say {
      margin-block-start: var(--space-6);
    }
    .say > .line {
      min-block-size: var(--idea-skeleton-say);
    }
    .small,
    .narrow {
      display: none;
    }
    /* Under 640, as the page: the title at 38 a line and the pitch at 25, each a line longer in a phone's column (not in a frame, whose column is wider: \`framed\`), the share's bar 140, the update's sentence on two lines. */
    @media (width < 640px) {
      :host {
        --idea-skeleton-title: var(--space-24);
        --idea-skeleton-title-line: calc(var(--lh-display-workspace) - var(--space-2));
        --idea-skeleton-pitch: calc(var(--lh-lead) + 1px);
        --idea-skeleton-track: 140px;
      }
      :host(:not(.framed)) :is(.title > .small, .line.small),
      .line.narrow {
        display: flex;
      }
    }
    /* The same narrow look in a preview, by its frame's width. */
    @container frame (width < 640px) {
      :host {
        --idea-skeleton-title: var(--space-24);
        --idea-skeleton-title-line: calc(var(--lh-display-workspace) - var(--space-2));
        --idea-skeleton-pitch: calc(var(--lh-lead) + 1px);
        --idea-skeleton-track: 140px;
      }
      :host(:not(.framed)) :is(.title > .small, .line.small),
      .line.narrow {
        display: flex;
      }
    }
  `,
})
export class IdeaSkeletonHead {}
