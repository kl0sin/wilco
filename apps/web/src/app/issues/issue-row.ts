import { Component, LOCALE_ID, booleanAttribute, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { EpicRef, IssueListItem, ProjectDetail } from '@wilco/contracts';
import type { IssueSeed } from '../commands/issue-seed';
import { FOOT_LINES } from '../session/for-you.client';
import { footsIt } from '../session/for-you-words';
import { EpicTag } from '../ui/atoms/epic-tag';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { RequestMark } from '../ui/atoms/request-mark';
import { RequestTime } from '../ui/atoms/request-time';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeIcon } from '../ui/atoms/type-icon';
import { NOW } from '../ui/format/now';
import { requestSentence, requestStateWords, requestTime } from '../ui/format/request-time';
import { ListRow } from '../ui/molecules/list-row';
import { FootLine } from './foot-line';
import { LabelChips, labelSentence } from './label-chips';
import { isDone } from './placement';

let rows = 0;

/** What a row hands the preview for its header (issue preview design, call 34): its key, title, status, type, assignee and epic, with the view's project. None for an epic, whose share bar its row cannot draw, so the header would grow when the epic lands: an epic opens on the whole skeleton. */
export function rowSeed(item: IssueListItem, project: ProjectDetail): IssueSeed | null {
  if (item.type.level === 'epic') return null;
  const { key, title, status, type, assignee, parent, epicColor } = item;
  return { key, title, status, type, assignee, parent, epicColor, project };
}

/** The cells of one issue row (issue-list-c frames 02 and 13): type, the link (key and title), status, priority, size and the face. Its cells take the columns of the list's grid (`IssueList`), so every row lines up; only the title's cell lays out its own: the title, then the meta (labels, the Epic column) at its end, or on a line under the title where the title would keep less than its measure. The link is the row's name ("FLT-1 Sign-in loop on tablets"), stretched over the row (`ListRow`) and described by the status, priority, size (when there is one) and assignee cells. The status has no column at 1280 (the owner's default, frame 02): it stays in the description, out of sight, and shows on the first line under 640 (frame 13). */
@Component({
  selector: 'app-issue-row',
  host: {
    '[class.compact]': 'compact()',
    '[class.status-lead]': 'statusLead()',
    '[class.footed]': '!!line()',
  },
  imports: [
    RouterLink,
    ListRow,
    IssueKey,
    TypeIcon,
    StatusLabel,
    StatusGlyph,
    PriorityGlyph,
    SizeChip,
    PersonLabel,
    LabelChips,
    EpicTag,
    FootLine,
    RequestMark,
    RequestTime,
  ],
  template: `
    @let item = this.item();
    @let ids = this.ids();
    @if (statusLead()) {
      <!-- Every row of an epic's page: the status glyph in the lead cell, and the status said, since the row shows no status. -->
      <span class="lead" [id]="ids.status"
        ><app-status-glyph [color]="item.status.color" /><span class="tw:sr-only">{{
          item.status.name
        }}</span></span
      >
    } @else if (doneLead()) {
      <!-- A done row of a sprint (the backlog's lists have no lead column): its title quiet and its status said, as the issue list says it; the type glyph keeps its place. -->
      <span class="tw:sr-only" [id]="ids.status">{{ item.status.name }}</span>
    }
    <!-- An epic's glyph in its own colour, on the same box as every type (an epic's own row in One list is told by its quiet title, not by a tile). -->
    <app-type-icon
      class="type"
      [icon]="item.type.icon"
      [name]="item.type.name"
      [color]="item.epicColor"
    />
    <!-- Out of sight in the key column: it keeps the column as wide as the project key and four digits, so the titles do not move when Show more brings FLT-100 after FLT-99. -->
    <app-issue-key class="key-sizer" size="sm" aria-hidden="true" [key]="sizerKey()" />
    <a
      class="link"
      appListRow
      [details]="ids.details"
      [routerLink]="['/issues', item.key]"
      [attr.aria-keyshortcuts]="keyShortcuts()"
      [attr.data-peek]="peek() ? item.key : null"
      [attr.aria-current]="open() ? 'true' : null"
      ><app-issue-key class="key" size="sm" [key]="item.key" />&ngsp;<span class="title-cell"
        ><span class="title" [class.quiet]="quiet()"
          >{{ item.title }}
          @if (epic() === 'after' && item.parent; as parent) {
            <!-- A sprint's row: the epic's glyph after the title's last word, so it never takes a line of its own. -->
            <app-epic-tag class="after" [epic]="parent" name="hidden" />
          }
          @if (item.customer; as request) {
            <!-- Under 640 px the mark and the time follow the title's last word, as the epic's glyph does. -->
            <span class="request narrow-request" aria-hidden="true"
              ><app-request-mark [mark]="request.company" />
              @if (requestTime(); as time) {
                <app-request-time [time]="time" />
              }
            </span>
          }
        </span>
        @if (labelled() || epicColumn() || item.customer) {
          <!-- The meta after the title (labels, then the Epic column): at the cell's end while the title keeps its measure beside it, else on a line of its own under the title. -->
          <span class="meta">
            @if (item.customer; as request) {
              <!-- A request's mark and time lead the meta (Customer Service design, "Keeping requests in sight"); the labels give way before them, which never go. On the issue list a request with no time says its state. -->
              <span class="request" aria-hidden="true"
                ><app-request-mark [mark]="request.company" />
                @if (requestTime(); as time) {
                  <app-request-time [time]="time" />
                } @else if (showStatus()) {
                  <span class="request-state">{{ stateWords(request.state) }}</span>
                }
              </span>
            }
            @if (labelled()) {
              <!-- Words after the title, out of the link's name (hidden from screen readers), said in its description. -->
              <app-label-chips
                class="labels"
                [labels]="item.labels"
                [issueKey]="item.key"
                [giveWay]="!!item.customer"
              />
            }
            @if (epicColumn()) {
              <!-- The Epic column (epics design): the meta's last box, as wide on every row, so the tags line up. A row with no epic keeps it empty only beside labels, so the labels line up; an epic's own row has none. -->
              <span class="epic">
                @if (item.parent; as parent) {
                  <app-epic-tag class="wide" [epic]="parent" />
                }
              </span>
            }
          </span>
        }</span
    ></a>
    @if (item.parent; as parent) {
      @if (epic()) {
        <!-- Under 640 the row's first line: the glyph alone, at the end of the key's cell, so the row does not grow. -->
        <app-epic-tag class="narrow" [epic]="parent" name="hidden" />
        <span class="tw:sr-only" [id]="ids.epic" i18n>Epic: {{ parent.title }}.</span>
      }
    }
    @if (labelled()) {
      <span class="tw:sr-only" [id]="ids.labels">{{ labelWords() }}</span>
    }
    @if (item.customer; as request) {
      <span class="tw:sr-only" [id]="ids.request">{{ requestWords() }}</span>
    }
    <!-- A part the list puts in the row (the backlog's Move to button, plan decision 28): after the link, so the tab order is link then button and it paints over the link's stretched hit area. -->
    <ng-content select="[issueRowLead]" />&ngsp;
    @if (showStatus()) {
      <span class="status tw:sr-only tw:max-narrow:not-sr-only" [id]="ids.status"
        ><app-status-label [status]="item.status" /></span
      >&ngsp;
    }
    @if (!statusLead()) {
      <!-- The epic page's rows draw no priority (epics design: status glyph, type glyph, key, title, size, face); its column stays, so size and face keep their places. -->
      <span class="priority" [class.kept]="!!ownEpic()" [id]="ids.priority"
        ><app-priority-glyph [priority]="item.priority" [always]="!compact()" named
      /></span>
    }
    @if (item.size; as size) {
      <span class="size" [id]="ids.size"><app-size-chip [size]="size" /></span>&ngsp;
    }
    <!-- Said as "Assigned to Piotr" (the face alone would leave it open whose face it is); no person is the empty face, named "Unassigned". -->
    <span class="face" [class.kept]="!!ownEpic()" [id]="ids.face">
      @if (item.assignee; as who) {
        <span class="tw:sr-only" i18n>Assigned to {{ who.name }}</span>
      }
      <app-person-label
        [person]="item.assignee"
        [size]="22"
        faceOnly
        [attr.aria-hidden]="item.assignee ? 'true' : null"
      />
    </span>
    @if (line(); as line) {
      <!-- What needs the person, a second line under the title (For you design, "The foot line on the work"), said in the link's description. -->
      <app-foot-line class="row" [id]="ids.foot" [item]="line" [faceSize]="0" />
    }
  `,
  styles: `
    :host {
      /* The Epic column: 200 px in the issue list, 150 px in the backlog (epics design). */
      --row-epic: 200px;
      /* The title's measure: the least it keeps beside the meta (about 40 characters); a cell with less room puts the meta on a line under it. */
      --row-measure: 36ch;
      /* The labels' widest box on the title's line (board-labels prototype). */
      --row-labels: 300px;
      display: contents;
    }
    :host(.compact) {
      --row-epic: 150px;
    }
    /* Public --issue-row-type-inset: room before the type glyph inside its cell, where a list with no lead column starts its rows' content (the backlog's, on its heads' edge). */
    .type {
      grid-column: type;
      display: flex;
      padding-inline-start: var(--issue-row-type-inset, 0);
    }
    /* The backlog's Move to button, with a pointer that hovers and from the split, stands over the face only while it holds keyboard focus or its menu is open (a mouse moves a row by dragging it), so it needs no column of its own; the face is still said in the link's description. */
    @media not ((width < 900px) or (hover: none)) {
      :host-context(li:has(app-backlog-handle :focus-visible, app-backlog-handle.open)) .face {
        opacity: 0;
      }
    }
    /* The key and the title on the list's own columns, so the key column is as wide as the widest key. */
    /* On the first row with the sizer under it (a link left to auto-placement would step down past the sizer's cell). */
    .link {
      grid-row: 1;
      grid-column: key-start / title-end;
      display: grid;
      grid-template-columns: subgrid;
      align-items: center;
      min-inline-size: 0;
    }
    /* The title takes the free room; the meta (labels, the Epic column) takes what it needs at the cell's end, so its tags line up row under row. Where the title would keep less than its measure beside it, the meta wraps to a line of its own under the title, on the title's start (the owner, 2026-12-05: a long title with three labels and an epic wrapped to six lines). 10 px over and under the cell, so a long title does not touch the rows' hairlines and a one-line row stays 44 px; a row with a foot line has its own 10 px over its first line (below). */
    .title-cell {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-10);
      min-inline-size: 0;
    }
    :host(:not(.footed)) .title-cell {
      padding-block: var(--space-10);
    }
    /* The title wraps, whole words on as many lines as it needs, never ending in an ellipsis: the owner chose whole words over rows that keep their height (2026-12-01, beside a pane; 2026-12-05, everywhere). It asks for its measure, or its own width when shorter, so a short title keeps the meta on its line; it grows to its own width, and the room left after it pushes the meta to the end. */
    .title {
      flex: 1 1 min(var(--row-measure), 100%);
      max-inline-size: max-content;
      min-inline-size: 0;
      margin-inline-end: auto;
      overflow-wrap: break-word;
      font-weight: var(--fw-medium);
    }
    .title.quiet {
      color: var(--text3);
    }
    .after {
      margin-inline-start: var(--space-6);
      vertical-align: middle;
    }
    .meta {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-inline-size: 0;
    }
    .labels {
      max-inline-size: var(--row-labels);
    }
    /* Beside a request's mark the labels shrink first, to "+N", then nothing. */
    .request + .labels {
      flex: 0 1 auto;
      min-inline-size: 0;
    }
    .request {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: var(--space-8);
    }
    .request-state {
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
      white-space: nowrap;
    }
    .narrow-request {
      display: none;
    }
    .epic {
      flex: none;
      display: flex;
      inline-size: var(--row-epic);
    }
    .narrow {
      display: none;
    }
    /* A row with a foot line (For you): its first line keeps the row's top inset over the line under it. */
    :host(.footed) > :not(app-foot-line) {
      margin-block-start: var(--space-10);
    }
    /* An epic's own row: priority and face hidden, their columns kept. */
    .kept {
      visibility: hidden;
    }
    .lead {
      grid-column: lead;
      display: flex;
      justify-content: center;
    }
    /* The epic page's rows: the status glyph at the lead's end, so it stands on the card's inset as the sub-heads do. */
    :host(.status-lead) .lead {
      justify-content: flex-end;
    }
    .status {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .key-sizer {
      grid-column: key;
      grid-row: 1;
      visibility: hidden;
    }
    .priority,
    .size,
    .face {
      display: flex;
    }
    .priority {
      grid-column: priority;
    }
    .size {
      grid-column: size;
    }
    /* On the first line by name: the backlog's Move to button may stand in its cell, which would push an auto-placed face to a line of its own. */
    .face {
      grid-row: 1;
      grid-column: face;
      justify-content: flex-end;
      --value-label-gap: 0;
    }
    /* Two lines: type, key, status and face, then up to two lines of title under them (frame 13), on the named lines of the list's two-line grid (the backlog's has a lead column before them, backlog-c frame 24). Priority and size are in the issue. */
    @media (width < 640px) {
      :host(.footed) > :not(app-foot-line) {
        margin-block-start: 0;
      }
      :host(.status-lead) .lead {
        justify-content: center;
      }
      .type {
        grid-area: 1 / type;
      }
      .link {
        grid-area: 1 / type-start / 3 / face-end;
        grid-template-rows: subgrid;
      }
      .key {
        grid-area: 1 / key;
      }
      .title-cell {
        grid-area: 2 / type-start / 3 / face-end;
        display: block;
      }
      :host(:not(.footed)) .title-cell {
        padding-block: 0;
      }
      /* A cut label beside a cut title helps neither: the link still says them. */
      .meta {
        display: none;
      }
      .title {
        overflow-wrap: anywhere;
      }
      .status {
        grid-area: 1 / status;
        min-inline-size: 0;
        display: flex;
      }
      .face {
        grid-area: 1 / face;
      }
      .priority,
      .size,
      .key-sizer,
      .after {
        display: none;
      }
      .narrow-request {
        display: inline;
      }
      .narrow-request > * {
        margin-inline-start: var(--space-6);
        vertical-align: middle;
      }
      .narrow {
        display: inline-flex;
        grid-area: 1 / key;
        justify-self: end;
        pointer-events: none;
      }
    }
    /* The issue list's card while it keeps clear of the preview's pane (\`reserve\`, issue preview design, "On the issue list"): the title keeping its room as the card narrows; the Epic column goes first, under 760 px of card (its name is still said in the link's description; at 1440 its 200 px would wrap most titles onto two lines), then priority and size, as the list's columns. The same beside the docked help (\`.wl-with-help\`, shell.css), whose column narrows the card as the preview's clearance does. The list without a pane, and a phone's two-line rows, are as they were. */
    @container issue-list (width < 760px) {
      :host-context(.reserve) .epic,
      :host-context(.wl-with-help) .epic,
      :host-context(.reserve) .meta:not(:has(.labels)),
      :host-context(.wl-with-help) .meta:not(:has(.labels)) {
        display: none;
      }
    }
    @container issue-list (width < 420px) {
      :host-context(.reserve) .priority,
      :host-context(.reserve) .size,
      :host-context(.wl-with-help) .priority,
      :host-context(.wl-with-help) .size {
        display: none;
      }
    }
    /* A narrow card (a sprint pane at 1024): the title keeps its room, priority and size are in the issue (backlog-c frame 21). Compact rows only, as the list's columns. */
    @container issue-list (width < 420px) {
      :host(.compact) .priority,
      :host(.compact) .size,
      :host(.compact) .meta {
        display: none;
      }
    }
  `,
})
export class IssueRow {
  readonly item = input.required<IssueListItem>();
  /** False in the backlog's lists, which show no status (plan decision 28): it leaves the row and its description. */
  readonly showStatus = input(true);
  /** The backlog's rows (the list's compact density): the priority for High and Highest only (backlog-c frame 01; the issue list draws every level), a done row's title quiet, and no priority or size in a narrow card. */
  readonly compact = input(false, { transform: booleanAttribute });
  /** The keys that move the row (the backlog's Alt+ArrowUp and Alt+ArrowDown, plan decision 30), on its link; a done row has none (decision 38). */
  readonly shortcuts = input<string | null>(null);
  /** The issue's labels after its title (the backlog's rows, board-labels prototype): words, dropped below 640 px and in a narrow card, always in the link's description. */
  readonly withLabels = input(false, { transform: booleanAttribute });
  /** Where the row names its epic (epics design, "Where the tag goes"): in the Epic column (One list, the issue list), after the title with the name hidden (a sprint's rows), or nowhere (a project with no epic type). */
  readonly epic = input<'column' | 'after' | null>(null);
  /** One list's rows (epics design): an epic's own row is drawn quietly there, and only there. */
  readonly quietEpics = input(false, { transform: booleanAttribute });
  /** An epic's own row in One list: its title quiet, its priority and face hidden, no Epic column. */
  protected readonly ownEpic = computed((): EpicRef | null => {
    const { key, title, epicColor } = this.item();
    return this.quietEpics() && this.epic() === 'column' && epicColor
      ? { key, title, color: epicColor }
      : null;
  });
  private readonly lines = inject(FOOT_LINES, { optional: true });
  /** What needs the person on this issue, in the views that read it (For you design, "The foot line on the work"); null for what merely moved. */
  protected readonly line = computed(() => {
    const item = this.lines?.().get(this.item().key);
    return item && footsIt(item) ? item : null;
  });
  protected readonly labelled = computed(() => this.withLabels() && this.item().labels.length > 0);
  /** The Epic column's box: on a row with an epic, and empty beside labels, so they line up with the labels of the rows that have one; none on an epic's own row. */
  protected readonly epicColumn = computed(
    () => this.epic() === 'column' && !this.ownEpic() && (!!this.item().parent || this.labelled()),
  );
  protected readonly labelWords = computed(() => labelSentence(this.item().labels));
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly stateWords = requestStateWords;
  protected readonly requestTime = computed(() => {
    const request = this.item().customer;
    return request ? requestTime(request, this.now(), this.locale) : null;
  });
  /** "Request of Northwind. Waiting 19 h.": the mark and the time, drawn hidden from screen readers. */
  protected readonly requestWords = computed(() => {
    const request = this.item().customer;
    return request ? requestSentence(request, this.now(), this.locale) : '';
  });
  protected readonly keyShortcuts = computed(() => (isDone(this.item()) ? null : this.shortcuts()));
  /** The epic page's rows: every row leads with its status glyph (epics design "The web: the epic page"), and draws no priority. */
  readonly statusLead = input(false, { transform: booleanAttribute });
  /** The link opens the issue preview (`data-peek`, which the view's gesture takes): the issue list's rows only (issue preview design, "Which views open which frame"). */
  readonly peek = input(false, { transform: booleanAttribute });
  /** The row's issue is the one the preview shows: said as the current one (no ring, no colour: the list draws its fill). */
  readonly open = input(false, { transform: booleanAttribute });
  /** A done row of the compact lists, which show no status (its status is said), or any row with `statusLead` (its glyph goes in the lead cell). */
  protected readonly doneLead = computed(
    () => this.compact() && !this.showStatus() && (this.statusLead() || isDone(this.item())),
  );
  /** A done row's title, and an epic's own row in One list, are quiet. */
  protected readonly quiet = computed(
    () => (this.doneLead() && isDone(this.item())) || !!this.ownEpic(),
  );
  private readonly base = `wl-issue-row-${++rows}`;
  /** The project key and four digits: FLT-0000. */
  protected readonly sizerKey = computed(() => {
    const key = this.item().key;
    return `${key.slice(0, key.lastIndexOf('-'))}-0000`;
  });
  protected readonly ids = computed(() => {
    const base = this.base;
    const ids = {
      status: `${base}-status`,
      priority: `${base}-priority`,
      size: `${base}-size`,
      face: `${base}-face`,
      labels: `${base}-labels`,
      epic: `${base}-epic`,
      foot: `${base}-foot`,
      request: `${base}-request`,
    };
    const details = [
      this.item().customer ? ids.request : null,
      this.epic() && this.item().parent ? ids.epic : null,
      this.showStatus() || this.doneLead() ? ids.status : null,
      this.statusLead() ? null : ids.priority,
      this.item().size ? ids.size : null,
      ids.face,
      this.labelled() ? ids.labels : null,
      this.line() ? ids.foot : null,
    ];
    return { ...ids, details: details.filter((id) => id !== null).join(' ') };
  });
}
