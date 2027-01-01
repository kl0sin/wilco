import { Component, computed, input } from '@angular/core';
import type { ChildCounts } from '@wilco/contracts';
import { epicHint, type IssueHint } from '../commands/issue-hints';
import { EpicTag } from '../ui/atoms/epic-tag';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { ShareBar } from '../ui/molecules/share-bar';
import { IdeaSkeletonHead, type IdeaShape } from './idea-skeleton-head';
import { IssueCrumbsSkeleton, type SkeletonCrumbs } from './issue-crumbs-skeleton';
import { SkeletonWords } from './skeleton-words';

/** The issue skeleton's header, as tall as the drawn header so nothing under it jumps when the issue arrives: on the page the crumbs as the page will draw them (`app-issue-crumbs-skeleton`, over the help's room as the page's strip is) and the help's room beside the heading (a frame has neither); for an idea's key the idea's header (`idea`); otherwise the key line, a title of two lines, the status row wrapping as the page's does (the pill, an epic's share, Send to, the two copies, Assigned to), and the follow line. Its own part only to keep each part's style under its budget; drawn by `app-issue-skeleton` alone. */
@Component({
  selector: 'app-issue-skeleton-head',
  imports: [
    EpicTag,
    IdeaSkeletonHead,
    IssueCrumbsSkeleton,
    IssueKey,
    PersonLabel,
    ShareBar,
    SkeletonWords,
  ],
  host: { '[class.framed]': 'framed()' },
  template: `
    @if (!framed()) {
      @if (crumbs(); as said) {
        <app-issue-crumbs-skeleton class="crumbs" [crumbs]="said" />
      } @else {
        <div class="crumbs line">
          <span class="wl-skeleton icon"></span><span class="wl-skeleton crumb-text"></span>
        </div>
      }
    }
    @if (idea(); as shape) {
      <app-idea-skeleton-head
        [class.framed]="framed()"
        [share]="shape.share"
        [last]="shape.last"
        [reader]="!!shape.reader"
        [words]="shape.words ?? null"
        [post]="shape.post !== false"
      />
    } @else {
      @if (hint()?.epic; as parent) {
        <!-- "· in" and the epic a row said, laid out unseen as the key line draws them (issue-keyline.css): a long name takes its lines. -->
        <div class="key keyline">
          <span><span class="wl-skeleton icon"></span></span
          ><app-skeleton-words class="said"
            ><app-issue-key size="sm" [key]="key()" /></app-skeleton-words
          ><span class="unseen">·</span><span class="unseen" i18n>in</span
          ><span class="wl-skeleton epic"><app-epic-tag class="unseen" [epic]="parent" /></span
          ><span class="presence-room"></span>
        </div>
      } @else {
        <div class="key">
          <span class="wl-skeleton icon"></span><span class="wl-skeleton key-text"></span>
        </div>
      }
      <div class="title">
        @if (hint(); as known) {
          <!-- The title the row said, in the title's type: it takes the title's lines, a bar on each. -->
          <app-skeleton-words class="words" [text]="known.title" />
        } @else {
          <span class="wl-skeleton" [style.--w]="'88%'"></span
          ><span class="wl-skeleton" [style.--w]="'46%'"></span>
        }
      </div>
      @let known = hint();
      <!-- What the row said is laid out unseen in the drawn row's type (the status's name, Send to's, Assigned to's), each box a bar, so the row wraps where the drawn one will. -->
      <div class="status">
        @if (known) {
          <span class="wl-skeleton pill named"
            ><span>{{ known.status.name }}</span></span
          >
        } @else {
          <span class="wl-skeleton pill"></span>
        }
        @if (known && epic()) {
          <!-- An epic's share, as its header draws it beside the status: the bar and its words, or "No issues yet" (minors round 5). -->
          <app-skeleton-words class="said share"
            ><app-share-bar [counts]="known.children ?? someShare"
          /></app-skeleton-words>
        }
        @if (known?.next; as next) {
          <span class="wl-skeleton send named"
            ><span i18n>Send to {{ next.name }}</span></span
          >
        } @else if (open() && known?.next !== null) {
          <span class="wl-skeleton send"></span>
        }
        <!-- A done issue has no line for the assistant to copy, only its branch name. -->
        <span class="copies">
          @if (open()) {
            <span class="copy"><span class="wl-skeleton"></span></span>
          }
          <span class="copy branch"><span class="wl-skeleton"></span></span>
        </span>
        @if (known && known.assignee !== undefined) {
          <app-skeleton-words class="said assigned"
            ><span i18n>Assigned to</span>&ngsp;<span class="who" [class.nobody]="!known.assignee"
              ><app-person-label [person]="known.assignee" [size]="22" /></span
          ></app-skeleton-words>
        } @else {
          <span class="wl-skeleton assignee"></span>
        }
      </div>
      <span class="wl-skeleton follow"></span>
    }
  `,
  styleUrl: './issue-keyline.css',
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
    .line,
    .key,
    .status,
    .copy {
      display: flex;
      align-items: center;
    }
    .line,
    .key {
      gap: var(--space-8);
    }
    .key {
      min-block-size: var(--space-20);
    }
    .unseen {
      visibility: hidden;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .epic {
      block-size: auto;
      min-inline-size: 0;
    }
    .epic > * {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
    }
    .presence-room {
      flex: none;
      inline-size: var(--keyline-end);
      margin-inline-start: auto;
    }
    .line {
      min-block-size: var(--control-sm);
    }
    /* The page header's crumb slot: 16 above the heading, as wide as the header (the help stands beside the heading only). */
    .crumbs {
      margin-block-end: var(--space-16);
      margin-inline-end: calc(-1 * var(--issue-skeleton-help));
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
      flex-direction: column;
      margin-block-start: var(--space-10);
    }
    /* The drawn title's type (issue-title.ts), its bars as tall as the two-line default's. */
    .words {
      --words-bar: var(--issue-skeleton-title);
      font-family: var(--font-display);
      font-size: var(--fs-display-issue);
      line-height: var(--lh-display-issue);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      text-wrap: pretty;
      overflow-wrap: anywhere;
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
    /* The words the row said, in the drawn pill's and Send to's type, between their glyphs (12 + 14 + 8) and the pill's chevron (8 + 10 + 12). */
    .named {
      inline-size: auto;
      box-sizing: border-box;
      padding: var(--space-6) calc(var(--space-12) + var(--space-8) + var(--space-10))
        var(--space-6) calc(var(--space-12) + var(--space-8) + var(--space-14));
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
      white-space: nowrap;
    }
    .send.named {
      padding-inline-end: var(--space-12);
      font-weight: var(--fw-ui);
    }
    .named > * {
      visibility: hidden;
    }
    .assigned {
      min-inline-size: 0;
    }
    .who {
      display: inline-flex;
      min-inline-size: 0;
      font-weight: var(--fw-semibold);
    }
    .nobody {
      font-weight: var(--fw-medium);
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
      .assigned {
        flex-basis: 100%;
      }
      .who {
        --value-label-white-space: normal;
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
      .assigned {
        flex-basis: 100%;
      }
      .who {
        --value-label-white-space: normal;
      }
    }
  `,
})
export class IssueSkeletonHead {
  /** In a preview's frame: no crumbs' line and no help beside the heading, as the frame's header has neither. */
  readonly framed = input(false);
  /** What the page's crumbs will say (`SkeletonCrumbs`): they are laid out as the page will draw them; without them, one line of a crumb's bars. */
  readonly crumbs = input<SkeletonCrumbs | null>(null);
  /** A key known to be an idea's: the idea's header under the crumbs (`app-idea-skeleton-head`) instead of an issue's. */
  readonly idea = input<IdeaShape | null>(null);
  /** What a row the person saw says of the issue (`IssueHints`): the title takes its lines and the status row its words, an epic's its share from the row's counts; a done issue's row, or one the person may not work on, has neither Send to nor the line to copy. Without one, a title of two lines and an open issue's row. */
  readonly hint = input<IssueHint | null>(null);
  protected readonly epic = computed(() => {
    const hint = this.hint();
    return !!hint && epicHint(hint);
  });
  /** An epic's counts no row said (For you's, a board's card): a share of two digits, as most epics have, so the words take their usual room. */
  protected readonly someShare: ChildCounts = { todo: 3, inProgress: 0, done: 2 };
  /** The issue's key, as the crumbs say it. */
  protected readonly key = computed(() => {
    const said = this.crumbs();
    return said && !said.idea ? said.key : '';
  });
  protected readonly open = computed(
    () => this.hint()?.status.category !== 'done' && this.hint()?.may !== false,
  );
}
