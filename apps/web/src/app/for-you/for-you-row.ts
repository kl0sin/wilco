import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYouItem } from '@wilco/contracts';
import { faceOf, reasonOf, releaseWords, waitingOf } from '../session/for-you-words';
import { LinkDirective } from '../ui/atoms/link';
import { calendarDays } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Face } from '../ui/atoms/face';
import { Mark } from '../ui/atoms/mark';
import { RequestMark } from '../ui/atoms/request-mark';
import { IssueKey } from '../ui/atoms/issue-key';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { ListRow } from '../ui/molecules/list-row';

/** One row of For you (For you design, "The page": the row), on the host `li.wl-row` of a `ul.wl-list`: built from the lists' own parts, never a card. The first line holds the status glyph (an idea's Ideas glyph), the key, the title (the row's stretched link to the issue's or the idea's page, both `/issues/<key>`) and the newest act's time; the second the last actor's face and the reason in words, or, once the person acted on it in the pane, what they did ("You commented at 09:41"). The link is an opener of the issue preview (`data-peek`), current while the pane shows it. A row not opened yet (or whose mention still waits) has its title at 600, the rest at 400 in `--text2`, the change a colour fade; no mark on a row. Nothing is cut while the list is whole: the title and the reason wrap; under 560 px of the list's room the title takes the whole first line, the key and time go under it. Beside the docked pane the list is narrower and a row takes the form its room gives it, words whole (the owner chose whole words over rows that keep their height, 2026-12-01). The list (`ul`) may lay the rows on its own grid as a subgrid: the page does, so the keys line up. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appForYouRow]',
  imports: [
    RouterLink,
    ListRow,
    CustomerFace,
    Face,
    IssueKey,
    Mark,
    RequestMark,
    StatusGlyph,
    TypeIcon,
    RelativeTimePipe,
    LinkDirective,
  ],
  host: {
    class: 'wl-row',
    '[class.unread]': 'unread()',
    '[attr.data-for-you]': 'item().issue.key',
  },
  template: `
    @let issue = item().issue;
    <span class="glyph">
      @if (issue.kind === 'idea') {
        <app-type-icon [icon]="'idea'" [name]="issue.type.name" />
      } @else {
        <app-status-glyph [color]="issue.status.color" />
      }
    </span>
    <app-issue-key class="key" size="sm" [key]="issue.key" [id]="ids().key" />
    <a
      appListRow
      class="title"
      [routerLink]="['/issues', issue.key]"
      [attr.data-peek]="issue.key"
      [attr.aria-current]="open() ? 'true' : null"
      [details]="ids().all"
      >{{ issue.title }}
      @if (issue.customer; as company) {
        <!-- A request's company mark after the title's last word (Customer Service design, For you); said in the link's description. -->
        <app-request-mark class="request" aria-hidden="true" [mark]="company" /><span
          class="tw:sr-only"
          [id]="ids().request"
          i18n
          >Request of {{ company }}.</span
        >
      }
    </a>
    <!-- An idea's place stands with the row's own facts, before the time, never inside the reason (Ideas per project design, "For you"). -->
    <span class="when">
      @if (place(); as place) {
        <span class="place" [id]="ids().place">{{ place }}</span>&ngsp;·&ngsp;
      }
      <time [id]="ids().when" [attr.datetime]="item().at">{{
        item().at | relativeTime
      }}</time></span
    >
    <p class="why" [id]="ids().why">
      <!-- Once the person acted, the reason keeps its room unseen and the act's line stands over it, so the row keeps its height and nothing under it moves. -->
      <span class="said" [class.gone]="line()" [attr.aria-hidden]="line() ? 'true' : null">
        @if (face(); as face) {
          @if (item().acts.at(-1)?.viaPortal) {
            <!-- A customer's act in the portal: their dashed face, never a colleague's. -->
            <app-customer-face [name]="face.name" [size]="20" />
          } @else {
            <app-face [person]="face" [size]="16" decorative />
          }
        } @else if (item().acts.length) {
          <!-- An act without a person is wilco's own (a code rule's move, a sprint's end): its mark, as Activity draws it. -->
          <app-mark tone="ink" [size]="16" />
        }
        <span class="words">
          <span class="reason">
            <!-- No white space around a part: a strong part may be followed by a comma (the late request). -->
            @for (part of reason(); track $index) {
              @if (part.strong) {
                <b>{{ part.text }}</b>
              } @else {
                <ng-container>{{ part.text }}</ng-container>
              }
            }
          </span>
          @if (asking()) {
            <!-- Rule (c): the quiet release, text and not a pill, above the row's link; a space before it, so wrapped to a line of its own it starts on the text's column. -->
            &ngsp;<button
              type="button"
              appLink
              class="release"
              [attr.aria-keyshortcuts]="xKey"
              [attr.tabindex]="line() ? -1 : null"
              (click)="release.emit(item().issue.key)"
            >
              {{ nothing }}
            </button>
          }
        </span>
      </span>
      @if (line(); as words) {
        <span class="acted">{{ words }}</span>
      }
    </p>
  `,
  styles: `
    /* --for-you-key is public: the narrowest key column; a longer key widens its own row's. */
    :host {
      --for-you-key: 64px;
      --for-you-glyph: 14px;
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns:
        var(--for-you-glyph) minmax(var(--for-you-key), max-content) minmax(0, 1fr)
        var(--for-you-when, auto);
      column-gap: var(--space-10);
      row-gap: var(--space-2);
      align-items: baseline;
      padding: var(--space-10) var(--space-20) var(--space-12);
    }
    .glyph {
      display: flex;
      align-self: center;
    }
    .title {
      min-inline-size: 0;
      font-weight: var(--fw-regular);
      color: var(--text2);
      text-wrap: pretty;
      transition: color var(--dur-fast) var(--curve-out);
    }
    .request {
      display: inline-flex;
      margin-inline-start: var(--space-8);
      vertical-align: middle;
    }
    :host(.unread) .title {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .when {
      justify-self: end;
      font-family: var(--font-mono);
      font-size: var(--fs-mono-xs);
      line-height: var(--lh-mono-xs);
      color: var(--text3);
      white-space: nowrap;
    }
    .place {
      font-family: var(--font-sans);
      font-size: var(--fs-small);
    }
    .when time {
      white-space: nowrap;
    }
    .why {
      grid-column: 3 / -1;
      display: grid;
      min-inline-size: 0;
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      text-wrap: pretty;
    }
    .why > * {
      grid-area: 1 / 1;
    }
    .said {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
    }
    .said.gone {
      visibility: hidden;
    }
    .why app-face,
    .why app-customer-face,
    .why app-mark {
      margin-block-start: var(--space-2);
    }
    .why span {
      min-inline-size: 0;
    }
    /* At the end of the sentence, in its line's height (its 24 px target overhangs the 18 px line), above the row's link. */
    .release {
      position: relative;
      z-index: var(--z-content);
      margin-block: calc((var(--lh-small) - var(--space-24)) / 2);
      color: var(--text2);
    }
    .why b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    /* A narrow list (a phone, or a pane beside it): the title on its own line, the key and time under it, then the reason. */
    @container for-you-list (width < 560px) {
      :host {
        grid-template-columns: auto minmax(0, 1fr);
        padding-inline: var(--space-16);
      }
      .glyph {
        display: none;
      }
      .title {
        grid-row: 1;
        grid-column: 1 / -1;
      }
      .key {
        grid-row: 2;
      }
      /* A long place breaks rather than run past the row's edge; the time stays whole. */
      .when {
        grid-row: 2;
        justify-self: start;
        min-inline-size: 0;
        white-space: normal;
      }
      .place {
        overflow-wrap: anywhere;
      }
      .why {
        grid-row: 3;
        grid-column: 1 / -1;
      }
    }
  `,
})
export class ForYouRow {
  readonly item = input.required<ForYouItem>();
  /** The person looking: their own token's acts read "You …, over MCP". */
  readonly me = input.required<string>();
  /** The pane shows this row's issue: its link is current, the row in the list's open fill. */
  readonly open = input(false);
  /** Opened during the visit (the pane, a walk): quiet in place, whatever the read said. */
  readonly opened = input(false);
  /** An idea's place, when the person reads more than one Ideas: "in Dispatch's ideas" before the time, on the row's first line. */
  readonly place = input<string | null>(null);
  /** What the person did on it during the visit ("You commented at 09:41"), in place of the reason. */
  readonly acted = input<string | null>(null);
  /** What the person did on the row during the visit, said in place of its reason ("You stopped following it"); null keeps the reason. */
  readonly said = input<string | null>(null);
  /** "Nothing to answer" pressed on the row. */
  readonly release = output<string>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly nothing = releaseWords.button;
  protected readonly xKey = 'X';
  /** The one line that stands in place of the reason: the follow words when F was pressed on the row, else the act in the pane. */
  protected readonly line = computed(() => this.said() ?? this.acted());
  /** A mention still waits on the person: none once they acted on the row during the visit (an answer, or Nothing to answer). */
  protected readonly waiting = computed(() => this.item().waits !== null && this.acted() === null);
  /** Opened and still waiting: the reason says since when, with Nothing to answer. */
  protected readonly asking = computed(
    () => this.waiting() && (this.item().opened || this.opened()),
  );
  /** Not opened since its newest act, or a mention still waits: the title at 600. */
  protected readonly unread = computed(
    () => !(this.item().opened || this.opened()) || this.waiting(),
  );
  protected readonly reason = computed(() => {
    const since = this.item().waits?.since;
    if (this.asking() && since) {
      const at = new Date(since);
      const now = this.now();
      const pad = (value: number) => String(value).padStart(2, '0');
      // "since 08:52" today; "since yesterday", "since Fri 27 Nov" before.
      const time =
        calendarDays(at, now) === 0
          ? `${pad(at.getHours())}:${pad(at.getMinutes())}`
          : relativeTime(at, now, this.locale);
      return waitingOf(this.item(), this.me(), time) ?? reasonOf(this.item(), this.me());
    }
    return reasonOf(this.item(), this.me());
  });
  protected readonly face = computed(() => faceOf(this.item()));
  protected readonly ids = computed(() => {
    const base = `wl-fy-${this.item().issue.key}`;
    const ids = {
      key: `${base}-key`,
      place: `${base}-place`,
      when: `${base}-when`,
      why: `${base}-why`,
      request: `${base}-request`,
    };
    const place = this.place() ? ` ${ids.place}` : '';
    const request = this.item().issue.customer ? ` ${ids.request}` : '';
    return { ...ids, all: `${ids.key}${request}${place} ${ids.when} ${ids.why}` };
  });
}
