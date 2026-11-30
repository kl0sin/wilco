import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYouItem } from '@wilco/contracts';
import { faceOf, reasonOf } from '../session/for-you-words';
import { Face } from '../ui/atoms/face';
import { IssueKey } from '../ui/atoms/issue-key';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { RelativeTimePipe } from '../ui/format/relative-time';
import { ListRow } from '../ui/molecules/list-row';

/** One row of For you (For you design, "The page": the row), on the host `li.wl-row` of a `ul.wl-list`: built from the lists' own parts, never a card. The first line holds the status glyph (an idea's Ideas glyph), the key, the title (the row's stretched link to the issue's or the idea's page, both `/issues/<key>`) and the newest act's time; the second the last actor's face and the reason in words. A row not opened yet (or whose mention still waits) has its title at 600, the rest at 400 in `--text2`, the change a colour fade; no mark on a row. Nothing is cut: the title and the reason wrap; under 560 px of list width the title takes the whole first line, the key and time go under it. The list (`ul`) may lay the rows on its own grid as a subgrid: the page does, so the keys line up. */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appForYouRow]',
  imports: [RouterLink, ListRow, Face, IssueKey, StatusGlyph, TypeIcon, RelativeTimePipe],
  host: { class: 'wl-row', '[class.unread]': 'unread()' },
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
    <a appListRow class="title" [routerLink]="['/issues', issue.key]" [details]="ids().all">{{
      issue.title
    }}</a>
    <time class="when" [id]="ids().when" [attr.datetime]="item().at">{{
      item().at | relativeTime
    }}</time>
    <p class="why" [id]="ids().why">
      @if (face(); as face) {
        <app-face [person]="face" [size]="16" decorative />
      }
      <span>
        @for (part of reason(); track $index) {
          @if (part.strong) {
            <b>{{ part.text }}</b>
          } @else {
            {{ part.text }}
          }
        }
      </span>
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
        auto;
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
    .why {
      grid-column: 3 / -1;
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      min-inline-size: 0;
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      text-wrap: pretty;
    }
    .why app-face {
      margin-block-start: var(--space-2);
    }
    .why span {
      min-inline-size: 0;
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
      .when {
        grid-row: 2;
        justify-self: start;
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
  /** Not opened since its newest act, or a mention still waits: the title at 600. */
  protected readonly unread = computed(() => !this.item().opened || this.item().waits !== null);
  protected readonly reason = computed(() => reasonOf(this.item(), this.me()));
  protected readonly face = computed(() => faceOf(this.item()));
  protected readonly ids = computed(() => {
    const base = `wl-fy-${this.item().issue.key}`;
    const ids = { key: `${base}-key`, when: `${base}-when`, why: `${base}-why` };
    return { ...ids, all: `${ids.key} ${ids.when} ${ids.why}` };
  });
}
