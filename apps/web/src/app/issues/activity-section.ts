import { Component, ElementRef, computed, inject, input, output, viewChild } from '@angular/core';
import type { ActivityItem, ActivityShow, PersonRef, ProjectField, Status } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { foldOrderMoves } from './activity-fold';
import { ActivityList, type CommentWriting } from './activity-list';
import { CommentComposer } from './comment-composer';
import type { CommentEntry } from './comment-entry';

export type { CommentWriting } from './activity-list';

/** The composer row's state, from the page (comments plan Task 3.6): who writes, whether they may (else why not), and the open form. */
export interface ComposerState {
  person: PersonRef;
  may: 'write' | 'viewer' | 'archived';
  projectName: string;
  open: boolean;
  draft: string;
  restored: boolean;
  sending: boolean;
  status: string | null;
  readOnly: boolean;
}

const CHOICES: readonly { show: ActivityShow; label: string }[] = [
  { show: 'everything', label: $localize`Everything` },
  { show: 'comments', label: $localize`Comments` },
  { show: 'changes', label: $localize`Changes` },
];
/** The foot's words and its busy words, by filter (comments design "The foot"). */
const FOOT: Readonly<Record<ActivityShow, { more: string; busy: string }>> = {
  everything: {
    more: $localize`Show earlier comments and changes`,
    busy: $localize`Loading earlier comments and changes…`,
  },
  comments: {
    more: $localize`Show earlier comments`,
    busy: $localize`Loading earlier comments…`,
  },
  changes: {
    more: $localize`Show earlier changes`,
    busy: $localize`Loading earlier changes…`,
  },
};

/** The issue's Activity (issue-c frames 01 and 08; comments design "The page", variant A newest first): a heading row with the h2 and the filter (Everything, Comments, Changes: toggles in a group named "Show", in the segmented look, wrapping under the heading below 640), a lead that says the history is kept, and the page card (`.wl-card`, clipping its corners without being a scroll container) holding the one stream of comments and changes with "Show earlier …" in its foot, worded by the filter, while there are more (no number: no totals). While another filter's first page is on its way the list stays and the card says it is busy; focus stays on the pressed button. While a page is on its way the foot (`app-entries-foot`, shared with a project's settings changes) keeps its place, shows it is busy and, when the wait lasts, says so politely. Sends nothing itself. With a composer (comments plan Task 3.8) the card is always drawn and its first row is the composer, or the read-only line for a person who may not comment; the rows offer Edit and Delete… by the rules the page passes, and the one open edit stands in its row. Without one (delivery 2's samples) the card is left out under a filter with nothing in it. */
@Component({
  selector: 'app-activity-section',
  imports: [ButtonDirective, EntriesFoot, ActivityList, CommentComposer],
  template: `
    <div class="head">
      <h2 i18n>Activity</h2>
      <div class="wl-segmented" role="group" aria-label="Show" i18n-aria-label>
        @for (choice of choices; track choice.show) {
          <button
            type="button"
            appButton="ghost"
            size="sm"
            [attr.aria-pressed]="show() === choice.show"
            (click)="choose(choice.show)"
          >
            {{ choice.label }}
          </button>
        }
      </div>
    </div>
    <p i18n>Every change is kept with who made it, when and how.</p>
    <!-- With a composer the card is always drawn: its first row is where one writes, or why one cannot (comments plan Task 3.8). -->
    @let writer = composer();
    @if (writer || items().length || hasMore()) {
      <div class="wl-card box" [attr.aria-busy]="switching() || null">
        @if (writer) {
          <app-comment-composer
            [person]="writer.person"
            [may]="writer.may"
            [projectName]="writer.projectName"
            [open]="writer.open"
            [draft]="writer.draft"
            [restored]="writer.restored"
            [sending]="writer.sending"
            [status]="writer.status"
            [readOnly]="writer.readOnly"
            [rows]="items().length > 0"
            (opened)="compose.emit()"
            (typed)="composeTyped.emit($event)"
            (send)="composeSend.emit()"
            (cancelled)="composeCancel.emit()"
          />
        }
        <app-activity-list
          [items]="items()"
          [statuses]="statuses()"
          [fields]="fields()"
          [link]="link()"
          [writing]="writing()"
          (copied)="copied.emit($event)"
          (follow)="follow.emit($event)"
          (edit)="edit.emit($event)"
          (remove)="remove.emit($event)"
          (editTyped)="editTyped.emit($event)"
          (editSave)="editSave.emit()"
          (editCancel)="editCancel.emit()"
        />
        @if (hasMore()) {
          <app-entries-foot [busy]="loading()" [busyLabel]="foot().busy" (more)="more.emit()">{{
            foot().more
          }}</app-entries-foot>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-8) var(--space-16);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-semibold);
    }
    p {
      margin: var(--space-8) 0 var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* The rounded corners still clip, but the card is no scroll container, so a sticky toolbar inside sticks to the page (comments design "The card's inset and surface"). */
    .box {
      overflow: clip;
    }
    @media (width < 640px) {
      .head {
        flex-direction: column;
        align-items: start;
      }
    }
  `,
})
export class ActivitySection {
  /** The stream, newest first, under the filter `show`. */
  readonly items = input.required<ActivityItem[]>();
  readonly show = input<ActivityShow>('everything');
  readonly statuses = input.required<Status[]>();
  /** The project's custom fields, so a date or a text in a change reads as one. */
  readonly fields = input<readonly ProjectField[]>([]);
  readonly hasMore = input(false);
  /** A page of earlier entries is on its way. */
  readonly loading = input(false);
  /** Another filter's first page is on its way: the list shown is still the old one. */
  readonly switching = input(false);
  /** The absolute address of a comment. */
  readonly link = input<(id: string) => string>((id) => `#comment-${id}`);
  readonly more = output();
  readonly showChange = output<ActivityShow>();
  readonly copied = output<boolean>();
  readonly follow = output<string>();
  /** The composer row; none: no row above the list, and no card while the list is empty (delivery 2's samples). */
  readonly composer = input<ComposerState | null>(null);
  /** Edit and Delete… on the rows, and the one open edit. */
  readonly writing = input<CommentWriting | null>(null);
  readonly compose = output();
  readonly composeTyped = output<string>();
  readonly composeSend = output();
  readonly composeCancel = output();
  readonly edit = output<string>();
  readonly remove = output<string>();
  readonly editTyped = output<string>();
  readonly editSave = output();
  readonly editCancel = output();
  private readonly list = viewChild(ActivityList);
  private readonly writer = viewChild(CommentComposer);
  protected readonly choices = CHOICES;
  protected readonly foot = computed(() => FOOT[this.show()]);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected choose(show: ActivityShow): void {
    if (show !== this.show()) this.showChange.emit(show);
  }

  /** The composer row, for the page's focus. */
  composerRow(): CommentComposer | undefined {
    return this.writer();
  }

  /** A comment's row, for the page's focus. */
  entry(id: string): CommentEntry | undefined {
    return this.list()?.entry(id);
  }

  /** The row of the entry at this place in the list, to put focus on (the first of a page that arrived), or null. Order moves fold into the newest of their run (plan decision 40), so this is the first shown row from that entry on, or the row an entry there folded into. Only the stream's own rows count, never a list inside a comment. */
  row(index: number): HTMLElement | null {
    const items = this.items();
    const shown = foldOrderMoves(items);
    const from = items.slice(index).find((item) => shown.includes(item));
    // None shown from there on: those entries folded into the last row shown.
    const at = from ? shown.indexOf(from) : index < items.length ? shown.length - 1 : -1;
    return this.host.querySelectorAll<HTMLElement>('ol.wl-entries > li')[at] ?? null;
  }
}
