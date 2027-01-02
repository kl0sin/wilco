import { Clipboard } from '@angular/cdk/clipboard';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  Injector,
  type OnChanges,
  type SimpleChanges,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Follow, Issue, PersonRef, Status } from '@wilco/contracts';

/** What the header draws of an issue: the whole issue once it is read, or the same shape built from a row's seed while it is read (issue preview design, call 34). */
export type HeaderIssue = Pick<
  Issue,
  | 'key'
  | 'title'
  | 'status'
  | 'transitions'
  | 'type'
  | 'epicColor'
  | 'assignee'
  | 'parent'
  | 'delivers'
  | 'children'
>;
import { ButtonDirective } from '../ui/atoms/button';
import { CodeBlock } from '../ui/atoms/code-block';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { IssueKey } from '../ui/atoms/issue-key';
import { PersonLabel } from '../ui/atoms/person-label';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { copyBranchName } from '../code/code-words';
import { ToastService } from '../toasts/toast.service';
import { copyLine } from './board-words';
import { ShareBar } from '../ui/molecules/share-bar';
import { FollowLine } from './follow-line';
import { IssueTitle } from './issue-title';
import { StatusControl } from './status-control';
import { LIVE_TAGS, NEWEST_CHANGE } from '../live/live-tags';
import { WhoTag } from '../ui/atoms/who-tag';
import { PresenceLine } from './presence-line';
import { Enter, Leave } from '../ui/atoms/enter-leave';

/** The top of the issue page (issue-c frames 01 and 08): the key line (type icon, key at `sm`), the title 10 under it, and 16 under the title the status pill, "Send to" its next status beside it (d-beacon-signal issue.html), and who the issue is assigned to, as text (not a control: the rail's Assignee is the control). At 390 "Assigned to" takes its own line, and so does the copy line, its icon on the row's edge. Between them, on an open issue for a person who may work, the quiet "Copy line for assistant" (board-c-moves frames 24 to 26; plan P2B decision 22): it copies the line the board's Move to copies and changes nothing; when the copy fails, the line shows under the row, selected, to copy by hand. Sends nothing itself. */
@Component({
  selector: 'app-issue-header',
  imports: [
    IssueKey,
    ShareBar,
    PersonLabel,
    TypeIcon,
    IssueTitle,
    StatusControl,
    ButtonDirective,
    StatusGlyph,
    CodeBlock,
    EpicTag,
    RouterLink,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Icon,
    LinkDirective,
    MenuPanel,
    MenuItem,
    MenuHeld,
    FollowLine,
    WhoTag,
    PresenceLine,
    Enter,
    Leave,
  ],
  template: `
    <div class="keyline">
      @if (idea()) {
        <!-- An idea's key line (ideas design, "The web: the idea's page"): its stage, the status control for people on the board, and after a middle dot the kicker; the key is Details'. -->
        <span class="stage"
          ><app-status-control
            [status]="issue().status"
            [transitions]="issue().transitions"
            [statuses]="statuses()"
            [canMove]="canMove()"
            [held]="held()"
            (picked)="held() || startMove.emit($event)"
        /></span>
        @for (tag of newest(); track tag) {
          <app-who-tag class="head-tag" [person]="tag.person" [client]="tag.client" />
        }
        @if (kicker(); as words) {
          <span class="dot" aria-hidden="true">·</span><span class="in">{{ words }}</span>
        }
      } @else {
        <app-type-icon
          [icon]="issue().type.icon"
          [name]="issue().type.name"
          [color]="issue().epicColor"
        />
        <app-issue-key [key]="issue().key" size="sm" />
        @if (requestOf(); as words) {
          <!-- A customer's request (Customer Service design): its number for its company, as the customer knows it. -->
          <span class="dot" aria-hidden="true">·</span><span class="in of">{{ words }}</span>
        }
      }
      @if (!idea() && issue().parent; as parent) {
        <!-- Its epic (epics design, "Where the tag goes"): "· in" and the tag, a link to the epic's page, named by the words the tag stands for. -->
        <span class="dot" aria-hidden="true">·</span><span class="in" i18n>in</span
        ><a class="epic" [routerLink]="['/issues', parent.key]" [attr.aria-label]="epicName()"
          ><app-epic-tag [epic]="parent"
        /></a>
      }
      @if (here().length) {
        <!-- Who else has the issue open (live updates design, "Presence"; presence-steady option B, 2026-12-12): at the line's end, before "More". It fades in and out and never changes the line's height, so nothing under it moves. -->
        <app-presence-line
          [people]="here()"
          [idea]="idea()"
          [appEnter]="'wl-fade-in'"
          [appLeave]="'wl-fade-out'"
        />
      } @else if (idea() || issue().parent) {
        <!-- An idea's key line, and one that names an epic, keeps the faces' room while nobody is there: its stage control gives way to them as much with them as without, so its label never folds onto a second line when someone arrives (review 2026-12-12), and nor does the epic's name. -->
        <span class="presence-room" aria-hidden="true"></span>
      }
      @if (canDelete()) {
        <!-- "More for DSP-221" (deleted issues design, "Delete on the issue page"): the comment's "⋯", always shown, at the line's end; its 32 px square is centred on the line's 20, so nothing under it moves. -->
        <button
          #more
          type="button"
          class="more"
          appButton="ghost"
          size="sm"
          [cdkMenuTriggerFor]="menu"
          [cdkMenuPosition]="positions"
          [appMenuHeld]="deleting() || held()"
          [unavailable]="deleting() || held()"
          [attr.aria-label]="moreLabel()"
        >
          <app-icon name="more" />
        </button>
      }
    </div>
    <ng-template #menu>
      <div cdkMenu appMenuPanel>
        <button
          type="button"
          cdkMenuItem
          appMenuItem
          tone="danger"
          (cdkMenuItemTriggered)="remove.emit()"
          i18n
        >
          Delete issue…
        </button>
      </div>
    </ng-template>
    <app-issue-title
      [class.idea]="idea()"
      [title]="issue().title"
      [canEdit]="canUpdate() && requestOf() === null"
      [editing]="editingTitle()"
      [draft]="titleDraft()"
      [note]="titleNote()"
      [level]="level()"
      (edit)="held() || editTitle.emit()"
      (save)="saveTitle.emit($event)"
      (closeEditor)="closeTitle.emit($event)"
    />
    @if (!idea() && issue().delivers; as delivers) {
      <!-- The way back (ideas design, "A delivery issue's page"): one line under the title naming the idea this issue's own link builds; none on a child of an attached epic, whose epic's page says it. -->
      <p class="delivers">
        <app-icon name="idea" [size]="14" /><span class="words" i18n>Delivers the idea</span
        >&ngsp;<a appLink [routerLink]="['/issues', delivers.key]" [title]="delivers.title"
          ><span class="cut">{{ delivers.title }}</span></a
        >
      </p>
    }
    @if (idea()) {
      <!-- The follow line (For you design, "Following"); while a seed stands for the issue, its room, so nothing under it moves when the issue lands. -->
      @if (follow(); as shown) {
        <app-follow-line
          class="follow"
          [follow]="shown"
          [held]="held()"
          (turn)="toggleFollow.emit()"
        />
      } @else if (held()) {
        <div class="follow room" aria-hidden="true"></div>
      }
    }
    <!-- An idea's own header (its pitch, share and latest update) is the deferred idea part the page puts here. -->
    <ng-content />
    @if (!idea()) {
      <div class="row">
        <!-- The status, and beside it on its line who changed the issue just now, while Details is folded under 640 (live updates design, option B; the owner's call, 2026-12-11). -->
        <span class="status-line"
          ><app-status-control
            [status]="issue().status"
            [transitions]="issue().transitions"
            [statuses]="statuses()"
            [canMove]="canMove()"
            [held]="held()"
            (picked)="held() || startMove.emit($event)"
          />
          @for (tag of newest(); track tag) {
            <app-who-tag class="head-tag" [person]="tag.person" [client]="tag.client" />
          }
        </span>
        @if (epicShare(); as shown) {
          <!-- An epic's share (epics design, "The web: the epic page"): a bar and its words, never a count; drawn here from the issue's own counts, so the row does not shift when the page's lazy part arrives. -->
          <app-share-bar [counts]="shown.counts" />
        }
        @if (next(); as target) {
          <button
            type="button"
            class="send"
            appButton="line"
            size="md"
            [unavailable]="held()"
            (click)="held() || send.emit(target)"
          >
            <app-status-glyph [color]="target.color" /><ng-container i18n
              >Send to {{ target.name }}</ng-container
            >
          </button>
        }
        @if (copyable() || branchName()) {
          <!-- Both copies confirm by the app's toast, so nothing in the row moves (code-and-releases design, "Header"). -->
          <span class="copies">
            @if (copyable()) {
              <button
                type="button"
                appButton="ghost"
                size="md"
                [unavailable]="held()"
                (click)="held() || copyLine()"
              >
                <app-icon name="copy" /><span i18n>Copy line for assistant</span>
              </button>
            }
            @if (branchName(); as name) {
              <button
                type="button"
                appButton="ghost"
                size="md"
                [unavailable]="held()"
                (click)="held() || copyBranch(name)"
              >
                <app-icon name="branch" /><span i18n>Copy branch name</span>
              </button>
            }
          </span>
        }
        <span class="assigned"
          ><span i18n>Assigned to</span>&ngsp;<span class="who" [class.nobody]="!issue().assignee"
            ><app-person-label [person]="issue().assignee" [size]="22" /></span
        ></span>
      </div>
      <!-- The follow line (For you design, "Following"); while a seed stands for the issue, its room, so nothing under it moves when the issue lands. -->
      @if (follow(); as shown) {
        <app-follow-line
          class="follow"
          [follow]="shown"
          [held]="held()"
          (turn)="toggleFollow.emit()"
        />
      } @else if (held()) {
        <div class="follow room" aria-hidden="true"></div>
      }
    }
    @if (copyable() && copyFailures()) {
      <app-code-block
        class="by-hand"
        label="line for assistant"
        i18n-label
        caption="Line for assistant"
        i18n-caption
        [captionIcon]="'copy'"
        copyAs="Copy again"
        i18n-copyAs
        [selected]="copyFailures()"
        [code]="line()"
      />
    }
  `,
  styleUrl: './issue-keyline.css',
  styles: `
    :host {
      --keyline-height: 20px;
      display: block;
      min-inline-size: 0;
    }
    .keyline {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--keyline-height);
      min-inline-size: 0;
    }
    /* The glyph and the key never give way: the epic's tag wraps first. */
    .keyline > app-type-icon,
    .keyline > app-issue-key,
    .dot,
    .in {
      flex: none;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    /* A request's "Request 14 of Northwind Logistics" gives way to the line's end: a long company name wraps. */
    .in.of {
      flex: 0 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    /* The "⋯" keeps the line's end and its size; the tag gives way first. It is the page's help button's square (32, radius-md), centred on the 20 px line by its negative block margin, so the two stand on one line and nothing under it moves. Its ink is the comment's "⋯" (the text colour), not the line's quiet --text3. */
    .more {
      --button-height: var(--control-md);
      --button-width: var(--control-md);
      flex: none;
      margin-block: calc((var(--keyline-height) - var(--control-md)) / 2);
      margin-inline-start: auto;
      border-radius: var(--radius-md);
      color: var(--text);
    }
    /* Presence starts from its floor (three faces' box) and grows into the line's free room up to its words, so it never takes room a neighbour needs: only below its floor are the epic's tag or an idea's stage squeezed. The words go first (clipped away whole), then the tag wraps (issue-keyline.css). */
    app-presence-line,
    .presence-room {
      flex: 1 1 calc(2 * var(--space-24) + var(--space-16));
      max-inline-size: max-content;
      margin-inline-start: auto;
    }
    .presence-room {
      min-inline-size: calc(2 * var(--space-24) + var(--space-16));
    }
    /* A leaving line still fading holds the room itself. */
    .keyline:has(> app-presence-line) > .presence-room {
      display: none;
    }
    app-presence-line + .more,
    .presence-room + .more {
      margin-inline-start: 0;
    }
    /* The tag wraps in whole words where the line runs out (issue-keyline.css). */
    .epic {
      display: flex;
      min-inline-size: 0;
      border-radius: var(--radius-key);
    }
    /* The prototype's .delivers, 12 under the title: the idea glyph, the words, the idea's title as a link cut with an ellipsis at the column's width. */
    .delivers {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
      margin: var(--space-12) 0 0;
      font-size: calc((var(--fs-small) + var(--fs-body)) / 2);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .delivers app-icon,
    .delivers .words {
      flex: none;
    }
    /* The app's link (13 px 600, the hairline underline), cut with an ellipsis where the column ends. */
    .delivers a {
      min-inline-size: 0;
    }
    .cut {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* The tag keeps to the status's line and gives way there (its name whole, the assistant dropped, then the name cut), so nothing under it moves. */
    .status-line {
      display: inline-flex;
      align-items: center;
      gap: var(--space-12);
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .head-tag {
      flex: 0 1 auto;
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-12);
      margin-block-start: var(--space-16);
    }
    .assigned {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-8);
      min-inline-size: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .who {
      display: inline-flex;
      min-inline-size: 0;
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .who.nobody {
      font-weight: var(--fw-medium);
    }
    /* "Send to" (d-beacon-signal issue.html, .next): the status pill's quiet outline and size, its words in --text2 at the UI weight (550) so it never reads as a second status, --text under the pointer. */
    .send {
      --button-pad: var(--space-12);
      --button-font: var(--fs-small);
      --button-fg: var(--text2);
      font-weight: var(--fw-ui);
    }
    @media (hover: hover) {
      .send:hover {
        --button-fg: var(--text);
      }
    }
    /* The quiet buttons keep the row's control weight (board-c-moves frame 24). */
    .copies {
      display: inline-flex;
      flex-wrap: wrap;
      font-weight: var(--fw-semibold);
    }
    .copies button {
      --button-gap: var(--space-6);
    }
    .by-hand,
    .follow {
      margin-block-start: var(--space-12);
    }
    .room {
      block-size: var(--control-sm);
    }
    /* An idea's stage: the 32 px control inside the line's 20, as the "⋯" sits. */
    .stage {
      display: inline-flex;
      margin-block: calc(-1 * var(--space-6));
    }
    /* An idea's title in the display face at 46/48 (36/38 under 640), 12 under the key line (ideas design, the prototype's .ititle). */
    app-issue-title.idea {
      --fs-display-issue: calc(var(--fs-display-reading) + var(--space-2));
      --lh-display-issue: calc(var(--lh-display-reading) + var(--space-2));
      --fs-display-section: calc(var(--fs-display-workspace) - var(--space-2));
      --lh-display-section: calc(var(--lh-display-workspace) - var(--space-2));
      --title-wrap: balance;
      margin-block-start: var(--space-12);
    }
    /* Under 640 "Assigned to" has its own line, and a long name wraps there instead of ending in an ellipsis (design system 9). */
    @media (width < 640px) {
      .assigned {
        flex-basis: 100%;
      }
      /* The quiet copy buttons take their own line too, pulled back by the ghost button's inline padding (md: 14) so the first icon stands on the edge the pill and "Assigned to" stand on, not 14 in. */
      .copies {
        flex-basis: 100%;
        margin-inline-start: calc(-1 * var(--space-14));
      }
      .who {
        --value-label-white-space: normal;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .assigned {
        flex-basis: 100%;
      }
      /* The quiet copy buttons take their own line too, pulled back by the ghost button's inline padding (md: 14) so the first icon stands on the edge the pill and "Assigned to" stand on, not 14 in. */
      .copies {
        flex-basis: 100%;
        margin-inline-start: calc(-1 * var(--space-14));
      }
      .who {
        --value-label-white-space: normal;
      }
    }
  `,
})
export class IssueHeader implements OnChanges {
  readonly issue = input.required<HeaderIssue>();
  private readonly tags = inject(LIVE_TAGS, { optional: true });
  /** The newest change someone else made, while its tag stands (the page sets it only under 640); a list of one, so a tag shown again is drawn anew. */
  protected readonly newest = computed(() => {
    const who = this.tags?.().get(NEWEST_CHANGE);
    return who ? [who] : [];
  });
  /** Drawn from a seed while the issue is read (issue preview design, "States"): every control in the boxes it will have, in the unavailable look, refusing input; nothing is sent. */
  readonly held = input(false);
  readonly canUpdate = input(false);
  readonly canMove = input(false);
  /** The person may work in the project (`mayWork`): an open issue offers the copy line (plan P2B decision 22's one rule). */
  readonly canCopy = input(false);
  readonly statuses = input.required<readonly Status[]>();
  readonly editingTitle = input(false);
  readonly titleDraft = input('');
  /** The live updates' note under the title being written. */
  readonly titleNote = input<string | null>(null);
  readonly editTitle = output();
  readonly saveTitle = output<{ typed: string; back: boolean }>();
  readonly closeTitle = output<{ back: boolean }>();
  readonly startMove = output<Status>();
  /** "More for DSP-221" is drawn (the page decides: a project Admin, a live issue, a project not archived); `remove` is its Delete issue…. */
  readonly canDelete = input(false);
  /** The issue's delete is on its way: the "⋯" is held, as a comment's is while its delete runs. */
  readonly deleting = input(false);
  readonly remove = output();
  /** An idea's header (ideas design, "The issue page's own parts on an idea"): the stage and the kicker on the key line, the title in the display face, the idea's own part under it, and no status row (no "Send to", no copy line, no "Assigned to": the owner is Details'). */
  readonly idea = input(false);
  /** The title's heading level, passed to `app-issue-title`: 1 on the page, 2 in a preview. */
  readonly level = input<1 | 2>(1);
  /** Whether the person follows the issue and why; null draws no follow line (not read yet, or its read failed). */
  readonly follow = input<Follow | null>(null);
  readonly toggleFollow = output();
  /** Who else has the issue open now (presence), by first arrival; never the reader. */
  readonly here = input<readonly PersonRef[]>([]);
  /** The value after the stage on an idea's key line (its Area), from the idea's part. */
  /** "Request 14 of Northwind Logistics" after the key, on a customer's request (whose title is the customer's: no inline edit); null on a team issue. */
  readonly requestOf = input<string | null>(null);
  readonly kicker = input<string | null>(null);
  protected readonly positions = MENU_POSITIONS;
  protected readonly moreLabel = computed(() => $localize`More for ${this.issue().key}:key:`);
  private readonly more = viewChild<ElementRef<HTMLButtonElement>>('more');
  /** An epic's share, from its own counts (null for a standard issue); `share` null with no issues yet. */
  protected readonly epicShare = computed(() => {
    const { type, children } = this.issue();
    return type.level === 'epic' && children ? { counts: children } : null;
  });
  /** "Send to": the status the issue goes to next (the command menu's Move preselects it), or null for no button. The page decides who sees it and what a press does. */
  readonly next = input<Status | null>(null);
  readonly send = output<Status>();
  protected readonly copyable = computed(
    () => this.canCopy() && this.issue().status.category !== 'done',
  );
  protected readonly line = computed(() => copyLine(this.issue().key));
  /** "Copy branch name" (code-and-releases design, "Header"): what it copies, on every issue of a delivery project; null draws no button (an idea). */
  readonly branchName = input<string | null>(null);
  private readonly clipboard = inject(Clipboard);
  private readonly toasts = inject(ToastService);
  protected readonly epicName = computed(() => {
    const parent = this.issue().parent;
    return parent ? $localize`Epic: ${parent.title}:name:` : null;
  });
  /** The copies that failed in a row: the line shows to copy by hand, selected again at each one, until a copy works or another issue opens. */
  protected readonly copyFailures = linkedSignal({
    source: () => this.issue().key,
    computation: () => 0,
  });
  private readonly title = viewChild.required(IssueTitle);
  private readonly presence = viewChild(PresenceLine);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Before this view drops the presence line, while its button is still there: only focus on the button (or in its list) moves, after the render, to the title, without scrolling. A reader scrolled far down with focus on the body stays put (review 2026-12-12). */
  ngOnChanges(changes: SimpleChanges): void {
    const was = changes['here']?.previousValue as readonly PersonRef[] | undefined;
    if (!was?.length || this.here().length || !this.presence()?.holdsFocus()) return;
    afterNextRender(
      () => {
        const now = document.activeElement;
        // The person put focus somewhere else meanwhile: it stays.
        if (now !== null && now !== document.body && now.isConnected) return;
        const heading = this.host.querySelector<HTMLElement>('app-issue-title .title');
        if (!heading) return;
        if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }
  private readonly status = viewChild.required(StatusControl);

  /** Copies the line in the click itself; the toast says it, and a failure shows the line to copy by hand under the row. */
  protected copyLine(): void {
    if (this.clipboard.copy(this.line())) {
      this.copyFailures.set(0);
      this.toasts.show($localize`Copied the line for your assistant`, 'done');
    } else this.copyFailures.set(this.copyFailures() + 1);
  }

  protected copyBranch(name: string): void {
    copyBranchName(this.clipboard, this.toasts, name);
  }

  focusTitle(): void {
    this.title().focus();
  }

  focusTitleField(): void {
    this.title().focusField();
  }

  /** "More for DSP-221", where the confirm it opened hands focus back as it closes; undefined when it is not drawn. */
  moreElement(): HTMLElement | undefined {
    return this.more()?.nativeElement;
  }

  /** Focus on "More for DSP-221" (after the confirm closed without a delete); false when it is not drawn. */
  focusMore(): boolean {
    const more = this.moreElement();
    more?.focus();
    return !!more;
  }

  focusStatus(): boolean {
    return this.status().focus();
  }

  /** The status menu, open (a request's Reopen); false when there is no pill. */
  openStatus(): boolean {
    return this.status().open();
  }
}
