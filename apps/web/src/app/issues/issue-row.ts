import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { IssueListItem } from '@wilco/contracts';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeIcon } from '../ui/atoms/type-icon';
import { ListRow } from '../ui/molecules/list-row';

let rows = 0;

/** The cells of one issue row (issue-list-c frames 02 and 13): type, the link (key and title), status, priority, size and the face. It lays out nothing itself: its cells take the columns of the list's grid (`IssueList`), so every row lines up. The link is the row's name ("FLT-1 Sign-in loop on tablets"), stretched over the row (`ListRow`) and described by the status, priority, size (when there is one) and assignee cells. The status has no column at 1280 (the owner's default, frame 02): it stays in the description, out of sight, and shows on the first line under 640 (frame 13). */
@Component({
  selector: 'app-issue-row',
  imports: [
    RouterLink,
    ListRow,
    IssueKey,
    TypeIcon,
    StatusLabel,
    PriorityGlyph,
    SizeChip,
    PersonLabel,
  ],
  template: `
    @let item = this.item();
    @let ids = this.ids();
    <app-type-icon class="type" [icon]="item.type.icon" [name]="item.type.name" />
    <!-- Out of sight in the key column: it keeps the column as wide as the project key and four digits, so the titles do not move when Show more brings FLT-100 after FLT-99. -->
    <app-issue-key class="key-sizer" size="sm" aria-hidden="true" [key]="sizerKey()" />
    <a class="link" appListRow [details]="ids.details" [routerLink]="['/issues', item.key]"
      ><app-issue-key class="key" size="sm" [key]="item.key" />&ngsp;<span class="title">{{
        item.title
      }}</span></a
    >&ngsp;
    <span class="status tw:sr-only tw:max-narrow:not-sr-only" [id]="ids.status"
      ><app-status-label [status]="item.status" /></span
    >&ngsp;
    <span class="priority" [id]="ids.priority"
      ><app-priority-glyph [priority]="item.priority" always named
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
    .title {
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      font-weight: var(--fw-medium);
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
    /* Two lines: type, key, status and face, then up to two lines of title under them (frame 13). Priority and size are in the issue. */
    @media (width < 640px) {
      .type {
        grid-area: 1 / 1;
      }
      .link {
        grid-area: 1 / 1 / 3 / -1;
        grid-template-rows: subgrid;
      }
      .key {
        grid-area: 1 / 2;
      }
      .title {
        grid-area: 2 / 1 / 3 / -1;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .status {
        grid-area: 1 / 3;
        min-inline-size: 0;
        display: flex;
      }
      .face {
        grid-area: 1 / 4;
      }
      .priority,
      .size,
      .key-sizer {
        display: none;
      }
    }
  `,
})
export class IssueRow {
  readonly item = input.required<IssueListItem>();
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
    };
    const details = [ids.status, ids.priority, this.item().size ? ids.size : null, ids.face];
    return { ...ids, details: details.filter((id) => id !== null).join(' ') };
  });
}
