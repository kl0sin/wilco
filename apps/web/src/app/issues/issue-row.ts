import { Component, booleanAttribute, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeIcon } from '../ui/atoms/type-icon';
import { ListRow } from '../ui/molecules/list-row';
import { LabelChips, labelSentence } from './label-chips';
import { isDone } from './placement';

let rows = 0;

/** The cells of one issue row (issue-list-c frames 02 and 13): type, the link (key and title), status, priority, size and the face. It lays out nothing itself: its cells take the columns of the list's grid (`IssueList`), so every row lines up. The link is the row's name ("FLT-1 Sign-in loop on tablets"), stretched over the row (`ListRow`) and described by the status, priority, size (when there is one) and assignee cells. The status has no column at 1280 (the owner's default, frame 02): it stays in the description, out of sight, and shows on the first line under 640 (frame 13). */
@Component({
  selector: 'app-issue-row',
  host: { '[class.compact]': 'compact()' },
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
  ],
  template: `
    @let item = this.item();
    @let ids = this.ids();
    @if (doneLead()) {
      <!-- A done row of a sprint (backlog-c frame 01, C2): the done glyph in the lead cell, where an open row has its handle, and the status said, since the row shows no status. -->
      <span class="lead" [id]="ids.status"
        ><app-status-glyph [color]="item.status.color" /><span class="tw:sr-only">{{
          item.status.name
        }}</span></span
      >
    }
    <app-type-icon class="type" [icon]="item.type.icon" [name]="item.type.name" />
    <!-- Out of sight in the key column: it keeps the column as wide as the project key and four digits, so the titles do not move when Show more brings FLT-100 after FLT-99. -->
    <app-issue-key class="key-sizer" size="sm" aria-hidden="true" [key]="sizerKey()" />
    <a
      class="link"
      appListRow
      [details]="ids.details"
      [routerLink]="['/issues', item.key]"
      [attr.aria-keyshortcuts]="keyShortcuts()"
      ><app-issue-key class="key" size="sm" [key]="item.key" />&ngsp;<span class="title-cell"
        ><span class="title" [class.quiet]="doneLead()">{{ item.title }}</span>
        @if (labelled()) {
          <!-- Words after the title, out of the link's name (hidden from screen readers), said in its description. -->
          <app-label-chips class="labels" [labels]="item.labels" [issueKey]="item.key" />
        }</span
    ></a>
    @if (labelled()) {
      <span class="tw:sr-only" [id]="ids.labels">{{ labelWords() }}</span>
    }
    <!-- A part the list puts in the lead cell (the backlog's handle, plan decision 28): after the link, so the tab order is link then handle and it paints over the link's stretched hit area. -->
    <ng-content select="[issueRowLead]" />&ngsp;
    @if (showStatus()) {
      <span class="status tw:sr-only tw:max-narrow:not-sr-only" [id]="ids.status"
        ><app-status-label [status]="item.status" /></span
      >&ngsp;
    }
    <span class="priority" [id]="ids.priority"
      ><app-priority-glyph [priority]="item.priority" [always]="!compact()" named
    /></span>
    @if (item.size; as size) {
      <span class="size" [id]="ids.size"><app-size-chip [size]="size" /></span>&ngsp;
    }
    <!-- Said as "Assigned to Piotr" (the face alone would leave it open whose face it is); no person is the empty face, named "Unassigned". -->
    <span class="face" [id]="ids.face">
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
  `,
  styles: `
    :host {
      display: contents;
    }
    .type {
      grid-column: type;
      display: flex;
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
    /* The title, then its labels in a box as wide as they need up to the cap (board-labels prototype: 300 px, 24vw; and never more than 40 % of the cell, so a narrow list keeps its titles readable): the title is cut first. */
    .title-cell {
      --row-labels: min(clamp(0px, 24vw, 300px), 40%);
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-inline-size: 0;
    }
    .title {
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: var(--fw-medium);
    }
    .labels {
      flex: none;
      max-inline-size: var(--row-labels);
    }
    .title.quiet {
      color: var(--text3);
    }
    .lead {
      grid-column: lead;
      display: flex;
      justify-content: center;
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
    .face {
      grid-column: face;
      justify-content: flex-end;
      --value-label-gap: 0;
    }
    /* Two lines: type, key, status and face, then up to two lines of title under them (frame 13), on the named lines of the list's two-line grid (the backlog's has a lead column before them, backlog-c frame 24). Priority and size are in the issue. */
    @media (width < 640px) {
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
      /* A cut label beside a cut title helps neither: the link still says them. */
      .labels {
        display: none;
      }
      .title {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        white-space: normal;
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
      .key-sizer {
        display: none;
      }
    }
    /* A narrow card (a sprint pane at 1024): the title keeps its room, priority and size are in the issue (backlog-c frame 21). Compact rows only, as the list's columns. */
    @container issue-list (width < 420px) {
      :host(.compact) .priority,
      :host(.compact) .size,
      :host(.compact) .labels {
        display: none;
      }
    }
  `,
})
export class IssueRow {
  readonly item = input.required<IssueListItem>();
  /** False in the backlog's lists, which show no status (plan decision 28): it leaves the row and its description. */
  readonly showStatus = input(true);
  /** The backlog's rows (the list's compact density): the priority for High and Highest only (backlog-c frame 01; the issue list draws every level), a done row's glyph in the lead cell, and no priority or size in a narrow card. */
  readonly compact = input(false, { transform: booleanAttribute });
  /** The keys that move the row (the backlog's Alt+ArrowUp and Alt+ArrowDown, plan decision 30), on its link; a done row has none (decision 38). */
  readonly shortcuts = input<string | null>(null);
  /** The issue's labels after its title (the backlog's rows, board-labels prototype): words, dropped below 640 px and in a narrow card, always in the link's description. */
  readonly withLabels = input(false, { transform: booleanAttribute });
  protected readonly labelled = computed(() => this.withLabels() && this.item().labels.length > 0);
  protected readonly labelWords = computed(() => labelSentence(this.item().labels));
  protected readonly keyShortcuts = computed(() => (isDone(this.item()) ? null : this.shortcuts()));
  /** A done row of the compact lists, which show no status: its glyph goes in the lead cell and its title is quiet. */
  protected readonly doneLead = computed(
    () => this.compact() && !this.showStatus() && isDone(this.item()),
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
    };
    const details = [
      this.showStatus() || this.doneLead() ? ids.status : null,
      ids.priority,
      this.item().size ? ids.size : null,
      ids.face,
      this.labelled() ? ids.labels : null,
    ];
    return { ...ids, details: details.filter((id) => id !== null).join(' ') };
  });
}
