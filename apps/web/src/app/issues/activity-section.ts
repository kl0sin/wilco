import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type {
  ActivityItem,
  ActivityShow,
  IssueRequest,
  PersonRef,
  ProjectField,
  Status,
} from '@wilco/contracts';
import { RouterLink } from '@angular/router';
import { ButtonDirective } from '../ui/atoms/button';
import { AttachmentsStore } from '../attachments/attachments.store';
import { CommentFiles } from '../attachments/comment-files';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { DatePipe } from '../ui/format/date';
import { reducedMotion } from '../ui/atoms/reorder-motion';
import { EntriesFoot } from '../ui/molecules/entries-foot';
import { foldOrderMoves } from './activity-fold';
import { ActivityList, type CommentWriting } from './activity-list';
import { CommentComposer, type ComposerPlace, type ReplyTo } from './comment-composer';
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
  /** A draft Escape closed waits for Write a comment ("Draft kept"). */
  kept?: boolean;
  sending: boolean;
  status: string | null;
  readOnly: boolean;
  /** On a live customer's request (Customer Service design): who a reply goes to; null without Reply to customer. */
  reply?: ReplyTo | null;
  /** What the composer writes: an internal note, or a reply to the customer. */
  mode?: 'note' | 'reply';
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

/** Lets go of the height the card held for a flight that left it `shrunk` px shorter. When the page is scrolled so far that the shorter page would pull the scroll back (at its end), the page first glides there, so nothing jumps; then the height goes. */
function release(card: HTMLElement, shrunk: number): void {
  let scroller: Element | null = card.parentElement;
  while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY))
    scroller = scroller.parentElement;
  const page = scroller ?? document.scrollingElement;
  if (!page || shrunk < 0.5) {
    card.style.minHeight = '';
    return;
  }
  // Where the page's end will be once the height goes, measured, not reckoned from `shrunk`: the page may have shrunk already for another reason, and a guess would glide it for nothing (132 px at 390, 2026-12-13).
  const held = card.style.minHeight;
  card.style.minHeight = '';
  const end = page.scrollHeight - page.clientHeight;
  card.style.minHeight = held;
  if (page.scrollTop <= end + 0.5) {
    card.style.minHeight = '';
    return;
  }
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    card.style.minHeight = '';
  };
  (page === document.scrollingElement ? document : page).addEventListener('scrollend', go, {
    once: true,
  });
  setTimeout(go, 1000);
  page.scrollTo({ top: end, behavior: 'smooth' });
}

/** The issue's Activity (issue-c frames 01 and 08; comments design "The page", variant A newest first): a heading row with the h2 and the filter (Everything, Comments, Changes: toggles in a group named "Show", in the segmented look, wrapping under the heading below 640), a lead that says the history is kept, and the page card (`.wl-card`, clipping its corners without being a scroll container) holding the one stream of comments and changes with "Show earlier …" in its foot, worded by the filter, while there are more (no number: no totals). While another filter's first page is on its way the list stays and the card says it is busy; focus stays on the pressed button. While a page is on its way the foot (`app-entries-foot`, shared with a project's settings changes) keeps its place, shows it is busy and, when the wait lasts, says so politely. Sends nothing itself. With a composer (comments plan Task 3.8) the card is always drawn and its first row is the composer, or the read-only line for a person who may not comment; the rows offer Edit and Delete… by the rules the page passes, and the one open edit stands in its row. Without one (delivery 2's samples) the card is left out under a filter with nothing in it. */
@Component({
  selector: 'app-activity-section',
  imports: [
    ButtonDirective,
    LinkDirective,
    RouterLink,
    EntriesFoot,
    ActivityList,
    CommentComposer,
    CommentFiles,
    CustomerFace,
    DatePipe,
    Icon,
  ],
  template: `
    <div class="head">
      @if (idea()) {
        <h2 i18n>Comments</h2>
      } @else {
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
      }
    </div>
    @if (request()) {
      <p i18n>Comments are internal unless they say “Customer sees this”.</p>
    } @else if (!idea()) {
      <p i18n>Every change is kept with who made it, when and how.</p>
    }
    <!-- With a composer the card is always drawn: its first row is where one writes, or why one cannot (comments plan Task 3.8). -->
    @let writer = composer();
    @if (writer || items().length || hasMore() || idea()) {
      <div class="wl-card box" [attr.aria-busy]="switching() || null">
        @if (writer) {
          <app-comment-composer
            [person]="writer.person"
            [may]="writer.may"
            [projectName]="writer.projectName"
            [open]="writer.open"
            [draft]="writer.draft"
            [restored]="writer.restored"
            [kept]="!!writer.kept"
            [sending]="writer.sending"
            [status]="writer.status"
            [readOnly]="writer.readOnly"
            [reply]="writer.reply ?? null"
            [mode]="writer.mode ?? 'note'"
            (modeChange)="composeMode.emit($event)"
            [rows]="items().length > 0"
            [first]="noComment()"
            (opened)="ask()"
            (typed)="composeTyped.emit($event)"
            (send)="composeSend.emit()"
            (cancelled)="composeCancel.emit()"
            (escaped)="composeEscape.emit()"
          />
        }
        <!-- The rows and the foot, led as one when the composer opens or closes. -->
        <div class="rows">
          @if (show() === 'comments' && noComment() && !idea()) {
            <!-- The Comments filter with none (empty-states take A, small in a card): one line, no scene. -->
            <p class="none" i18n>No comments yet.</p>
          }
          <app-activity-list
            [items]="drawn()"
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
            (editEscape)="editEscape.emit()"
            (nothingToAnswer)="nothingToAnswer.emit($event)"
            [project]="project()"
            [undoable]="undoable()"
            (putBack)="putBack.emit($event)"
          />
          @if (request(); as sent) {
            @if (!hasMore() && show() !== 'changes') {
              <!-- The customer's message as they sent it: the stream's first entry, at its end (Customer Service design). Text as written, never Markdown. -->
              <ol class="wl-entries first-entry" [class.after]="drawn().length > 0">
                <li>
                  <span class="face"
                    ><app-customer-face
                      [name]="sent.requester?.name ?? sent.company.name"
                      [size]="24"
                  /></span>
                  <div class="body">
                    <p class="first">
                      @if (sent.requester; as person) {
                        <b>{{ person.name }}</b>&ngsp;
                      }
                      <span class="line" i18n
                        >· {{ sent.company.name }} raised this in the portal</span
                      >&ngsp;<span class="sees"
                        ><app-icon name="eye" [size]="12" /><ng-container i18n
                          >Customer sees this</ng-container
                        ></span
                      >
                    </p>
                    <p class="as-sent">
                      <ng-container i18n>As sent:</ng-container>&ngsp;<b>{{ sent.title }}</b>
                    </p>
                    <p class="message">{{ sent.message }}</p>
                    @if (files && sent.files.length) {
                      <app-comment-files [ids]="fileIds(sent)" />
                    }
                  </div>
                  <time [attr.datetime]="sent.sentAt">{{
                    sent.sentAt | date: 'EEE d MMM, HH:mm'
                  }}</time>
                </li>
              </ol>
            }
          }
          @if (toPage(); as to) {
            <!-- A frame's three (issue preview design, "Activity in a frame"): the rest is on the issue's page, never a number; the frame sends a link marked data-to-page to the page. -->
            <p class="to-page">
              <a appLink data-to-page [routerLink]="['/issues', to.key]" i18n
                >Earlier entries are on {{ to.key }}'s page.</a
              >
            </p>
          } @else if (hasMore()) {
            <app-entries-foot [busy]="loading()" [busyLabel]="words().busy" (more)="more.emit()">{{
              words().more
            }}</app-entries-foot>
          }
          @if (idea()) {
            <app-entries-foot
              [busy]="switching()"
              [busyLabel]="words().busy"
              (more)="choose(show() === 'comments' ? 'everything' : 'comments')"
              >{{ show() === 'comments' ? showHistory : hideHistory }}</app-entries-foot
            >
          }
        </div>
      </div>
    }
  `,
  styles: `
    .first-entry {
      position: relative;
    }
    .first-entry.after::before {
      content: '';
      position: absolute;
      inset-block-start: 0;
      inset-inline: var(--entries-inset);
      block-size: var(--entries-rule);
      background: var(--hairline2);
    }
    .first-entry .face {
      display: flex;
    }
    .first-entry p {
      margin: 0;
    }
    .first-entry b {
      font-weight: var(--fw-semibold);
    }
    .first-entry .line {
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .first-entry .sees {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      margin-inline-start: var(--space-8);
      font-size: var(--fs-caption);
      font-weight: var(--fw-semibold);
      white-space: nowrap;
    }
    .first-entry .as-sent {
      margin-block-start: var(--space-4);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .first-entry .as-sent b {
      color: var(--text);
    }
    .first-entry .message {
      margin-block-start: var(--space-4);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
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
    /* An idea's Comments has no lead: the card 16 under the heading, as under a lead. */
    .head + .box {
      margin-block-start: var(--space-16);
    }
    /* The rows carry the card's surface, over the composer's foot as it is uncovered; while they are led the card's bottom edge travels on them (the card's clip cuts its own). */
    .rows {
      --rows-edge: 1px; /* the card's edge, as its shadow draws it */
      position: relative;
      z-index: var(--z-content);
      background: var(--card);
    }
    .flying .rows {
      border-end-start-radius: var(--radius-card);
      border-end-end-radius: var(--radius-card);
      box-shadow: 0 var(--rows-edge) 0 var(--hairline);
    }
    /* The Comments filter with none: at the rows' inset, as the foot stands. */
    .none {
      margin: 0;
      padding: var(--space-14) var(--space-20);
    }
    /* As the entries' foot stands: under the last row, at the row's inset. */
    .to-page {
      margin: 0;
      padding: var(--space-4) var(--space-20) var(--space-14);
    }
    @media (width < 640px) {
      .head {
        flex-direction: column;
        align-items: start;
      }
      .to-page {
        padding-inline: var(--space-16);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .head {
        flex-direction: column;
        align-items: start;
      }
      .to-page {
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class ActivitySection {
  /** The stream, newest first, under the filter `show`. */
  readonly items = input.required<ActivityItem[]>();
  readonly show = input<ActivityShow>('everything');
  /** An idea's page (ideas design, "Comments"): headed Comments, no filter, its comments shown and "Show the history" (the Everything view) as the fold at the card's foot. */
  readonly idea = input(false);
  /** A customer's request: the lead says how comments are seen, and the customer's message is the stream's first entry. */
  readonly request = input<IssueRequest | null>(null);
  protected readonly showHistory = $localize`Show the history`;
  protected readonly hideHistory = $localize`Hide the history`;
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
  readonly composeEscape = output();
  /** Internal note or Reply to customer picked. */
  readonly composeMode = output<'note' | 'reply'>();
  readonly edit = output<string>();
  readonly remove = output<string>();
  readonly editTyped = output<string>();
  readonly editSave = output();
  readonly editCancel = output();
  readonly editEscape = output();
  /** "Nothing to answer" beside the comment whose mention of the person waits. */
  readonly nothingToAnswer = output<string>();
  /** A code rule's move: the project for its link, the entry that offers Put back, and Put back pressed (code rules design, decision 6). */
  readonly project = input('');
  readonly undoable = input<string | null>(null);
  readonly putBack = output<string>();
  private readonly list = viewChild(ActivityList);
  private readonly writer = viewChild(CommentComposer);
  protected readonly choices = CHOICES;
  protected readonly words = computed(() => FOOT[this.show()]);
  /** No comment as far as the stream is known: under Everything or Comments, all of it is drawn and none is a comment, so the composer asks for the first one (empty-states take A). Changes never holds a comment, so it tells nothing. */
  protected readonly noComment = computed(
    () =>
      this.show() !== 'changes' &&
      !this.hasMore() &&
      !this.switching() &&
      !this.items().some((item) => item.type === 'comment'),
  );
  /** In a frame (issue preview design, call 38): the newest `limit` entries as drawn (a run of order moves counts as the one row it folds into), and an edit left open further down kept in sight with what stands above it, so Escape still finds its field; null draws the whole stream, as the page. */
  readonly limit = input<number | null>(null);
  /** In a frame, the issue whose page holds the rest: "Earlier entries are on DSP-221's page." in place of "Show earlier …" when there is more. */
  readonly foot = input<{ key: string } | null>(null);
  /** The stream as drawn: while a request's first entry stands at its end, the rows of the customer raising it in the portal (its "created" and its own files) fold into that entry, which already says them (review I3); under Changes they stay. */
  private readonly stream = computed(() => {
    const items = this.items();
    const sent = this.request();
    if (!sent || this.hasMore() || this.show() === 'changes') return items;
    const own = new Set(sent.files.map((file) => file.name));
    return items.filter(
      (item) =>
        item.type !== 'change' ||
        item.via !== 'portal' ||
        !item.changes.every(
          (change) =>
            change.kind === 'created' ||
            (change.kind === 'attachment_added' && own.has(change.newDisplay ?? '')),
        ),
    );
  });
  protected fileIds(sent: IssueRequest): string[] {
    return sent.files.map((file) => file.id);
  }
  protected readonly files = inject(AttachmentsStore, { optional: true });
  protected readonly drawn = computed(() => {
    const items = this.stream();
    const limit = this.limit();
    if (limit === null) return items;
    const shown = foldOrderMoves(items);
    const next = shown[limit];
    const editing = this.writing()?.editing;
    const edited = editing
      ? items.findIndex((item) => item.type === 'comment' && item.id === editing)
      : -1;
    const cut = Math.max(next ? items.indexOf(next) : items.length, edited + 1);
    return items.slice(0, cut);
  });
  protected readonly toPage = computed(() => {
    const foot = this.foot();
    return foot && (this.drawn().length < this.stream().length || this.hasMore()) ? foot : null;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  /** The person opened the composer here (a draft restored on load opens it without motion). */
  private asked = false;

  constructor() {
    // Runs while the Activity card is checked, before the composer and the list under it are drawn again: what stands where is still the old picture.
    let was: boolean | undefined;
    effect(() => {
      const open = this.composer()?.open;
      untracked(() => {
        const moved =
          was !== undefined && open !== undefined && open !== was && (!open || this.asked);
        was = open;
        this.asked = false;
        if (moved && !reducedMotion()) this.lead();
      });
    });
  }

  /** "Write a comment" was pressed. */
  protected ask(): void {
    this.asked = true;
    this.compose.emit();
  }

  /** The rows below are shown where they stood and led to their new place (a FLIP on transform, `--dur-base` on `--curve-move`), and the card's new bottom is uncovered with them, or its old bottom covered, so its edge never runs ahead; the composer's face and words do the same (`CommentComposer.settle`). A sent comment is new at the top: the rows that were there are led from where they stood. */
  private lead(): void {
    const card = this.host.querySelector<HTMLElement>('.box');
    const rows = this.host.querySelector<HTMLElement>('.rows');
    const writer = this.writer();
    if (!card || !rows) return;
    const row = rows.querySelector('ol.wl-entries > li');
    const top = (el: Element) => el.getBoundingClientRect().top - card.getBoundingClientRect().top;
    const before = row ? top(row) : null;
    const place: ComposerPlace | undefined = writer?.place();
    // The card holds its height until the rows have landed: a page that shrank under its own scroll would be pulled back at once (the browser clamps it), moving everything in one frame.
    const held = card.getBoundingClientRect().height;
    card.style.minHeight = `${held}px`;
    afterNextRender(
      {
        write: () => {
          if (place) this.writer()?.settle(place);
          // From where a flight still running left them: its styles go first, the height held above stays.
          rows.style.cssText = '';
          card.style.clipPath = card.style.transition = '';
          card.classList.remove('flying');
          const d = before !== null && row?.isConnected ? before - top(row) : 0;
          if (d < 0.5) {
            if (d > -0.5) return release(card, 0);
            // Grown: nothing to hold.
            card.style.minHeight = '';
          }
          const clip = (bottom: number) =>
            `inset(-4px -4px ${bottom}px -4px round var(--radius-card))`;
          rows.style.transform = `translateY(${d}px)`;
          card.classList.add('flying');
          // Grown: its new bottom is uncovered with the rows. Shrunk: it keeps its height for the flight and its bottom is covered as they rise.
          card.style.clipPath = clip(d < 0 ? -d - 1 : -1);
          rows.getBoundingClientRect();
          rows.style.transition = 'transform var(--dur-base) var(--curve-move)';
          rows.style.transform = '';
          card.style.transition = 'clip-path var(--dur-base) var(--curve-move)';
          card.style.clipPath = clip(d > 0 ? d - 1 : -1);
          const landed = (event: Event) => {
            if (event.target !== rows) return;
            rows.removeEventListener('transitionend', landed);
            rows.style.cssText = '';
            card.style.clipPath = card.style.transition = '';
            card.classList.remove('flying');
            release(card, Math.max(d, 0));
          };
          rows.addEventListener('transitionend', landed);
        },
      },
      { injector: this.injector },
    );
  }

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
    const items = this.stream();
    const shown = foldOrderMoves(items);
    const from = items.slice(index).find((item) => shown.includes(item));
    // None shown from there on: those entries folded into the last row shown.
    const at = from ? shown.indexOf(from) : index < items.length ? shown.length - 1 : -1;
    return this.host.querySelectorAll<HTMLElement>('ol.wl-entries > li')[at] ?? null;
  }
}
