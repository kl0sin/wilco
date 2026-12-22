import { Component, ElementRef, computed, effect, input, signal, viewChild } from '@angular/core';
import type { IssueHint } from '../commands/issue-hints';
import { IdeaSkeletonHead, type IdeaShape } from './idea-skeleton-head';

/** The issue skeleton's header, as tall as the drawn header so nothing under it jumps when the issue arrives: on the page the crumbs' line and the help's room beside the heading (a frame has neither); for an idea's key the idea's header (`idea`); otherwise the key line, a title of two lines, the status row wrapping as the page's does (the pill, Send to, the two copies, Assigned to), and the follow line. Its own part only to keep each part's style under its budget; drawn by `app-issue-skeleton` alone. */
@Component({
  selector: 'app-issue-skeleton-head',
  imports: [IdeaSkeletonHead],
  host: { '[class.framed]': 'framed()' },
  template: `
    @if (!framed()) {
      <div class="crumbs">
        <span class="wl-skeleton icon"></span><span class="wl-skeleton crumb-text"></span>
      </div>
    }
    @if (idea(); as shape) {
      <app-idea-skeleton-head
        [class.framed]="framed()"
        [share]="shape.share"
        [last]="shape.last"
        [reader]="!!shape.reader"
      />
    } @else {
      <div class="key">
        <span class="wl-skeleton icon"></span><span class="wl-skeleton key-text"></span>
      </div>
      <div class="title">
        @if (hint(); as known) {
          <!-- The title the row said, unseen in the title's type: it takes the title's lines, and a bar stands on each. -->
          <span #words class="words">{{ known.title }}</span>
        }
        @for (width of bars(); track $index) {
          <span class="wl-skeleton" [style.--w]="width" [style.--line]="$index"></span>
        }
      </div>
      <div class="status">
        <span class="wl-skeleton pill"></span>
        @if (!hint()?.done) {
          <span class="wl-skeleton send"></span>
        }
        <!-- A done issue has no line for the assistant to copy, only its branch name. -->
        <span class="copies">
          @if (!hint()?.done) {
            <span class="copy"><span class="wl-skeleton"></span></span>
          }
          <span class="copy branch"><span class="wl-skeleton"></span></span>
        </span>
        <span class="wl-skeleton assignee"></span>
      </div>
      <span class="wl-skeleton follow"></span>
    }
  `,
  styles: `
    /* The sizes are the drawn header's for an open issue (2026-12-13), the pill frame 01's: the pill, Send to and the copies as wide together as a To do issue's (645), so the row wraps where its row does (the copies beside Send to at 1440, under it at 768). */
    :host {
      display: block;
      padding-inline-end: var(--issue-skeleton-help);
      --issue-skeleton-icon: 14px;
      --issue-skeleton-crumbs: 160px;
      --issue-skeleton-key: 52px;
      --issue-skeleton-title: 28px;
      --issue-skeleton-title-line: var(--lh-display-issue);
      --issue-skeleton-pill: 97px;
      --issue-skeleton-send: 163px;
      --issue-skeleton-copy: 193px;
      --issue-skeleton-branch: 172px;
      --issue-skeleton-assignee: 150px;
      --issue-skeleton-follow: 200px;
      --issue-skeleton-help: calc(var(--control-md) + var(--space-20));
    }
    :host(.framed) {
      padding-inline-end: 0;
    }
    .wl-skeleton {
      display: block;
      block-size: var(--space-12);
    }
    .crumbs,
    .key,
    .status,
    .copy {
      display: flex;
      align-items: center;
    }
    .crumbs,
    .key {
      gap: var(--space-8);
    }
    .key {
      min-block-size: var(--space-20);
    }
    .crumbs {
      min-block-size: var(--control-sm);
      margin-block-end: var(--space-16);
    }
    .crumb-text {
      inline-size: var(--issue-skeleton-crumbs);
    }
    .icon {
      inline-size: var(--issue-skeleton-icon);
      block-size: var(--issue-skeleton-icon);
      border-radius: var(--radius-xs);
    }
    .key-text {
      inline-size: var(--issue-skeleton-key);
    }
    .title {
      display: flex;
      position: relative;
      flex-direction: column;
      margin-block-start: var(--space-10);
    }
    /* The drawn title's type (issue-title.ts), unseen: as many lines as the title will take; the bars lie over them. */
    .words {
      visibility: hidden;
      font-family: var(--font-display);
      font-size: var(--fs-display-issue);
      line-height: var(--lh-display-issue);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      text-wrap: pretty;
      overflow-wrap: anywhere;
    }
    .words ~ .wl-skeleton {
      position: absolute;
      inset-inline-start: 0;
      inset-block-start: calc(var(--line) * var(--issue-skeleton-title-line));
    }
    /* Each line's bar centred on the title's line height. */
    .title > .wl-skeleton {
      inline-size: var(--w);
      block-size: var(--issue-skeleton-title);
      margin-block: calc((var(--issue-skeleton-title-line) - var(--issue-skeleton-title)) / 2);
    }
    .status {
      flex-wrap: wrap;
      gap: var(--space-8) var(--space-12);
      margin-block-start: var(--space-16);
    }
    .pill,
    .send {
      inline-size: var(--issue-skeleton-pill);
      block-size: var(--control-md);
      border-radius: var(--radius-pill);
    }
    .send {
      inline-size: var(--issue-skeleton-send);
    }
    /* The two quiet copies: each a ghost button's box (md, its words 14 in from each side). */
    .copies {
      display: inline-flex;
      flex-wrap: wrap;
    }
    .copy {
      box-sizing: border-box;
      inline-size: var(--issue-skeleton-copy);
      block-size: var(--control-md);
      padding-inline: var(--space-14);
    }
    .branch {
      inline-size: var(--issue-skeleton-branch);
    }
    .copy > * {
      flex: 1;
    }
    /* Assigned to's 22 (its face), on the row's line or on its own. */
    .assignee {
      inline-size: var(--issue-skeleton-assignee);
      block-size: var(--space-14);
      margin-block: var(--space-4);
    }
    /* The follow line's 28, 12 under the row. */
    .follow {
      inline-size: var(--issue-skeleton-follow);
      margin-block: calc(var(--space-12) + var(--space-8)) var(--space-8);
    }
    /* Under 640, as the page: the title in the section size, the help's 36, and the copies on their own line pulled back by the ghost button's 14 (Assigned to then under them). */
    @media (width < 640px) {
      .words {
        font-size: var(--fs-display-section);
        line-height: var(--lh-display-section);
      }
      :host {
        --issue-skeleton-title: var(--space-20);
        --issue-skeleton-title-line: var(--lh-display-section);
        --issue-skeleton-help: var(--space-36);
      }
      .copies {
        flex-basis: 100%;
        margin-inline-start: calc(-1 * var(--space-14));
      }
    }
    /* The same narrow look in a preview, by its frame's width (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .words {
        font-size: var(--fs-display-section);
        line-height: var(--lh-display-section);
      }
      :host {
        --issue-skeleton-title: var(--space-20);
        --issue-skeleton-title-line: var(--lh-display-section);
        --issue-skeleton-help: var(--space-36);
      }
      .copies {
        flex-basis: 100%;
        margin-inline-start: calc(-1 * var(--space-14));
      }
    }
  `,
})
export class IssueSkeletonHead {
  /** In a preview's frame: no crumbs' line and no help beside the heading, as the frame's header has neither. */
  readonly framed = input(false);
  /** A key known to be an idea's: the idea's header under the crumbs (`app-idea-skeleton-head`) instead of an issue's. */
  readonly idea = input<IdeaShape | null>(null);
  /** What a row the person saw says of the issue (`IssueHints`): the title takes its lines, and a done issue's row has neither Send to nor the line to copy. Without one, a title of two lines and an open issue's row. */
  readonly hint = input<IssueHint | null>(null);
  private readonly words = viewChild<ElementRef<HTMLElement>>('words');
  /** How many lines the unseen title takes, measured as it lays out. */
  private readonly lines = signal(2);
  /** A bar on each of the title's lines, the last one shorter. */
  protected readonly bars = computed(() => {
    const lines = this.hint() ? this.lines() : 2;
    return Array.from({ length: lines }, (_, at) => (at < lines - 1 ? '88%' : '46%'));
  });

  constructor() {
    effect((onCleanup) => {
      const words = this.words()?.nativeElement;
      if (!words || typeof ResizeObserver !== 'function') return;
      const count = () => {
        const line = parseFloat(getComputedStyle(words).lineHeight);
        if (line > 0) this.lines.set(Math.max(1, Math.round(words.offsetHeight / line)));
      };
      const observer = new ResizeObserver(count);
      observer.observe(words);
      onCleanup(() => observer.disconnect());
    });
  }
}
