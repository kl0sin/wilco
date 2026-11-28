import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { DeletedIssueItem } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { TypeIcon } from '../ui/atoms/type-icon';
import { sentenceTime } from '../ui/format/relative-time';
import { ListRow } from '../ui/molecules/list-row';

let rows = 0;

/** One deleted issue in Settings, Deleted issues (deleted issues design, "The card"): the issue list's row on its `li` (`wl-row`: its hover, divider and ring), its cells on the list's grid (deleted-list.css): the type glyph, the key and the title inside the stretched link, the deleter's face and name, the time, and the row's end: Restore, nothing in an archived project, or "Cannot be restored" when its status or type was retired. The link is named by the key and title and described by "Deleted by Anna K. 2 hours ago." (the time in a sentence, "When, in a sentence"). Presentational: the section sends the restore. */
@Component({
  // An attribute component on the `li`, so the row stays a direct child of its `ul.wl-list` and takes the list's grid, and so it is the box that carries its view-transition name while it leaves or returns, as `LinkRow`.
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'li[appDeletedRow]',
  host: { class: 'wl-row', '[attr.inert]': "inert() ? '' : null" },
  imports: [RouterLink, ListRow, IssueKey, TypeIcon, PersonLabel, ButtonDirective],
  template: `
    @let item = this.item();
    <app-type-icon class="type" [icon]="item.type.icon" [name]="item.type.name" />
    <!-- Out of sight in the key column, as the issue list's: it keeps the column as wide as the project key and four digits, so the titles do not move when the widest key leaves. -->
    <app-issue-key class="key-sizer" size="sm" aria-hidden="true" [key]="sizerKey()" />
    <a class="link" appListRow [details]="details()" [routerLink]="['/issues', item.key]"
      ><app-issue-key class="key" size="sm" [key]="item.key" />&ngsp;<span
        class="title"
        [title]="item.title"
        >{{ item.title }}</span
      ></a
    >
    <!-- Said in the link's description; on screen the deleter's face, as the issue list's face column, and the time: two cells, or the first line's end under 640. -->
    <span class="meta" aria-hidden="true">
      <app-person-label class="who" [person]="item.deleted.by" [size]="20" faceOnly />
      <time class="time" [attr.datetime]="item.deleted.at">{{ when().words }}</time>
    </span>
    <span class="tw:sr-only" [id]="ids.said">{{ said() }}</span>
    <span class="end">
      @if (!item.restorable) {
        <span class="cannot" [id]="ids.cannot" i18n>Cannot be restored</span>
        <span class="tw:sr-only" [id]="ids.reason" i18n
          >Its status or type was retired after it was deleted.</span
        >
      } @else if (!archived()) {
        <button
          type="button"
          appButton
          size="md"
          [busy]="busy()"
          busyLabel="Restoring…"
          i18n-busyLabel
          [attr.aria-label]="restoreName()"
          (click)="restore.emit(item)"
          i18n
        >
          Restore
        </button>
      }
    </span>
  `,
  styles: `
    :host {
      display: grid;
      grid-column: 1 / -1;
      grid-template-columns: subgrid;
      align-items: center;
      min-block-size: var(--control-xxl);
      /* Its picture while it leaves or returns is drawn on the card's surface (motion.css). */
      view-transition-class: wl-row;
    }
    .type {
      grid-column: type;
    }
    .key-sizer {
      grid-row: 1;
      grid-column: key;
      visibility: hidden;
    }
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
    .meta {
      display: contents;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .who {
      grid-column: who;
      min-inline-size: 0;
    }
    /* "2 hours ago" alone in its cell starts with a capital; the sentence keeps its lower case. */
    .time {
      grid-column: time;
      display: inline-block;
      white-space: nowrap;
    }
    .time::first-letter {
      text-transform: uppercase;
    }
    .end {
      grid-column: end;
      display: flex;
      justify-content: flex-end;
    }
    /* Restore alone over the link's stretched hit area, as a link row's Remove: the rest of the end ("Cannot be restored", the room beside Restore) takes the row's hover and click. */
    .end button {
      z-index: var(--z-content);
    }
    .cannot {
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
      white-space: nowrap;
    }
    /* Under 640, as the issue list's two-line rows: the glyph, the key, then the deleter's face, the time and the row's end on the first line (where the issue list puts the status and the face); the title on its own, up to two lines. */
    @media (width < 640px) {
      :host {
        grid-template-columns:
          [type-start] var(--deleted-type) [type-end key-start] max-content
          [key-end meta-start] minmax(0, 1fr) [meta-end end-start] auto [end-end];
        grid-template-rows: auto auto;
        gap: var(--space-4) var(--space-12);
        grid-column: auto;
        padding: var(--space-10) var(--space-16) var(--space-12);
      }
      .type {
        grid-area: 1 / type;
      }
      .key-sizer {
        display: none;
      }
      .link {
        grid-area: 1 / type-start / 3 / end-end;
        grid-template-rows: subgrid;
      }
      .key {
        grid-area: 1 / key;
      }
      .title {
        grid-area: 2 / type-start / 3 / end-end;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      /* The key never breaks: on a narrow phone the time gives way first, cut at its end. */
      .meta {
        grid-area: 1 / meta;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-6);
        min-inline-size: 0;
      }
      .who {
        flex-shrink: 0;
      }
      .time {
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .end {
        grid-area: 1 / end;
      }
    }
  `,
})
export class DeletedRow {
  readonly item = input.required<DeletedIssueItem>();
  /** The time the row's words are taken against. */
  readonly now = input.required<Date>();
  /** An archived project is read-only: no Restore. */
  readonly archived = input(false);
  /** Its restore is on its way. */
  readonly busy = input(false);
  /** Put back by an Undo and waiting for its answer. */
  readonly inert = input(false);
  readonly restore = output<DeletedIssueItem>();
  private readonly locale = inject(LOCALE_ID);
  private readonly base = `wl-deleted-row-${++rows}`;
  protected readonly ids = {
    said: `${this.base}-said`,
    cannot: `${this.base}-cannot`,
    reason: `${this.base}-reason`,
  };
  protected readonly when = computed(() =>
    sentenceTime(new Date(this.item().deleted.at), this.now(), this.locale),
  );
  protected readonly said = computed(() => {
    const name = this.item().deleted.by.name;
    const { words, on } = this.when();
    return on
      ? $localize`Deleted by ${name}:name: on ${words}:date:.`
      : $localize`Deleted by ${name}:name: ${words}:when:.`;
  });
  protected readonly details = computed(() =>
    this.item().restorable
      ? this.ids.said
      : `${this.ids.said} ${this.ids.cannot} ${this.ids.reason}`,
  );
  protected readonly restoreName = computed(() => $localize`Restore ${this.item().key}:key:`);
  /** The project key and four digits: DSP-0000. */
  protected readonly sizerKey = computed(() => {
    const key = this.item().key;
    return `${key.slice(0, key.lastIndexOf('-'))}-0000`;
  });
}
