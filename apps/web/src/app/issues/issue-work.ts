import { Clipboard } from '@angular/cdk/clipboard';
import { Dialog } from '@angular/cdk/dialog';
import {
  ApplicationRef,
  Component,
  LOCALE_ID,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  contentChild,
  TemplateRef,
  type Signal,
} from '@angular/core';
import { Location, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  CODE_BRANCH_PREFIX_DEFAULT,
  branchName,
  type ActivityShow,
  type EpicRef,
  type Issue,
  type IssueLink,
  type LinkAs,
  type PersonRef,
  type ProjectDetail,
  type Status,
  type UpdateIssue,
} from '@wilco/contracts';
import { DeletedIssues } from '../api/deleted-issues';
import { AttachmentsStore } from '../attachments/attachments.store';
import { DropVeil } from '../attachments/drop-veil';
import { FileViewer, VIEWER_FILES } from '../attachments/file-viewer';
import { ButtonDirective } from '../ui/atoms/button';
import { LinkDirective } from '../ui/atoms/link';
import { NOW } from '../ui/format/now';
import { sentenceTime } from '../ui/format/relative-time';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { HOLDER_HEADING, refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { Banner } from '../ui/molecules/banner';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ActivitySection, type ComposerState } from './activity-section';
import type { CommentWriting } from './activity-list';
import { ConflictBanner } from './conflict-banner';
import { refusalWords } from './custom-value';
import { DescriptionCard } from './description-card';
import { DetailsRail, narrowWindow } from './details-rail';
import { ID_PREFIX } from './id-prefix';
import { IssueEditor, type EditResult } from './issue-editor';
import { FOOT_LINES } from '../session/for-you.client';
import { followSaid, releaseWords } from '../session/for-you-words';
import { IssueHeader, type HeaderIssue } from './issue-header';
import { RequestsStore } from './requests.store';
import { RequestLine, holdsAtDone, moveHearWords, namesWords } from './request-line';
import type { IssueSeed } from '../commands/issue-seed';
import { IssueSkeleton, type SkeletonProject } from './issue-skeleton';
import type { SkeletonCrumbs } from './issue-crumbs-skeleton';
import { ProjectsStore } from '../projects/projects.store';
import {
  IssueStore,
  type CommentOutcome,
  type ParentOutcome,
  type Slide,
  type StreamItem,
} from './issue.store';
import { undoMessage, undoNotSaved } from './backlog-messages';
import { doneFold, openChildren, parentSaid, skeletonRows } from './epic-words';
import { MovePanel } from './move-panel';
import { mayWork } from '../session/project-role';
import { ideasPlaces, isIdeaKey } from '../session/ideas-places';
import { SessionStore } from '../session/session.store';
import { readRecentIssues } from '../commands/recent-issues';
import { copyLine } from './board-words';
import { issueCommands } from './issue-commands';
import { orderTargets, sendTo, transitionsFrom } from './move-order';
import { reducedMotion, reordering, withReorderMotion } from '../ui/atoms/reorder-motion';
import { SAVE_MESSAGES, isSaveMessage } from './save-messages';
import { announcePolitely } from '../ui/atoms/announce';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { LinkSearch } from './link-search';
import {
  linkRefused,
  linked,
  putBack,
  removeName,
  removed,
  undoRefused,
  unlinkRefused,
} from './link-words';
import { LinksSection } from './links-section';
import { EpicSection } from './epic-section';
import { CodeSection } from '../code/code-section';
import { CodeStore } from '../code/code.store';
import { ReleaseMoves } from '../code/release-moves';
import { IdeaBody, IdeaHead, IdeaHealth, type IdeaParts } from '../ideas/idea-sections';
import { IdeaPageState } from '../ideas/idea-page-state';
import { ideaShapeOf } from './idea-skeleton-head';
import { IssueHints } from '../commands/issue-hints';
import { LOAD_FAILED, createdSaid, opensOnKey } from './new-issue';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { type LiveRead, LiveUpdates } from '../live/live-updates';
import { Presence } from '../live/presence';
import { LIVE_TAGS, LiveTags, NEWEST_CHANGE, type Who, clientOf } from '../live/live-tags';
import { type Stood, measure, slide, tokenMs } from '../live/flip';
import { editNote } from './edit-note';

/** A page of the stream that did not arrive, worded by the filter it was asked under (comments design "The foot"). */
const MORE_FAILED: Readonly<Record<ActivityShow, string>> = {
  everything: $localize`Earlier comments and changes could not be loaded. Try again.`,
  comments: $localize`Earlier comments could not be loaded. Try again.`,
  changes: $localize`Earlier changes could not be loaded. Try again.`,
};
const ACTIVITY_FAILED = $localize`Activity could not be loaded. Try again.`;
const UNDO = $localize`Undo`;
/** A parent pick refused because the epic was deleted or is no longer one (epics design: a refusal says why). */
const epicGone = (epic: string) =>
  $localize`${epic}:epic: was deleted or is no longer an epic. The issue was updated.`;
const FURTHER = $localize`That comment is further back. Show earlier to reach it.`;
/** An edit of a reply to the customer that adds a mention (422 `reply_mentions`). */
const REPLY_MENTIONS = $localize`Not saved: a reply to the customer mentions nobody. Take the mention out, or write it as a note.`;
/** A reply refused with 422 `not_a_request`: the request stopped taking replies while it was written. */
const NOT_A_REQUEST = $localize`Not sent: this request no longer takes replies to the customer. Your text is kept; write it as a note.`;

/** What writing a comment says (comments design "The composer", "Editing in place", "Deleting"; plan Task 3.8's table). Refusals are toasts; the foot's lines are said where the person is. */
const COMMENT_CONFLICT = $localize`This comment changed while you were editing. Your change was not saved.`;
const CONFLICT_LINE = $localize`Not saved: this comment changed meanwhile.`;
const TOO_LARGE = $localize`Too large to send. Shorten the text and try again.`;
const ID_CONFLICT = $localize`A comment from this draft was already sent. Comment again to add this text as a new comment.`;
const NOT_SENT = $localize`Your comment was not sent. Try again.`;
const ISSUE_GONE = $localize`This issue is no longer there, so your comment was not sent.`;
const EDIT_GONE = $localize`A comment you were editing is no longer there. What you wrote was not saved.`;
const EDIT_DELETED = $localize`This comment was deleted, so your change was not saved.`;
const NOT_DELETED = $localize`The comment was not deleted. Try again.`;
const DELETE_GONE = $localize`This comment is no longer there.`;
const ADDED = $localize`Comment added.`;
const SAVED = $localize`Comment saved.`;
/** Escape closed an editor and kept its draft (issue preview design, "What changes on the issue page"). */
const KEPT_EDIT = $localize`The draft is kept. Edit brings it back.`;
const KEPT_COMMENT = $localize`The draft is kept. Write a comment brings it back.`;
const DELETED = $localize`Comment deleted.`;
const DELETE_HEADING = $localize`Delete this comment?`;
const DELETE_OWN = $localize`Its text is removed for everyone and cannot be brought back. The activity keeps a line that you deleted it.`;
const DELETE_ACTION = $localize`Delete comment`;
const DELETING = $localize`Deleting the comment…`;
type StreamComment = Extract<StreamItem, { type: 'comment' }>;
/** Whose conflict the banner says: the issue's editors (title, labels, description, a move, the rail), or one comment's edit. */
type ConflictOwner = { kind: 'description' } | { kind: 'comment'; id: string };
/** The landed ring's time when the token cannot be read (`--dur-ring`). */
const RING_MS = 700;
/** How long a landing waits for its smooth scroll to arrive before the ring starts anyway. */
const SCROLL_WAIT_MS = 1000;

const projectOf = (key: string) => key.slice(0, key.lastIndexOf('-'));
/** A refused Put back in the undo's words (undo design). */
const PUT_BACK_REFUSALS: Readonly<Record<string, 'moved' | 'edited' | 'archived'>> = {
  moved_meanwhile: 'moved',
  changed_meanwhile: 'edited',
  project_archived: 'archived',
};

/** What the page gives the container to draw as its crumbs: the issue, its project once read, and whether it is an idea. */
export interface CrumbContext {
  $implicit: Issue;
  project: ProjectDetail | null;
  idea: boolean;
}

/** Where `app-issue-work` stands: the issue page, or a preview's frame (issue preview design, "One renderer"). */
export type IssueHolder = 'page' | 'pane' | 'modal';

/** Counts the frames' instances, for their ids. */
let frames = 0;

/**
 * The issue's working container (issue preview design, "One renderer: the page's container in three holders"): the store, the editor and the link search it provides, the state switch, the banners, the header, the move panels, Details, the body with the epic's and the idea's deferred sections, and every handler: what a save's outcome says, the conflict banner, where focus goes after an editor closes, toasts and Undo, links, comments, the delete. The issue page draws it in `app-page` with its crumbs; a preview's frame will draw it with `holder` set. What belongs to an address stays on the page: the route's key and fragment, Recent, the command menu's verbs, and what follows a delete.
 *
 * Inputs: `key`, on whose change a frame first waits for every write on the old issue (`drain()`), so a walk never drops a save; `holder`, `'page'` (empty ids, the title an h1, Details closing under a 640 px window, keys answering outside every frame) or a frame's `'pane'` or `'modal'` (prefixed ids, an h2 title, Details always open, keys answering only with focus inside it, the missing state without its link); `land`, a comment to land on. A template child is drawn as the crumbs, with a `CrumbContext`. Outputs: `shown(issue)` when it is ready and after each change (the page's Recent), `changed(issue)` for every issue the server confirmed for a write (a frame's view patches its row), `gone(key)` after its own delete was confirmed, `deletedAgain(key)` after a restore's Undo, `commentLink(id)` when a comment's time is clicked (the page writes its address). `commands` are the command menu's verbs for it.
 */
@Component({
  selector: 'app-issue-work',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    ButtonDirective,
    LinkDirective,
    PageState,
    IssueHeader,
    RequestLine,
    MovePanel,
    DescriptionCard,
    LinksSection,
    EpicSection,
    CodeSection,
    ActivitySection,
    DetailsRail,
    ConflictBanner,
    IssueSkeleton,
    Banner,
    PageHeader,
    IdeaHead,
    IdeaHealth,
    IdeaBody,
    DropVeil,
    FileViewer,
  ],
  providers: [
    IssueStore,
    IssueEditor,
    // A request's Nothing to answer and its Undo, the queue's own calls (solved-when-shipped plan, Task 4.5).
    RequestsStore,
    // Who changed a field just now, beside its value in Details (live updates design, option B).
    LiveTags,
    { provide: LIVE_TAGS, useFactory: () => inject(LiveTags).tags },
    AttachmentsStore,
    { provide: VIEWER_FILES, useExisting: AttachmentsStore },
    LinkSearch,
    IdeaPageState,
    { provide: ID_PREFIX, useFactory: () => inject(IssueWork).ids },
    { provide: HOLDER_HEADING, useFactory: () => inject(IssueWork).heading },
    // The view's foot lines stop at the issue: the rows it draws (an epic's children) say none, in every holder (For you design, invariant 6).
    { provide: FOOT_LINES, useValue: null },
  ],
  host: {
    '(document:keydown)': 'linkKey($event); followKey($event); releaseKey($event)',
    '[attr.data-key-holder]': "holder() === 'page' ? null : ''",
  },
  templateUrl: './issue-work.html',
  styles: `
    /* The page's own boxes: the container adds none of its own (issue preview plan, task 1b.2). */
    :host {
      display: contents;
    }
    /* issue-c frames 01, 05 and 08 on the reading grid (design 2026-11-23): the header and the body in the main column, Details beside them at a fixed 380 (32 apart), the header 28 above the body. In the page's order Details comes right after the header, so Tab goes from the status into the rail and the single column of a narrow sheet shows Details before the description and the history. */
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
      grid-template-rows: auto 1fr;
      grid-template-areas:
        'head rail'
        'body rail';
      gap: var(--space-28) var(--space-32);
      align-items: start;
    }
    .head {
      grid-area: head;
      min-inline-size: 0;
    }
    /* The page header spaces nothing here: the grid's gap stands between the header and the body, and the move panel its own 24. Its heading part is not clipped, so the focus ring of the title and the status shows; its help stands at the top, centred on the 20 px key line, as the key line's "⋯" is. */
    app-page-header {
      --page-header-space: 0;
      --page-header-text-overflow: visible;
      --page-header-actions-align: flex-start;
      --page-header-actions-offset: calc((var(--space-20) - var(--control-md)) / 2);
    }
    .heading {
      flex: 1 1 100%;
      min-inline-size: 0;
    }
    /* issue-c frames 12 and 22: the move panel sits 24 under the status row, in the header's column, so it stays next to the pill at every width. */
    app-move-panel {
      margin-block-start: var(--space-24);
    }
    /* issue-c frame 20: the conflict 20 above the key line; the archived banner too (settings-issue-fields frame 08). */
    app-conflict-banner,
    .archived,
    .deleted {
      margin-block-end: var(--space-20);
    }
    /* The issue arrives as the project list's rows do after a skeleton: a fade, opacity only, and only when the skeleton came into sight, so a quick load does not stack a second movement on the page enter (4.2). */
    .layout.arrived {
      animation: wl-fade-in var(--dur-slow) var(--curve-out) both;
    }
    /* Under a header drawn from a seed, the header stays as it stood: only what the skeleton held fades in (issue preview design, "States"). */
    .layout.arrived.kept-head {
      animation: none;
    }
    .layout.arrived.kept-head > :not(.head) {
      animation: wl-fade-in var(--dur-slow) var(--curve-out) both;
    }
    app-details-rail {
      grid-area: rail;
      min-inline-size: 0;
    }
    /* An idea's body and Details wait out of sight for the idea's part, then fade in together (ideas design: nothing moves when they come). */
    .idea-waiting :is(.body, app-details-rail) {
      visibility: hidden;
    }
    .idea-shown :is(.body, app-details-rail) {
      animation: wl-fade-in var(--dur-slow) var(--curve-out) both;
    }
    .body {
      grid-area: body;
      display: flex;
      flex-direction: column;
      gap: var(--space-28);
      min-inline-size: 0;
    }
    /* Holds the epic section's room while its chunk arrives, as tall as the section's skeleton: its heading, a sub-head's room when the epic has open issues, a row for each (\`skeletonRows\`), "Show what is done" when the epic counts done issues (\`doneFold\`) and the adder, so what is under it does not move when the chunk comes. */
    .epic-room {
      --epic-head: 0px;
      --epic-fold: 0px;
      --epic-adder: 0px;
      --epic-row: var(--control-xxl);
      min-block-size: calc(
        var(--control-sm) + var(--space-12) + var(--epic-head) + var(--epic-row) *
          var(--epic-rows) + var(--epic-fold) + var(--epic-adder)
      );
    }
    /* Holds the Code section's room (its folded head: one line, two under 640) while its chunk and the issue's code arrive, when the project uses a repository or is not known yet: Activity under it does not move. */
    .code-room {
      min-block-size: var(--space-56);
    }
    /* An epic's room with its branch's row (epic branch design), from the first paint: the issue read says how many repositories hold the branch (minors round 2). The row's 48, or its lines (one per repository) between its 8 and 8. */
    .code-room.with-row {
      min-block-size: calc(
        var(--space-56) +
          max(
            var(--space-48),
            var(--space-16) +
              max(
                var(--control-md),
                var(--row-lines) * var(--lh-small) + (var(--row-lines) - 1) * var(--space-2)
              )
          )
      );
    }
    .epic-room.headed {
      --epic-head: calc(var(--space-14) + var(--lh-caption) + var(--space-2));
    }
    .epic-room.folded {
      --epic-fold: var(--control-xl);
    }
    .epic-room.adding {
      --epic-adder: var(--control-xl);
    }
    /* The skeleton's two-line rows under 640, as tall as a real row with a one-line title. */
    @media (width < 640px) {
      .epic-room {
        --epic-row: var(--list-row-two-line);
      }
      .code-room {
        min-block-size: calc(var(--space-56) + var(--space-14));
      }
      /* Under 640 the row is its label, then its lines in one column, a repository's lines close together and the repositories 2 apart. */
      .code-room.with-row {
        min-block-size: calc(
          var(--space-56) + var(--space-14) + var(--space-16) + var(--lh-body) + var(--space-4) +
            var(--row-lines-narrow) * var(--lh-small) + (var(--row-lines) - 1) * var(--space-2)
        );
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .epic-room {
        --epic-row: var(--list-row-two-line);
      }
      .code-room {
        min-block-size: calc(var(--space-56) + var(--space-14));
      }
      /* Under 640 the row is its label, then its lines in one column, a repository's lines close together and the repositories 2 apart. */
      .code-room.with-row {
        min-block-size: calc(
          var(--space-56) + var(--space-14) + var(--space-16) + var(--lh-body) + var(--space-4) +
            var(--row-lines-narrow) * var(--lh-small) + (var(--row-lines) - 1) * var(--space-2)
        );
      }
    }
    /* Activity sits 36 under the description (28 and 8). */
    app-activity-section {
      margin-block-start: var(--space-8);
    }
    /* A sheet too narrow for the content beside a 380 panel (under 900 px, and at 1024 with the sidebar open): Details goes under the header and takes the column's width, from 640 of sheet with its rows in two columns (option B, details-768 prototype; \`details-rail.ts\`), under 640 the closed Details (frame 09). It kept the panel's 380 below 640 of sheet, which only a 640 to 655 window reached, the sidebar away (minors round 3, review-cs2 note). */
    @container sheet (width < 960px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: none;
        grid-template-areas: 'head' 'rail' 'body';
        row-gap: var(--space-24);
      }
    }
  `,
})
export class IssueWork {
  readonly key = input.required<string>();
  readonly holder = input<IssueHolder>('page');
  /** A comment to land on (`#comment-<uuid>` on the page's address). */
  readonly land = input<string | null>(null);
  /** A file to open in the viewer once the issue's files are read (`?file=<id>`, attachments design). */
  readonly file = input<string | null>(null);
  /** What a frame's opener row knows of the issue (issue preview design, call 34): its header is drawn from it at once, held, while the issue is read. Taken when the key changes, for that key only, so one arriving later never swaps a skeleton for a header. */
  readonly seed = input<IssueSeed | null>(null);
  private readonly seedNow = signal<IssueSeed | null>(null);
  /** The seed's header while the store holds no confirmed issue for its key (a first read, or a walk waiting for the last issue's writes); null once the issue is read, missing or failed. */
  private readonly lookersOf = signal<Signal<readonly PersonRef[]> | null>(null);
  /** Who else has this issue open now (presence). */
  protected readonly lookers = computed(() => this.lookersOf()?.() ?? []);
  protected readonly held = computed(() => {
    const seed = this.seedNow();
    const state = this.store.state();
    if (!seed || state === 'missing' || state === 'failed') return null;
    if ((state === 'ready' || state === 'deleted') && this.store.issue()?.key === seed.key)
      return null;
    return seed;
  });
  /** What the one header draws: the seed's shape, held, until the issue is read, then the issue; one header throughout, so nothing in it is drawn anew when the issue lands. */
  protected readonly top = computed(() => {
    const seed = this.held();
    if (!seed) {
      const issue = this.store.issue();
      return (
        issue && {
          issue: issue as HeaderIssue,
          held: false,
          may: this.canUpdate(),
          admin: this.canDelete(),
          project: this.store.project(),
          next: this.isIdea() ? null : this.next(),
        }
      );
    }
    const { project, ...row } = seed;
    const issue: HeaderIssue = {
      ...row,
      transitions: transitionsFrom(project, row.status),
      delivers: null,
      children: null,
    };
    const may = mayWork(project);
    return {
      issue,
      held: true,
      may,
      admin: may && project.role === 'Admin',
      project,
      next: may ? sendTo(project, row.status) : null,
    };
  });
  readonly shown = output<Issue>();
  /** Every issue the server confirmed for a save, an Undo or a read again after one, as answered, even after the frame moved on (issue preview design, call 29): the view patches its row from it. */
  readonly changed = output<Issue>();
  /** The key of an issue a comment was sent on from the composer, once the server took it (For you's row says "You commented at …"); a comment changes no field, so it is not a `changed`. */
  readonly commented = output<string>();
  readonly gone = output<string>();
  readonly deletedAgain = output<string>();
  readonly commentLink = output<string>();
  /** The person followed or stopped following the issue here (F, the toggle, or its Undo), once the server answered: For you's row says so in place. */
  readonly followed = output<{ key: string; following: boolean }>();
  /** The person said there was nothing to answer here (X, the button beside the comment, the command), or took it back with Undo, once the server answered: For you's row says so in place. */
  readonly released = output<{ key: string; released: boolean }>();
  protected readonly crumbs = contentChild<TemplateRef<CrumbContext>>(TemplateRef);
  /** What the crumbs are drawn with. A signal, not an object literal in the template: a literal of three values would bring Angular's three-value pure function into the initial bundle. */
  protected readonly crumbContext = computed<CrumbContext | null>(() => {
    const issue = this.store.issue();
    return issue && { $implicit: issue, project: this.store.project(), idea: this.isIdea() };
  });
  private readonly frame = `p${++frames}-`;
  /** Before each part's fixed id (`ID_PREFIX`): none on the page, so its ids are as they always were. */
  readonly ids = computed(() => (this.holder() === 'page' ? '' : this.frame));
  /** The title's heading level: the page's h1, an h2 in a frame. */
  protected readonly level = computed(() => (this.holder() === 'page' ? 1 : 2));
  /** The missing state's sentence. On the page, where a sent link leads, and only when the key names no project the person reads, it also says whom to ask: the same for a private project and one that never existed, so it tells nothing the way out ("All projects") does not (flow scan and review 2026-12-18). A member of the project is not told to ask to be added; a frame's issue came from a list. The project is read before the missing state is drawn (`findProjectOf`), so the sentence never changes after it. */
  protected readonly missingSaid = computed(() =>
    this.holder() === 'page' && !this.store.project()
      ? $localize`There is no issue with this key, or you cannot see it. If someone sent you this link, ask them to add you to its project.`
      : $localize`There is no issue with this key, or you cannot see it.`,
  );
  private readonly narrowWindow = narrowWindow();
  /** Details as a closed disclosure: a page under a 640 px window; never in a frame (issue preview design, call 25). */
  protected readonly narrow = computed(() => this.narrowWindow() && this.holder() === 'page');
  protected readonly store = inject(IssueStore);
  protected readonly editor = inject(IssueEditor);
  private readonly toasts = inject(ToastService);
  private readonly requests = inject(RequestsStore);
  /** The issue's files (attachments design): read once the issue is, again on each live read, and after each text that may take or let go of one is saved or sent. */
  protected readonly files = inject(AttachmentsStore);
  protected readonly viewerOn = signal(false);
  private readonly injector = inject(Injector);
  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Where focus goes when nothing nearer is left: this container's own heading (the title, or the state's), never the h1 of a page it stands over (issue preview design, call 33); provided as `HOLDER_HEADING` to the parts' refocus too. */
  readonly heading = () =>
    this.host.querySelector<HTMLElement>('app-issue-title .title, app-page-state .wl-page-title');
  private readonly session = inject(SessionStore);
  /** From the caller's role in the project (decision 6), never the session's rules: a Viewer changes nothing, a Member of a private project may. */
  protected readonly canUpdate = computed(
    () => this.store.state() === 'ready' && mayWork(this.store.project()),
  );
  private readonly deletedIssues = inject(DeletedIssues);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** The banner's Restore is on its way. */
  protected readonly restoring = signal(false);
  /** A restore's Undo is on its way: a second press sends nothing. */
  private undoingRestore = false;
  /** The deleted page's banner (deleted issues design): who deleted it and when ("When, in a sentence"), that only Admins see it, and why it cannot be restored when it cannot. */
  protected readonly deletedWords = computed(() => {
    const deletion = this.store.deletion();
    const key = this.store.issue()?.key ?? this.key();
    if (!deletion) return '';
    const name = deletion.deleted.by.name;
    const { words, on } = sentenceTime(new Date(deletion.deleted.at), this.now(), this.locale);
    const said = on
      ? $localize`${key}:key: was deleted by ${name}:name: on ${words}:date:.`
      : $localize`${key}:key: was deleted by ${name}:name: ${words}:when:.`;
    const only = $localize`Only Admins see this page.`;
    return deletion.restorable
      ? `${said} ${only}`
      : `${said} ${only} ${$localize`It cannot be restored: its status or type was retired after it was deleted.`}`;
  });
  /** Restore in the banner: for the project's Admins, in a project that is not archived, when its status and type are still there. */
  protected readonly mayRestore = computed(() => {
    const project = this.store.project();
    return (
      !!this.store.deletion()?.restorable &&
      project?.role === 'Admin' &&
      project.archivedAt === null
    );
  });
  protected readonly openChildren = openChildren;
  protected readonly skeletonRows = skeletonRows;
  protected readonly doneFold = doneFold;
  private readonly location = inject(Location);
  /** Another filter's first page is on its way. */
  protected readonly switching = signal(false);
  /** A link's comment is being read through (`?through=`): the foot is busy. */
  protected readonly reading = signal(false);
  private switches = 0;
  private landedRow: HTMLElement | null = null;
  /** Stops waiting for a smooth scroll to arrive, when another landing comes first. */
  private arrived: (() => void) | null = null;
  private landedTimer: ReturnType<typeof setTimeout> | undefined;
  /** The absolute address of a comment of this issue, for its time link and Copy link. */
  protected readonly linkTo = (id: string): string =>
    `${window.location.origin}${this.location.prepareExternalUrl(this.commentPath(id))}`;
  protected readonly canMove = this.canUpdate;
  /** A code rule's move offers Put back while it is the issue's newest status change, to a reader who may move the issue (code rules design, decision 6). */
  protected readonly undoable = computed(() => {
    if (!this.canMove()) return null;
    const newest = this.store
      .activity()
      .find(
        (item) =>
          item.type === 'change' && item.changes.some((change) => change.kind === 'transitioned'),
      );
    return newest?.type === 'change' && newest.rule ? newest.requestId : null;
  });
  /** "More for DSP-221" on the key line (deleted issues design): for the project's Admins (organisation Owners and Admins read as Admins), on a live issue, in a project that is not archived; the command menu's Delete… is offered by the same rule. */
  protected readonly canDelete = computed(
    () => this.canUpdate() && this.store.project()?.role === 'Admin',
  );
  /** "Send to" beside the status pill (d-beacon-signal issue.html): the status the command menu's Move preselects (the first forward target, in a delivery project the first not drawn with the red ring, else the first done one for an open issue; none for a done issue), for a person who may move it; none while a move panel is open, whose note a send would lose. */
  protected readonly next = computed(() => {
    const issue = this.store.issue();
    const project = this.store.project();
    if (!this.canMove() || !issue || !project || this.editor.moving() !== null) return null;
    const targets = orderTargets(project, issue);
    return targets.allowed.find((target) => target.status.id === targets.preselect)?.status ?? null;
  });
  protected readonly retry = new Retry(this.heading);
  /** A version conflict is said in the banner above the header (wave C decision 13, the owner's choice), not in a toast; the last conflict of either kind is the one it says (comments design "Editing in place"). `withDraft`: an editor was open when it came, and the banner goes when that draft closes; `count`: the conflicts while it is shown; `owner`: the editor it belongs to, so a comment's banner goes with its edit and a description save that works leaves it. */
  protected readonly conflict = signal<{
    withDraft: boolean;
    count: number;
    message: string;
    owner: ConflictOwner;
  } | null>(null);
  private readonly confirm = inject(ConfirmDialog);
  /** The composer's foot line (`id_conflict`, too large). */
  private readonly composerStatus = signal<string | null>(null);
  /** Why the open composer was stopped, read-only with Close: the role (its draft kept on Close) or its issue gone. */
  private readonly composerStop = signal<'role' | 'gone' | null>(null);
  /** The open edit's foot line (a conflict, too large). */
  private readonly editStatus = signal<string | null>(null);
  /** The open edit was refused for the role: read-only with Close, its draft kept on Close, whether or not the project could be read again. */
  private readonly editStop = signal(false);
  /** The comment whose delete is on its way. */
  private readonly deleting = signal<string | null>(null);
  /** The issue's own delete is on its way (the key line's "⋯" is held meanwhile). */
  protected readonly removing = signal(false);
  /** A follow toggle or its Undo is on its way: a second press sends nothing (the toggle keeps its look, so nothing blinks). */
  protected readonly followBusy = signal(false);
  /** A release or its Undo is on its way: a second press sends nothing. */
  private releaseBusy = false;
  /** In a frame the key line draws no "⋯": its Delete issue… stands in the frame head's menu, after the click setting (polish 2, point 2). Offered by the page's rule (`top.admin`); `held` while the seed stands or a delete runs. Null on the page, or where it is not offered. */
  readonly frameDelete = computed(() => {
    const top = this.top();
    return this.holder() !== 'page' && top?.admin ? { held: top.held || this.removing() } : null;
  });
  /** The kept edit draft has been opened again (or let be): only then does a link land, so the two never read the stream at once. */
  private readonly settled = signal(false);
  /** The composer row (comments plan Task 3.8): the person's face and "Write a comment", the open form, or why this person cannot comment. An open form stays whatever the role becomes, read-only with Close (plan decision 27). */
  /** "Request 14 of Northwind Logistics": a customer's request's number for its company, beside the key. */
  protected readonly requestOf = computed(() => {
    const request = this.store.issue()?.request;
    return request
      ? $localize`Request ${request.number}:number: of ${request.company.name}:company:`
      : null;
  });
  /** On a live request, who a reply goes to (Customer Service design, "Reply to customer"): the person who raised it and every customer who wrote on it, by email, and the company that sees it in the portal; null where there is no Reply mode. */
  protected readonly replyTo = computed(() => {
    const request = this.store.issue()?.request;
    if (!request?.live) return null;
    // From the request itself, by the mail's own rule, whatever the activity's filter or paging shows (review I2); the person who raised it first.
    const people = [...request.emailed].sort(
      (a, b) => Number(b.id === request.requester?.id) - Number(a.id === request.requester?.id),
    );
    const first = people[0]?.name ?? request.company.name;
    return {
      first,
      people: namesWords(people.map((person) => person.name)),
      one: people.length < 2,
      company: request.company.name,
    };
  });
  protected readonly composer = computed<ComposerState | null>(() => {
    const person = this.session.person();
    const project = this.store.project();
    if (!person || !project) return null;
    const may = mayWork(project) ? 'write' : project.archivedAt ? 'archived' : 'viewer';
    return {
      person: { id: person.id, name: person.name, image: person.image },
      may,
      projectName: project.name,
      open: this.editor.composerOpen(),
      draft: this.editor.composerDraft(),
      restored: this.editor.composerRestored(),
      kept: this.editor.composerKept(),
      sending: this.editor.sending(),
      status: this.composerStatus(),
      readOnly: may !== 'write' || this.composerStop() !== null,
      reply: this.replyTo(),
      mode: this.replyTo() ? this.editor.composerMode() : 'note',
    };
  });
  /** Edit and Delete… by plan decision 27 (Edit for the writer who may work, Delete… for the writer or a project Admin who may work), and the one open edit: read-only with Close once the role is lost, the comment deleted or gone, or it is not this person's. */
  protected readonly writing = computed<CommentWriting>(() => {
    const me = this.session.person()?.id ?? null;
    const editing = this.editor.editing()?.id ?? null;
    const item = editing === null ? undefined : this.commentItem(editing);
    return {
      me,
      mayWork: this.canUpdate(),
      // An idea's page draws no menus for a person who may not change it (ideas design, "Not on the board"), as its Status updates draw none; elsewhere a Viewer keeps Copy link.
      menus: !this.isIdea() || this.canUpdate(),
      admin: this.store.project()?.role === 'Admin',
      editing,
      editText: this.editor.editDraft(),
      editBusy: this.editor.savingComment(),
      editStatus: this.editStatus(),
      editReadOnly:
        !this.canUpdate() ||
        this.editStop() ||
        !item ||
        item.deleted !== null ||
        'gone' in item ||
        item.author.id !== me,
      editRestored: this.editor.editRestored(),
      kept: this.editor.editKept(),
      waiting: this.store.follow()?.waiting?.commentId ?? null,
      deleting: this.deleting(),
    };
  });
  /** The sentences of refused custom values, by field id, under their rows. */
  protected readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
  /** The names of the fields last sent, to say which one went when the answer takes it away. */
  private readonly goneNames = new Map<string, string>();
  /** The skeleton came into sight (its delayed fade started after --delay-busy): the issue then fades in when it arrives. */
  protected readonly waited = signal(false);
  private readonly header = viewChild(IssueHeader);
  private readonly card = viewChild(DescriptionCard);
  private readonly activity = viewChild(ActivitySection);
  private readonly rail = viewChild(DetailsRail);
  private readonly clipboard = inject(Clipboard);
  private readonly dialogs = inject(Dialog);
  /** The link picker's search (links plan decision 23), the only part of the section that calls the API. */
  protected readonly search = inject(LinkSearch);
  private readonly linksSection = viewChild(LinksSection);
  /** The link picker is open (links design "The picker"). */
  protected readonly linking = signal(false);
  /** A link is on its way: further Enter and clicks are ignored. */
  protected readonly linkBusy = signal(false);
  /** The last link's refusal, in the picker's note line. */
  protected readonly linkNote = signal<string | null>(null);
  /** The person's recently opened issues, read each time the picker opens. */
  protected readonly recent = computed(() =>
    this.linking() ? readRecentIssues(this.session.person()?.id) : [],
  );
  /** The removed link the toast's Undo would put back, while the toast offers it. */
  private undoOffer: IssueLink | null = null;
  /** Rows whose remove is on its way (by the other end's id): a second press does nothing. */
  private readonly unlinking = new Set<string>();
  /** Where focus goes when a change of the links list took the focused control away: set before each change. */
  private linkFocus: () => HTMLElement | null = () => null;
  /** A change of the links list inside the reorder motion (design system 4.2; deleted issues design, open question 9): the leaving row's picture fades while the rows under it, the card's edge and Activity slide, the returning row's fades in; focus, when the change took it away, goes to `linkFocus` as soon as the change has rendered, never resting on the body. */
  private readonly slideLinks: Slide = (change) =>
    withReorderMotion(
      () => {
        change();
        this.refocus(() => this.linkFocus());
      },
      this.app,
      reducedMotion(),
      ['links'],
    );
  /** Activity, under the links, slides with them while a link row leaves or returns. */
  protected readonly linksSliding = computed(() => reordering().has('links'));
  /** An idea's page (ideas design, "The web: the idea's page"): the issue page with the idea's sections, loaded with `@defer` from the idea's one chunk, and the developers' parts hidden. */
  protected readonly isIdea = computed(() => this.store.issue()?.projectKind === 'ideas');
  /** An idea's key before the issue is read (the session's Ideas, `isIdeaKey`), with what its header and Details will hold as the Ideas list's row and board say it, else as the session's place for its Ideas says (`ideaShapeOf`): the loading skeleton then draws the idea's header, so nothing under it jumps when the idea arrives. Null for any other key. */
  protected readonly ideaShape = computed(() => {
    const key = this.key();
    if (!isIdeaKey(this.session, key)) return null;
    const board = this.ideaPage.board();
    const project = key.replace(/-[0-9]+$/, '');
    return ideaShapeOf(
      board?.items.find((idea) => idea.key === key),
      board?.project.key === project ? board : null,
      ideasPlaces(this.session).find((place) => place.key === project),
    );
  });
  /** What the rows the person saw say of issues (\`IssueHints\`): the loading skeleton's title and status row. */
  protected readonly hints = inject(IssueHints);
  private readonly projectList = inject(ProjectsStore);
  /** What the page's crumbs will say, known before the read: the loading skeleton lays them out as the page will, so nothing under them jumps when the issue arrives (review-phone I-2). An idea's project as the session's Ideas name it; an issue's as the person's project list does, and its epic as a row said it. */
  protected readonly skeletonCrumbs = computed<SkeletonCrumbs>(() => {
    const key = this.key();
    const project = projectOf(key);
    if (this.ideaShape()) {
      const place = ideasPlaces(this.session).find((each) => each.key === project);
      return { idea: true, project: place?.parentKey ? place.name : null };
    }
    return {
      idea: false,
      project: this.projectList.projects()?.find((each) => each.key === project)?.name ?? null,
      epic: this.hints.of(key)?.epic?.title ?? null,
      key,
    };
  });
  protected readonly code = inject(CodeStore);
  /** What the page knows of the key's project before the read, for the skeleton's Details (review-phone minor 7): sprints from the person's project list, environments from its code settings when this visit read them. */
  protected readonly skeletonProject = computed<SkeletonProject>(() => {
    const key = projectOf(this.key());
    const listed = this.projectList.projects()?.find((each) => each.key === key);
    const code = this.code.project(key);
    return {
      ...(listed && { sprints: listed.sprints }),
      ...(code && { environments: code.environments.length > 0 }),
    };
  });
  private readonly releaseMoves = inject(ReleaseMoves);
  /** The issue whose code the page reads (code-and-releases design, "The issue page"): a delivery project's live issue once it is read; null for an idea or a deleted issue. */
  protected readonly codeKey = computed(() => {
    const issue = this.store.issue();
    // A deleted issue's code is read by nobody (design, "Privacy").
    return issue?.key === this.key() && issue.projectKind === 'delivery' && !this.store.deletion()
      ? issue.key
      : null;
  });
  /** What "Copy branch name" copies: the project's prefix (read once per project, the default until it is), the key and the title's first words; null on an idea and on a deleted issue. */
  protected branchNameOf(issue: HeaderIssue): string | null {
    if (this.isIdea() || this.store.deletion()) return null;
    const prefix =
      this.code.project(projectOf(issue.key))?.branchPrefix ?? CODE_BRANCH_PREFIX_DEFAULT;
    return branchName(prefix, issue.key, issue.title);
  }
  /** Details' Environment and Release rows (code-and-releases design, "Details, the Environment row", "The issue's release without environments"): null draws none (not a delivery issue, a deleted one, a refused read); undefined while a project with environments reads where the issue is (the two rows hold their room); `railHeld` while the project's code settings are unknown, and in a project without environments while it reads which release holds the issue (the body's skeleton stays, as for the issue itself), so nothing in Details moves when the reads land. */
  private readonly railProject = computed(() => {
    const issue = this.store.issue();
    return issue?.projectKind === 'delivery' && !this.store.deletion()
      ? this.code.project(projectOf(issue.key))
      : null;
  });
  protected readonly railHeld = computed(() => {
    const project = this.railProject();
    const key = this.store.issue()?.key;
    return (
      project === undefined ||
      (!!key &&
        !!project &&
        !project.environments.length &&
        this.code.environments(key) === undefined)
    );
  });
  protected readonly railWhere = computed(() => {
    const key = this.store.issue()?.key;
    return key && this.railProject() ? this.code.environments(key) : null;
  });
  /** The lines of the epic's branch row under 640 for `n` repositories holding its branch: per repository its branch and state, and its name with two or more (the code room holds them while the epic's code or the section's chunk comes). */
  protected rowLinesNarrow(n: number): number {
    return n * (n > 1 ? 3 : 2);
  }

  /** The Code section's room is held while the issue's code is read, when the project uses a repository or is not yet known to (a project whose settings cannot be read draws no section). */
  protected readonly codeRoom = (key: string): boolean => {
    const project = this.code.project(projectOf(key));
    return project === undefined || project?.repositories.some((repo) => repo.used) === true;
  };
  /** What the idea's part says once it has read the idea (the kicker, the description after the pitch, Details' rows), for this key only; the body and the rail stay out of sight until then, so nothing moves when they come. */
  protected readonly idea = linkedSignal<string, IdeaParts | null>({
    source: () => this.key(),
    computation: () => null,
  });
  protected readonly ideaWaiting = computed(() => this.isIdea() && !this.idea()?.ready);
  /** The not-on-board line on an idea's page: only for a person who reads a live idea on a live board and may not change it. On the board, every part of the idea's page takes `canUpdate()` alone; an archived board and a deleted idea say why in their own banners. */
  protected readonly ideaReader = computed(
    () => this.store.state() === 'ready' && !this.canUpdate() && !this.store.project()?.archivedAt,
  );
  /** An idea's move to a done status asks its own question (ideas design, "Stages and their plain names"): Shipped, the first done status, "What changed for customers?", optional; any other done one (Not doing) "Why not? …", required. Null for every other move. */
  protected readonly ideaNote = (target: Status): { label: string; required: boolean } | null => {
    if (!this.isIdea() || target.category !== 'done') return null;
    const first = this.store.project()?.statuses.find((status) => status.category === 'done');
    return first?.id === target.id
      ? { label: $localize`What changed for customers?`, required: false }
      : { label: $localize`Why not? Everyone on the board reads this.`, required: true };
  };
  /** On a request, a move to a done status says who hears and when (solved-when-shipped design, support F8), with the project's setting while its fix would hold it; null for every other move. */
  protected readonly moveHear = (
    target: Status,
  ): { text: string; setting: { label: string; link: readonly string[] } | null } | null => {
    const request = this.store.issue()?.request;
    const project = this.store.project();
    if (!request || !project || target.category !== 'done') return null;
    const closed = target.resolutions.length > 0;
    const text = moveHearWords(request, closed, this.locale);
    if (text === null) return null;
    return {
      text,
      setting:
        holdsAtDone(request, closed) && request.emailed.length > 0
          ? {
              label: $localize`${project.name}:project:’s setting`,
              link: ['/projects', project.key, 'settings', 'service'],
            }
          : null,
    };
  };
  protected readonly whyHeading = $localize`Why it matters, and for whom`;
  protected readonly whyHint = $localize`The first paragraph is the pitch on the list.`;
  /** What the command menu offers for this issue (design 2026-11-24), which the page provides: the issue's verbs, built from what the page shows, each ending in the page's own handler. A commit that saved puts focus on the heading when the change took the focused control away (the status pill with no move left). */
  readonly commands = computed(() =>
    issueCommands(
      {
        key: this.key(),
        state: this.store.state(),
        issue: this.store.issue(),
        project: this.store.project(),
        people: this.store.people(),
        sprints: this.store.sprints(),
        epics: this.store.epicChoices.epics(),
        where: this.railWhere() ?? null,
        me: this.session.person()?.id ?? null,
        canUpdate: this.canUpdate(),
        editing: this.editor.editingDescription(),
        moving: this.editor.moving() !== null,
        commenting: this.editor.composerOpen(),
        linking: this.linking(),
        following: this.store.follow()?.following ?? null,
        waiting: !!this.store.follow()?.waiting,
        idea: this.isIdea(),
        postUpdate: this.idea()?.compose ?? null,
      },
      {
        // Every stage change of an idea goes through the move panel (ideas design), so the menu opens it there and moves nothing itself.
        move: (target, extra) =>
          this.isIdea() ? this.openMove(target) : this.refocused(this.move(target, extra)),
        pick: (change) => this.refocused(this.pick(change)),
        plan: (sprint) => this.refocused(this.plan(sprint)),
        setRelease: (name) => this.setRelease(name, true),
        parent: (key) => this.refocused(this.setParent(key)),
        copy: () => this.copy(),
        edit: () => this.editDescription(),
        comment: () => this.openComposer(),
        link: () => this.openLinking(true),
        follow: () => void this.toggleFollow(),
        release: () => void this.release(),
        remove: () => void this.removeIssue('command'),
      },
    ),
  );

  /** A field of the issue is open (the title, labels, a move, the description, the composer, an edit, the link picker): a frame's Escape leaves it to that field (issue preview design, call 28). */
  readonly fieldOpen = computed(
    () =>
      this.editor.editingTitle() ||
      this.editor.editingLabels() ||
      this.editor.moving() !== null ||
      this.editor.editingDescription() ||
      this.editor.composerOpen() ||
      this.editor.editing() !== null ||
      this.linking(),
  );

  /** In a frame, Activity's foot leads to the issue's page for the rest (issue preview design, "Activity in a frame"); none on the page. */
  protected readonly activityFoot = computed(() =>
    this.holder() === 'page' ? null : { key: this.store.issue()?.key ?? this.key() },
  );

  /** Nothing to open for this key (not found, or hidden): a frame's head offers no Open. */
  readonly missing = computed(() => this.store.state() === 'missing');

  /** Resolves once every write on the issue has its answer, an idea's own writes (an update, an attach) done with it (a frame's close waits for it before it says `closed`). */
  async drain(): Promise<void> {
    await Promise.all([this.store.drain(), this.ideaPage.drain()]);
  }

  private readonly ideaPage = inject(IdeaPageState);
  private readonly liveTags = inject(LiveTags);
  /** When "… commented." was last said: at most once every 10 s (live updates design, "Screen readers"). */
  private commentSaidAt = Number.NEGATIVE_INFINITY;
  /** The notes under a title or description written here while someone changed it (live updates design, "Conflicts"). */
  protected readonly titleNote = computed(() => {
    const who = this.editor.titleNote();
    return who ? editNote('title', who) : null;
  });
  protected readonly descriptionNote = computed(() => {
    const who = this.editor.descriptionNote();
    return who ? editNote('description', who) : null;
  });

  /** A live read (live updates design, "What is live"): the issue, its links and Activity read again quietly once every write here has its answer; an epic's issues and an idea's Delivered by with them. New entries fade in and the rest slide down; a field someone else changed wears their who-tag beside its value; a title or description being written here gets the note under it (a catch-up too, which marks nobody); another person's comment is said politely. The issue's files are read with it. */
  private async liveRead(read: LiveRead): Promise<void> {
    const key = this.key();
    // The issue's files beside it, so a file another person added or deleted shows as its entry in Activity does.
    if (this.store.state() === 'ready' && this.store.issue()?.key === key)
      void this.files.load(key);
    // Where the rows stand just before the answer is drawn, not when the read began: a read that waited out the page's first load (the stream's catch-up on a slow load) would find no rows yet and fade in every row the load had drawn meanwhile.
    let measured = null as Stood | null;
    const answer = await this.store.live(() => (measured = measure(this.host)));
    const stood = measured;
    if (!answer || !stood || key !== this.key()) return;
    const issue = this.store.issue();
    if (issue?.type.level === 'epic') this.store.readsAgain.update((reads) => reads + 1);
    if (this.isIdea()) void this.ideaPage.refresh(key);
    afterNextRender(() => slide(this.host, stood), { injector: this.injector });
    const me = this.session.person()?.id ?? null;
    const fields = new Map<string, Who>();
    let newest: Who | null = null;
    let commented: string | null = null;
    // Oldest first, so the newest change of a field names it.
    for (const entry of [...answer.fresh].reverse()) {
      if (entry.type === 'comment') {
        if (entry.author.id !== me && !entry.deleted) commented = entry.author.name;
        continue;
      }
      if (!entry.actor) continue;
      const who: Who = { person: entry.actor, client: clientOf(entry) };
      for (const change of entry.changes) {
        const field = change.kind === 'transitioned' ? 'status' : change.field;
        if (!field) continue;
        if (issue && (field === 'title' || field === 'description'))
          this.editor.heard(field, issue, who);
        if (entry.actor.id !== me) fields.set(field, who);
      }
      if (entry.actor.id !== me && entry.changes.length > 0) newest = who;
    }
    if (read.catchUp) return;
    // Under 640 Details is folded: the header says who beside the status (the owner's call, 2026-12-11).
    if (newest && this.narrow()) fields.set(NEWEST_CHANGE, newest);
    this.liveTags.show(fields);
    if (commented !== null && Date.now() - this.commentSaidAt >= 10_000) {
      this.commentSaidAt = Date.now();
      announcePolitely(this.injector, $localize`${commented}:name: commented.`);
    }
  }

  /** A pane over this page changed something (issue preview plan, call 13): once every write here has its answer, the issue, its links and Activity are read again quietly, an epic's issues and an idea's Delivered by with them. */
  async readAgain(): Promise<void> {
    const key = this.key();
    await this.store.drain();
    if (key !== this.key()) return;
    await this.store.load(key, true);
    this.store.readsAgain.update((reads) => reads + 1);
    if (this.isIdea()) void this.ideaPage.refresh(key);
  }

  constructor() {
    // prose.css starts with the page, before the issue arrives, so its description and comments are seldom held back for it.
    inject(PROSE_STYLES)();
    // A key that is not there for the person drops what a row said of it (`IssueHints`).
    effect(() => this.missing() && this.hints.forget(untracked(this.key)));
    // Another person's change to this issue shows as it happens (live updates design): a nudge naming its key reads it again; an epic hears its whole project, so its issues follow too. The stream's `ready` is the return-to-tab read.
    const live = inject(LiveUpdates);
    effect((cleanup) => {
      const key = this.key();
      const project = key.slice(0, key.lastIndexOf('-'));
      cleanup(
        live.watch(
          {
            project,
            keys: () => (this.store.issue()?.type.level === 'epic' ? null : [key]),
          },
          (read) => this.liveRead(read),
        ),
      );
    });
    this.store.onConfirmed = (issue) => {
      // The person's own save answers a mention that waits on them.
      this.store.answered();
      this.changed.emit(issue);
    };
    effect(() => {
      const key = this.key();
      untracked(() => {
        const seed = this.seed();
        this.seedNow.set(seed?.key === key ? seed : null);
        // Another issue: a Try again still on its way for the last one no longer holds the failed state up.
        this.retry.forget();
        this.conflict.set(null);
        this.fieldErrors.set({});
        this.waited.set(false);
        this.composerStatus.set(null);
        this.composerStop.set(null);
        this.editStatus.set(null);
        this.editStop.set(false);
        this.deleting.set(null);
        this.resetLinking();
        void this.open(key);
      });
    });
    // The issue's code, its project's code settings once per project, and where its code has landed and which release holds it (code-and-releases design, "The issue page", "Details, the Environment row", "The issue's release without environments"), the last two read each time the page opens.
    // Read again when the issue's level changes: an epic's code carries its Code card's row (epic branch design), so a type change that makes it an epic shows the row.
    const codeRead = computed(
      () => {
        const key = this.codeKey();
        return key ? { key, level: this.store.issue()?.type.level } : null;
      },
      { equal: (a, b) => a?.key === b?.key && a?.level === b?.level },
    );
    effect(() => {
      const key = codeRead()?.key;
      if (key)
        untracked(() => {
          void this.code.loadProject(projectOf(key));
          void this.code.loadIssue(key);
        });
    });
    // Where it is depends on whether it is Done too (the next release's fact set, release planning design): a move into or out of Done, here or arriving live, reads it again (flow fix review I1).
    const whereRead = computed(
      () => {
        const read = codeRead();
        return read ? { ...read, done: this.store.issue()?.resolvedAt != null } : null;
      },
      {
        equal: (a, b) => a?.key === b?.key && a?.level === b?.level && a?.done === b?.done,
      },
    );
    effect(() => {
      const key = whereRead()?.key;
      if (key) untracked(() => void this.code.loadEnvironments(key));
    });
    // The issue's files, once a live issue is ready (a deleted issue's answer 404 to everyone, so they are not asked for).
    const filesKey = computed(() =>
      this.store.state() === 'ready' && !this.held() ? (this.store.issue()?.key ?? null) : null,
    );
    effect(() => {
      const key = filesKey();
      if (key) untracked(() => void this.files.load(key));
    });
    // Presence (live updates design, "Presence"): the same live issue is said on the tab's stream while it shows here, a page or a pane alike.
    const presence = inject(Presence);
    effect((cleanup) => {
      const key = filesKey();
      if (!key) return;
      const shown = untracked(() => presence.show(key));
      this.lookersOf.set(shown.people);
      cleanup(() => {
        shown.stop();
        this.lookersOf.set(null);
      });
    });
    // " · in Tom R.'s comment": who wrote each comment, from the stream as read.
    effect(() => {
      const authors = new Map<string, string>();
      for (const entry of this.store.activity())
        if (entry.type === 'comment') authors.set(entry.id, entry.author.name);
      untracked(() => this.files.commenters.set(authors));
    });
    // The viewer is drawn from the first time a file is opened on.
    effect(() => {
      if (this.files.viewing()) untracked(() => this.viewerOn.set(true));
    });
    // `?file=<id>` opens the viewer on that file once the list holds it, once per address.
    let opened: string | null = null;
    effect(() => {
      const id = this.file();
      if (!id || id === opened || !this.files.walk().some((each) => each.id === id)) return;
      opened = id;
      untracked(() => this.files.viewing.set({ id, opener: null }));
    });
    // The issue shown, and again with what each change made of it (its title, its status): the page's Recent.
    effect(() => {
      const issue = this.store.issue();
      if (this.store.state() !== 'ready' || !issue) return;
      untracked(() => this.shown.emit(issue));
    });
    // A link to a comment lands once the issue is ready, and again on every later change of the comment it names; a reload of the stream does not land again.
    effect(() => {
      const id = this.land();
      if (this.store.state() !== 'ready' || !this.settled()) return;
      if (id) untracked(() => void this.landAt(id));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.landedTimer));
    // Shown while the refused draft is open (frame 20): saved or cancelled, it takes the banner with it. A comment's banner goes when its edit closes, whatever closed it; the page puts focus where it belongs then.
    effect(() => {
      const shown = this.conflict();
      if (shown?.owner.kind === 'comment') {
        if (this.editor.editing()?.id !== shown.owner.id) this.conflict.set(null);
      } else if (shown?.withDraft && !this.editor.draftOpen()) this.clearConflict();
    });
    // A reload of the stream found that the comment being edited is no longer there: its row stays, read-only, and this is said.
    let lost = 0;
    effect(() => {
      const now = this.store.lostHeld();
      if (now > lost) {
        lost = now;
        untracked(() => this.toasts.show(EDIT_GONE));
      }
    });
  }

  /** The move panel for `target`, its note's field focused (the panel takes focus as it opens); answers false, since nothing moved yet. */
  private openMove(target: Status): Promise<boolean> {
    this.editor.startMove(target);
    return Promise.resolve(false);
  }

  private async refocused(saving: Promise<boolean>): Promise<boolean> {
    const saved = await saving;
    if (saved) this.refocus();
    return saved;
  }

  /** The command menu's Copy the line: the board's toast when it was copied; when it was not, where to copy it from. */
  private copy(): void {
    const key = this.store.issue()?.key ?? this.key();
    if (this.clipboard.copy(copyLine(key)))
      this.toasts.show($localize`Line for ${key}:key: copied. Paste it to your assistant.`, 'done');
    else
      this.toasts.show($localize`The line could not be copied. Copy it from the issue's header.`);
  }

  /** Delete issue…, from "More for DSP-221" on the key line, or in a frame from the head's "More for the preview" (`menu`, with `more` the "⋯" that opened it) or the command menu's typed verb (`command`), asked in the app's confirm with Cancel focused, the delete running while the dialog waits (deleted issues design, "Delete on the issue page"). Deleted: `gone`, and the holder goes on (the page: out of Recent, the issue list, then the toast with Undo); the issue stays held meanwhile, so it never looks ready for a moment. Not deleted: the page stays, a refusal is said; focus goes back to the "⋯" when it opened the confirm and is still drawn (Cancel, Escape, a 404, a failure), else to the heading (the command menu, or a 403 or an archive that took the "⋯" away with the reread project). */
  async removeIssue(
    from: 'menu' | 'command',
    more: () => HTMLElement | undefined = () => this.header()?.moreElement(),
  ): Promise<void> {
    const issue = this.store.issue();
    const project = this.store.project();
    if (!issue || !project || this.store.state() !== 'ready') return;
    const key = issue.key;
    let outcome: CommentOutcome = { ok: false, reason: 'dropped' };
    const body = $localize`${key}:key: leaves the issue list, the backlog and the board for everyone. Its history is kept, and an Admin can restore it from Settings, Deleted issues.`;
    const done = await this.confirm.confirm({
      heading: $localize`Delete ${key}:key:?`,
      body:
        issue.type.level === 'epic'
          ? `${body} ${$localize`Its issues show no epic until it is restored.`}`
          : body,
      action: $localize`Delete issue`,
      tone: 'danger',
      busyLabel: $localize`Deleting the issue…`,
      // The menu's item that opened it is gone by then: the confirm hands focus straight back to the "⋯".
      returnTo: from === 'menu' ? more() : undefined,
      run: async () => {
        this.removing.set(true);
        outcome = await this.store.deleteIssue();
        // Deleted, it stays held until the page is left, so it never looks ready for a moment.
        if (!outcome.ok) this.removing.set(false);
      },
    });
    if (done && outcome.ok) {
      this.gone.emit(key);
      return;
    }
    if (done && outcome.ok === false) {
      // A 404 stays on the page with a toast, as a comment sent to an issue that is gone does (where a gone issue should lead is open).
      if (outcome.reason === 'gone') this.toasts.show($localize`${key}:key: is no longer there.`);
      else if (outcome.reason === 'forbidden' || outcome.reason === 'archived')
        this.toasts.show(SAVE_MESSAGES[outcome.reason]);
      else if (outcome.reason !== 'dropped')
        this.toasts.show($localize`${key}:key: was not deleted. Try again.`);
    }
    // Only when focus fell to the body (the "⋯" went with a 403 or an archive): after a Cancel it is on the "⋯" already, and a menu opened again since keeps its item.
    this.refocus(() => (from === 'menu' ? (more() ?? null) : null));
  }

  /** The deleted page's Restore (deleted issues design): the live page read in its place, focus on its h1, and the toast with Undo. Refused, the banner stays and the toast says why; focus goes to the h1 when Restore went with the reread project. */
  protected async restore(): Promise<void> {
    const key = this.store.issue()?.key;
    if (!key || this.restoring()) return;
    this.restoring.set(true);
    // On the h1 (the same one on the live page) before the live page's read takes the banner and its Restore away, so focus never falls to the body.
    const outcome = await this.store.restore(() => focusHeading(this.host, this.heading));
    this.restoring.set(false);
    if (outcome.ok) {
      this.toasts.show($localize`${key}:key: restored.`, 'done', undefined, {
        label: UNDO,
        run: () => void this.undoRestore(key),
      });
      return;
    }
    this.toasts.show(this.deletedIssues.refusalText(key, outcome.reason, 'restore'));
    this.refocus();
  }

  /** The Undo of the banner's restore: deleted again with no confirm, `deletedAgain` (the page takes it out of Recent, where the live page had put it back), and the deleted page again with "deleted." and no Undo. */
  private async undoRestore(key: string): Promise<void> {
    if (this.undoingRestore) return;
    this.undoingRestore = true;
    const outcome = await this.store.deleteAgain();
    this.undoingRestore = false;
    if (outcome.ok) {
      this.deletedAgain.emit(key);
      this.toasts.show($localize`${key}:key: deleted.`, 'done');
    } else this.toasts.show(this.deletedIssues.refusalText(key, outcome.reason, 'delete'));
    this.refocus();
  }

  /** Takes the banner away (Dismiss, the refused draft closed, a save that worked); when focus was on Dismiss and fell to the body with it, it goes to the heading. */
  protected clearConflict(): void {
    if (!this.conflict()) return;
    this.conflict.set(null);
    this.refocus();
  }

  /** Only the skeleton blocks' delayed fade says the wait lasted; their shimmer runs from the start. */
  protected sawSkeleton(event: AnimationEvent): void {
    if (waitSeen(event)) this.waited.set(true);
  }

  private async open(key: string): Promise<void> {
    this.settled.set(false);
    // A frame's walk waits for the saves on the issue it leaves (issue preview design, call 29); only when one is on its way, so a first open loads in the same task. The page moves on as it always has.
    if (this.holder() !== 'page' && (this.store.busy() || this.ideaPage.busy())) {
      await this.drain();
      if (key !== this.key()) return;
    }
    // Every issue opens on Everything, before the stream is read with the issue: a filter chosen on one issue is not carried to the next (the owner, 2026-12-04; comments design, "Open for the owner" 9). An idea's opens on its comments (ideas design, "Comments"), known by the board's key before the issue is read.
    const ideas = isIdeaKey(this.session, key);
    this.store.show.set(ideas ? 'comments' : 'everything');
    // The project's code settings are read beside the issue, not after it (code-and-releases design, "The issue page"): the Code section's room is known when the page draws, so Activity does not move when the section comes. The issue's own code waits for the issue (a deleted issue's is read by nobody).
    if (!ideas) void this.code.loadProject(projectOf(key));
    await this.editor.open(key, () => this.canUpdate());
    if (key !== this.key()) return;
    if (this.store.state() === 'ready') await this.reopenEdit();
    if (key === this.key()) this.settled.set(true);
  }

  /** An edit this person left open on this issue opens again (comments design "Editing in place"): in place when its comment is loaded, else after reading the stream through it; read-only with Close when the comment was deleted or the person may no longer work (plan decision 27); dropped, and said, when it is not there at all. */
  private async reopenEdit(): Promise<void> {
    // Ones Escape closed are kept apart and wait for their comment's Edit ("Draft kept").
    const kept = this.editor.keptEdit();
    if (!kept) return;
    if (!this.commentItem(kept.id)) {
      const outcome = await this.store.activityThrough(kept.id);
      if (outcome === 'missing') {
        this.editor.closeEdit();
        this.toasts.show(EDIT_GONE);
        return;
      }
      if (outcome === 'further') this.toasts.show(FURTHER);
      else if (outcome === 'failed') this.toasts.show(ACTIVITY_FAILED);
    }
    const item = this.commentItem(kept.id);
    if (!item) return;
    this.editor.openEdit(item, kept);
    if (item.deleted) this.toasts.show(EDIT_DELETED);
  }

  private commentItem(id: string): StreamComment | undefined {
    return this.store
      .activity()
      .find((each): each is StreamComment => each.type === 'comment' && each.id === id);
  }

  protected tryAgain(): void {
    const key = this.key();
    void this.retry.again(() => this.open(key));
  }

  protected editTitle(): void {
    this.editor.editTitle(this.store.issue()?.title ?? '');
    this.soon(() => this.header()?.focusTitleField());
  }

  /** Focus goes back to the title only after Enter (`back`), never after a blur. */
  protected async saveTitle({ typed, back }: { typed: string; back: boolean }): Promise<void> {
    const result = await this.editor.saveTitle(typed);
    if (result === null) return;
    if (result.ok && back) this.soon(() => this.header()?.focusTitle());
    this.settle(result);
  }

  protected closeTitle({ back }: { back: boolean }): void {
    this.editor.closeTitle();
    if (back) this.soon(() => this.header()?.focusTitle());
  }

  /** Answers whether the move was saved: a move to the same status already on its way (`null`) is not. */
  protected async move(
    target: Status,
    extra: { resolution?: string; note?: string },
  ): Promise<boolean> {
    const result = await this.editor.move(target, extra, this.idea()?.settle);
    if (result === null) return false;
    if (result.closed) this.soon(() => this.focusStatus());
    this.settle(result.outcome);
    return result.outcome.ok;
  }

  /** A send is on its way: the pill already shows its status and the button names the step after, so a second press is ignored until the answer. */
  private sending = false;

  /** "Send to": a status that asks for a resolution opens the move panel, as the pill's menu does; any other is moved to at once, and said. Presses while one is on its way are ignored. Focus stays on the button when it is still there (named by the next status), else goes to the status pill, else the heading. */
  protected async send(target: Status): Promise<void> {
    if (this.sending) return;
    if (target.resolutions.length > 0) {
      this.editor.startMove(target);
      return;
    }
    const key = this.store.issue()?.key ?? this.key();
    this.sending = true;
    let saved: boolean;
    try {
      saved = await this.move(target, {});
    } finally {
      this.sending = false;
    }
    if (!saved) return;
    this.refocus(() => this.host.querySelector<HTMLElement>(`#${this.ids()}status-button`));
    announcePolitely(this.injector, $localize`Moved ${key}:key: to ${target.name}:status:.`);
  }

  protected closeMove(): void {
    this.editor.closeMove();
    this.soon(() => this.focusStatus());
  }

  /** Answers whether the change was saved: the value the issue already has sends nothing and is not. */
  protected async pick(
    change: Omit<UpdateIssue, 'version'> & { version?: number },
  ): Promise<boolean> {
    if (change.customValues) {
      // A new value of a field takes its old sentence away; the names are kept for a field the answer may take away.
      const ids = Object.keys(change.customValues);
      this.fieldErrors.update((errors) =>
        Object.fromEntries(Object.entries(errors).filter(([id]) => !ids.includes(id))),
      );
      for (const field of this.store.project()?.fields ?? [])
        if (ids.includes(field.id)) this.goneNames.set(field.id, field.name);
    }
    return this.answer(await this.editor.pick(change));
  }

  /** The Sprint row's choice (plan decision 35): what a refusal says is the page's other saves' words. Answers whether it was saved: the sprint the issue is in sends nothing and is not. */
  /** The Release picker (release planning design, "The issue"): a toast with Undo (`ReleaseMoves`); the Details read comes back fresh. */
  protected setRelease(name: string | null, command = false): Promise<boolean> {
    const key = this.store.issue()?.key;
    if (!key) return Promise.resolve(false);
    return this.releaseMoves.set(projectOf(key), { release: name, keys: [key] }, (answer) =>
      !answer.moved.length
        ? null
        : name === null
          ? $localize`${key}:key: is in no release now. It stays out until someone plans it.`
          : command
            ? $localize`Added ${key}:key: to ${name}:release:.`
            : $localize`${key}:key: is in ${name}:release: now.`,
    );
  }

  protected async plan(sprint: number | null): Promise<boolean> {
    return this.answer(await this.editor.plan(sprint));
  }

  /** The Parent row's choice and the command menu's Parent… (epics design): shown at once with a toast whose Undo puts the epic back; a refusal says why in the Sprint row's words. A change that wrote nothing takes its Undo away. Answers whether it was saved. */
  protected async setParent(key: string | null): Promise<boolean> {
    const issue = this.store.issue();
    if (!issue || key === (issue.parent?.key ?? null)) return false;
    const back = issue.parent;
    const name =
      key === null
        ? null
        : (this.store.epicChoices.epics()?.find((epic) => epic.key === key)?.title ?? key);
    const written = this.store.setParent(key);
    const undo = { label: UNDO, run: () => void this.undoParent(issue.key, written, back) };
    this.toasts.show(parentSaid(issue.key, name), 'done', undefined, undo);
    const outcome = await written;
    if (!outcome.ok) {
      if ('epic' in outcome) this.toasts.show(epicGone(outcome.epic));
      else this.settle(outcome);
      return false;
    }
    if (outcome.move === undefined && this.toasts.current()?.action === undo)
      this.toasts.withdraw();
    return true;
  }

  /** Put back on a code rule's move: through the undo, then the issue read again. The toast says the same event will not move it again. */
  protected async putBack(move: string): Promise<void> {
    const issue = this.store.issue();
    const entry = this.store
      .activity()
      .find((item) => item.type === 'change' && item.requestId === move);
    if (!issue || entry?.type !== 'change' || !entry.rule) return;
    const key = issue.key;
    const from = entry.changes.find((change) => change.kind === 'transitioned')?.oldDisplay ?? '';
    const outcome = await this.code.undo(projectOf(key), key, move);
    if (outcome.ok) {
      const rule = entry.rule.name;
      const number = entry.cause?.number ?? null;
      this.toasts.show(
        number === null
          ? $localize`Moved ${key}:key: back to ${from}:status:. Rule ${rule}:rule: will not move it again for this code.`
          : $localize`Moved ${key}:key: back to ${from}:status:. Rule ${rule}:rule: will not move it again for #${number}:number:.`,
        'done',
      );
    } else {
      const reason =
        outcome.reason === 'refused'
          ? (PUT_BACK_REFUSALS[outcome.code] ?? null)
          : outcome.reason === 'forbidden' || outcome.reason === 'gone'
            ? outcome.reason
            : null;
      this.toasts.show(reason === null ? undoNotSaved(key) : undoMessage(reason, 'issue', key));
    }
    await this.readAgain();
  }

  /** Undo in a parent change's toast: the epic it had shows at once, the store sends the change's own move after it; said in a toast either way, focus on the Parent row (the button it had is gone). */
  private async undoParent(
    key: string,
    written: Promise<ParentOutcome>,
    back: EpicRef | null,
  ): Promise<void> {
    const outcome = await this.store.undoParent(written, back);
    if (outcome.ok) this.toasts.show(parentSaid(key, back?.title ?? null), 'done');
    else if (outcome.reason === 'not_saved') this.toasts.show(undoNotSaved(key));
    else if (outcome.reason !== 'dropped')
      this.toasts.show(undoMessage(outcome.reason, 'issue', key, { epic: outcome.epic ?? '' }));
    // Decided after the render: the toast's Undo still holds focus until its new message takes it away.
    this.soon(() => {
      const at = document.activeElement;
      if (!at || at === document.body || !at.isConnected) this.rail()?.focusParent();
    });
  }

  /** Settles a rail change and answers whether it saved; `closed` (nothing to save) is not a save. */
  private answer(result: EditResult): boolean {
    this.settle(result);
    return result.ok && !('closed' in result);
  }

  /** Edit labels opens the field with the labels as they are, focused (wave C decision 10). */
  protected editLabels(): void {
    this.editor.editLabels();
    this.soon(() => this.rail()?.focusLabels());
  }

  /** Focus goes back to Edit labels only after Enter (`back`), never after the field was left. */
  protected async saveLabels({ back }: { back: boolean }): Promise<void> {
    const result = await this.editor.saveLabels();
    if (result === 'invalid') this.rail()?.focusLabelsError();
    else if (result !== null) {
      if (result.ok && back) this.soon(() => this.rail()?.focusLabels());
      this.settle(result);
    }
  }

  protected cancelLabels(): void {
    this.editor.cancelLabels();
    this.soon(() => this.rail()?.focusLabels());
  }

  /** Edit, E and the command menu: the description's field is drawn and focused in the key's own task (as the composer is), so keys typed right after E land in it, not on the page. While the editor's chunk is on its way the plain text area takes them, and the editor carries them over when it takes its place. */
  protected editDescription(): void {
    this.editor.editDescription(this.store.issue()?.description ?? '');
    this.soon(() => this.card()?.focusField());
    this.app.tick();
  }

  protected async saveDescription(): Promise<void> {
    const result = await this.editor.saveDescription();
    if (result === null) return;
    if (result.ok) void this.files.load(this.key());
    // The save ends after Activity is read again: focus the person moved elsewhere meanwhile stays there.
    if (result.ok)
      this.soon(() => {
        const at = document.activeElement;
        if (!at || at === document.body || at.closest('app-description-card')) this.card()?.focus();
      });
    this.settle(result);
  }

  /** Without the right to save, closing keeps the draft for when the right comes back, and focus goes to the heading (there is no Edit). */
  protected closeDescription(): void {
    if (!this.canUpdate()) {
      this.editor.hideDescription();
      this.refocus();
      return;
    }
    this.editor.closeDescription();
    this.soon(() => this.card()?.focus());
  }

  /** Escape in the description editor: it closes keeping the draft, "Draft kept" beside Edit, said once; focus on Edit, or the heading when there is none. */
  protected keepDescription(): void {
    const kept = this.editor.keepDescription();
    if (!this.canUpdate()) {
      this.refocus();
      return;
    }
    if (kept) announcePolitely(this.injector, KEPT_EDIT, () => this.editor.descriptionKept());
    this.soon(() => this.card()?.focus());
  }

  /** A refused save of custom values (decisions 21, 22): each field's sentence under its row (what to do), focus on the first one's control; a field no longer set here (the project and the issue were read again) is said in the toast instead. */
  private refusedValues(fields: Readonly<Record<string, string>>): void {
    const known = this.store.project()?.fields ?? [];
    const errors: Record<string, string> = {};
    const gone: string[] = [];
    for (const [id, code] of Object.entries(fields)) {
      const field = known.find((each) => each.id === id);
      if (code === 'unknown' || !field) gone.push(id);
      else errors[id] = refusalWords(field, code);
    }
    this.fieldErrors.set(errors);
    const [first] = Object.keys(errors);
    if (first) this.soon(() => this.rail()?.focusFieldError(first));
    if (gone.length) {
      const name = this.goneNames.get(gone[0] ?? '') ?? $localize`A field`;
      this.toasts.show(
        $localize`${name}:field: is no longer set on this issue. The issue was read again.`,
      );
      this.refocus();
    }
  }

  /** Says why a save was refused (nothing for one that was dropped; a conflict in the banner, the rest in a toast); a save that worked takes a failed save's toast and the banner away, unless a refused draft is still open. A refusal for the role, or for an archived project, closes the editors whose controls are gone (the description stays, read-only), and puts focus on the heading when it was in one of them. */
  private settle(result: EditResult): void {
    if (!result.ok && result.reason === 'invalid') {
      this.refusedValues(result.fields);
      return;
    }
    if (!result.ok) {
      if (result.reason === 'forbidden' || result.reason === 'archived') {
        this.editor.stopEditing();
        this.conflict.set(null);
        this.refocus();
      }
      if (result.reason === 'conflict') {
        // Counted, so a second conflict renders the alert anew and it is said again.
        const count = (this.conflict()?.count ?? 0) + 1;
        this.conflict.set({
          withDraft: this.editor.draftOpen(),
          count,
          message: SAVE_MESSAGES.conflict,
          owner: { kind: 'description' },
        });
      } else if (result.reason !== 'dropped')
        this.toasts.show(result.said ?? SAVE_MESSAGES[result.reason]);
      // Sprints turned off meanwhile: the Sprint row and its button are gone, so focus goes to the heading.
      if (result.said) this.refocus();
    } else if (!('closed' in result) && !this.editor.draftOpen()) {
      this.fieldErrors.set({});
      // A comment's banner stays until its edit closes.
      if (this.conflict()?.owner.kind !== 'comment') this.clearConflict();
      if (isSaveMessage(this.toasts.message())) this.toasts.dismiss();
    }
  }

  /** The last page takes Show earlier away: focus then goes to the first entry that arrived, not to the body. A failure is said in the filter's words; a later page takes that toast away. */
  protected async more(): Promise<void> {
    const first = this.store.activity().length;
    const show = this.store.show();
    const loaded = await this.store.moreActivity();
    if (loaded === false) this.toasts.show(MORE_FAILED[show]);
    else if (loaded) {
      if (Object.values(MORE_FAILED).includes(this.toasts.message() ?? '')) this.toasts.dismiss();
      this.refocus(() => this.activity()?.row(first) ?? null);
    }
  }

  /** Another filter: its first page in place of the list, for this issue only; on failure the filter goes back and the toast says so. Focus stays on the pressed button. */
  protected async showChange(show: ActivityShow): Promise<void> {
    const turn = ++this.switches;
    this.switching.set(true);
    const shown = await this.store.showActivity(show);
    // A later filter change keeps the list busy until its own page; a link read through ends it.
    if (turn === this.switches) this.switching.set(false);
    if (shown === null) return;
    if (!shown) this.toasts.show(ACTIVITY_FAILED);
  }

  protected copied(ok: boolean): void {
    // A copy that worked is a confirmation (role status); one that did not, a failure.
    if (ok) this.toasts.show($localize`Link copied.`, 'done');
    else this.toasts.show($localize`The link could not be copied. The comment's time is the link.`);
  }

  /** A plain click on a comment's time (plan decision 25): the address names the comment (`commentLink`, the page writes it), and it lands on it, so a second click on the same link lands again. */
  protected follow(id: string): void {
    this.commentLink.emit(id);
    void this.landAt(id);
  }

  private commentPath(id: string): string {
    return `/issues/${encodeURIComponent(this.key())}#comment-${id}`;
  }

  /** Lands on a comment: on its row when the list shows it, else after reading the stream through it (Everything for this visit, decision 11). Says why when it lands nowhere. */
  private async landAt(id: string): Promise<void> {
    await this.rendered();
    // While a filter's first page is on its way the rows shown are about to go: the read through the comment takes its place.
    if (!this.switching() && this.ring(id)) return;
    this.reading.set(true);
    const outcome = await this.store.activityThrough(id);
    this.reading.set(false);
    if (outcome === 'loaded') {
      await this.rendered();
      this.ring(id);
    } else if (outcome === 'missing')
      this.toasts.show($localize`There is no such comment on this issue.`);
    else if (outcome === 'further') this.toasts.show(FURTHER);
    else if (outcome === 'failed') this.toasts.show(ACTIVITY_FAILED);
  }

  private rendered(): Promise<void> {
    return new Promise((done) => afterNextRender(() => done(), { injector: this.injector }));
  }

  /** The comment's row in the middle of the view (instant under reduced motion), focused without a second scroll, and the landed ring on it for `--dur-ring`; a landing while the ring is on starts it again on the next frame. False when the list does not show the row. */
  private ring(id: string): boolean {
    const row = this.host.querySelector<HTMLElement>(`ol.wl-entries > li[id="comment-${id}"]`);
    if (!row) return false;
    // A row already in sight is not scrolled; one out of sight glides there (jumps under reduced motion), and the ring waits until it has arrived, so it is seen.
    const box = row.getBoundingClientRect();
    const travels = (box.top < 0 || box.bottom > window.innerHeight) && !reducedMotion();
    row.scrollIntoView?.({ block: 'center', behavior: travels ? 'smooth' : 'instant' });
    row.focus({ preventScroll: true });
    clearTimeout(this.landedTimer);
    this.arrived?.();
    const again = row.classList.contains('wl-landed');
    this.landedRow?.classList.remove('wl-landed');
    this.landedRow = row;
    const ms = tokenMs('--dur-ring', RING_MS, row);
    const start = () => {
      row.classList.add('wl-landed');
      this.landedTimer = setTimeout(() => row.classList.remove('wl-landed'), ms);
    };
    if (travels) {
      const arrived = () => {
        this.arrived = null;
        clearTimeout(this.landedTimer);
        document.removeEventListener('scrollend', arrived, { capture: true });
        start();
      };
      this.arrived = () => {
        this.arrived = null;
        document.removeEventListener('scrollend', arrived, { capture: true });
      };
      // Captured on the document: the page may scroll inside the app's sheet, whose scrollend does not bubble.
      document.addEventListener('scrollend', arrived, { capture: true, once: true });
      // A browser without scrollend, or a scroll that ends nowhere, starts the ring after a second.
      this.landedTimer = setTimeout(arrived, SCROLL_WAIT_MS);
    }
    // The ring runs again only when the class comes back after a frame without it.
    else if (again) requestAnimationFrame(start);
    else start();
    return true;
  }

  /** Dismiss: a comment's banner gives focus back to that comment's editor; the issue's, as built. */
  protected dismissConflict(): void {
    const owner = this.conflict()?.owner;
    if (owner?.kind !== 'comment') {
      this.clearConflict();
      return;
    }
    this.conflict.set(null);
    this.soon(() => this.activity()?.entry(owner.id)?.focusForm());
  }

  /** "Write a comment": the composer opens with the caret in it, drawn and focused in the click's own task, so a key typed right after Enter lands in it, not on the page (where E would open the description). */
  protected openComposer(): void {
    this.composerStatus.set(null);
    this.composerStop.set(null);
    this.editor.openComposer();
    this.soon(() => this.activity()?.composerRow()?.focusForm());
    this.app.tick();
  }

  /** "Link a new issue" under a request's locked text (team review I5): New issue in this project, each issue it creates linked as blocking this request, so the team's own work is one click away. A link that fails is said; the issue stays created. */
  protected async newLinkedIssue(opener: HTMLElement): Promise<void> {
    const project = this.store.project();
    const request = this.store.issue()?.key;
    if (!project || !request || !this.canUpdate() || this.dialogs.openDialogs.length) return;
    let openNewIssue: (typeof import('./new-issue-dialog'))['openNewIssue'];
    try {
      ({ openNewIssue } = await import('./new-issue-dialog'));
    } catch {
      this.toasts.show(LOAD_FAILED);
      return;
    }
    openNewIssue(this.dialogs, opener, {
      project,
      sprint: null,
      preset: $localize`It will block ${request}:key:, the customer’s request.`,
      submit: (body) => this.store.createIssue(body),
      created: ({ key, notAdded }) =>
        void this.store
          .addLink('blocked_by', key)
          .then((linked) =>
            this.toasts.show(
              createdSaid(
                linked.ok
                  ? $localize`Created ${key}:key:, blocking this request.`
                  : $localize`Created ${key}:key:, but it could not be linked. Link it from Linked issues.`,
                notAdded,
              ),
            ),
          ),
      refused: (message) => this.toasts.show(message),
    });
  }

  /** Internal note or Reply to customer: each keeps its own draft. Chosen by the person (`write`), the mode's editor opens with the caret in it, so the next letters are typed there and never act as the page's shortcuts (team review I4); View as customer only puts the note back. */
  protected composeMode(mode: 'note' | 'reply', write = false): void {
    this.composerStatus.set(null);
    this.editor.setComposerMode(mode);
    if (write && !this.editor.composerOpen()) this.openComposer();
    else if (this.editor.composerOpen())
      this.soon(() => this.activity()?.composerRow()?.focusForm());
  }

  /** Sends the composer's text. Sent: the comment first in the list (under Changes, Everything is read first and remembered, plan decision 12), fading in, focus on "Write a comment", "Comment added." said. Refused: the text stays on screen and in its draft, and the refusal is said (plan Task 3.8's table); for the role or a gone issue the form turns read-only with Close only. */
  protected async sendComment(): Promise<void> {
    const key = this.key();
    const carried = this.files
      .composerIds()
      .filter((id) => !this.files.uploads().some((up) => up.id === id));
    const outcome = await this.editor.sendComment(carried);
    if (outcome.ok) {
      this.files.composerIds.set([]);
      void this.files.load(key);
      this.composerStatus.set(null);
      // A send that worked after one that failed takes that failure's toast away, as a save that worked does (`settle`).
      if (this.toasts.message() === NOT_SENT) this.toasts.dismiss();
      if (this.store.show() === 'changes') await this.showChange('everything');
      const id = outcome.comment?.id;
      this.soon(() => {
        if (id) this.fadeIn(id);
        this.activity()?.composerRow()?.focusButton();
      });
      announcePolitely(this.injector, ADDED);
      // A comment answers a mention that waits on the person.
      this.store.answered();
      // After the focus above was asked for, so a holder's view may put focus elsewhere after it.
      this.commented.emit(key);
      return;
    }
    switch (outcome.reason) {
      case 'too_large':
        this.composerStatus.set(TOO_LARGE);
        break;
      case 'not_a_request':
        this.composerStatus.set(NOT_A_REQUEST);
        announcePolitely(this.injector, NOT_A_REQUEST);
        break;
      case 'id_conflict':
        this.composerStatus.set(ID_CONFLICT);
        announcePolitely(this.injector, ID_CONFLICT);
        break;
      case 'not_saved':
        this.toasts.show(NOT_SENT);
        break;
      case 'forbidden':
      case 'archived':
        this.composerStop.set('role');
        this.toasts.show(SAVE_MESSAGES[outcome.reason]);
        break;
      case 'gone':
        this.composerStop.set('gone');
        this.toasts.show(ISSUE_GONE);
        break;
    }
    // Comment gave way to Close: focus goes there, not to the body.
    this.refocus(() => this.footButton('app-comment-composer'));
  }

  /** Cancel and Close: the text and its draft go, except after a lost role, when Close keeps the draft for when the right comes back. Focus goes to "Write a comment", or the heading when there is none. */
  protected closeComposer(): void {
    this.files.composerIds.set([]);
    this.editor.closeComposer(this.composerStop() === 'role' || !this.canUpdate());
    this.composerStatus.set(null);
    this.composerStop.set(null);
    this.refocus(() => this.host.querySelector<HTMLElement>('app-comment-composer button.write'));
  }

  /** Escape in the composer: it closes keeping the draft, "Draft kept" on "Write a comment", said once where the person may write; focus on "Write a comment", or the heading when there is none. */
  protected keepComposer(): void {
    const writes = this.composer()?.readOnly === false;
    const kept = this.editor.keepComposer();
    this.composerStatus.set(null);
    this.composerStop.set(null);
    if (kept && writes)
      announcePolitely(this.injector, KEPT_COMMENT, () => this.editor.composerKept());
    this.refocus(() => this.host.querySelector<HTMLElement>('app-comment-composer button.write'));
  }

  /** Edit: the comment's body gives way to its form (with the draft its Escape kept, said restored), the caret at the end of the text. */
  protected editComment(id: string): void {
    const item = this.commentItem(id);
    if (!item) return;
    this.editStatus.set(null);
    this.editStop.set(false);
    this.editor.openEdit(item);
    this.soon(() => this.activity()?.entry(id)?.focusForm());
  }

  /** Saves the open edit. Saved (or unchanged, said nothing): focus on the row's "⋯". Refused: the text stays, and the refusal is said; a conflict in the page's banner with the comment's sentence and in the edit's foot. */
  protected async saveComment(): Promise<void> {
    const id = this.editor.editing()?.id;
    if (id === undefined) return;
    const outcome = await this.editor.saveEdit();
    if (outcome.ok) {
      void this.files.load(this.key());
      // An edit of the person's comment is their act: it answers a mention that waits on them.
      this.store.answered();
      this.editStatus.set(null);
      if (isSaveMessage(this.toasts.message())) this.toasts.dismiss();
      this.soon(() => this.activity()?.entry(id)?.focusMore());
      if (outcome.comment) announcePolitely(this.injector, SAVED);
      return;
    }
    switch (outcome.reason) {
      case 'conflict': {
        this.editStatus.set(CONFLICT_LINE);
        const count = (this.conflict()?.count ?? 0) + 1;
        this.conflict.set({
          withDraft: true,
          count,
          message: COMMENT_CONFLICT,
          owner: { kind: 'comment', id },
        });
        break;
      }
      case 'too_large':
        this.editStatus.set(TOO_LARGE);
        break;
      case 'reply_mentions':
        this.editStatus.set(REPLY_MENTIONS);
        break;
      case 'not_saved':
        this.toasts.show(SAVE_MESSAGES.not_saved);
        break;
      case 'forbidden':
      case 'archived':
        this.editStop.set(true);
        this.toasts.show(SAVE_MESSAGES[outcome.reason]);
        break;
      case 'gone':
        this.toasts.show(EDIT_GONE);
        break;
      case 'deleted':
        this.toasts.show(EDIT_DELETED);
        break;
    }
    this.refocus(() => this.footButton(`ol.wl-entries > li[id="comment-${id}"]`));
  }

  /** Cancel and Close on the open edit: its draft goes, except after a lost role. Focus goes to the row's "⋯", or the row when it is a deleted line now, or the heading when the row left. */
  protected closeEdit(): void {
    const id = this.editor.editing()?.id;
    if (id === undefined) return;
    this.editor.closeEdit(this.editStop() || !this.canUpdate());
    this.editStatus.set(null);
    this.editStop.set(false);
    this.refocus(() => {
      const row = this.row(id);
      return row?.querySelector<HTMLElement>('button.more') ?? row;
    });
  }

  /** Escape in the open edit: it closes keeping the draft, "Draft kept" beside the comment's "⋯", said once where the person may edit it; focus as after Cancel. */
  protected keepEdit(): void {
    const id = this.editor.editing()?.id;
    if (id === undefined) return;
    const writes = !this.writing().editReadOnly;
    const kept = this.editor.keepEdit();
    this.editStatus.set(null);
    this.editStop.set(false);
    if (kept && writes)
      announcePolitely(this.injector, KEPT_EDIT, () => this.editor.editKept().includes(id));
    this.refocus(() => {
      const row = this.row(id);
      return row?.querySelector<HTMLElement>('button.more') ?? row;
    });
  }

  /** Delete…: asked in the app's confirm, the delete runs while the dialog waits. Deleted: the deleted line takes focus (under Comments the row leaves and focus goes to the next row, else the previous one, else "Write a comment", plan decision 13), and "Comment deleted." is said. Refused: the comment stays, the toast says why, focus on its "⋯". */
  protected async removeComment(id: string): Promise<void> {
    const item = this.commentItem(id);
    if (!item || this.deleting() !== null) return;
    const rows = [...this.host.querySelectorAll<HTMLElement>('ol.wl-entries > li')];
    const at = rows.findIndex((row) => row.id === `comment-${id}`);
    const around = [rows[at + 1], rows[at - 1]];
    const name = item.author.name;
    let outcome: CommentOutcome = { ok: false, reason: 'dropped' };
    const done = await this.confirm.confirm({
      heading: DELETE_HEADING,
      body:
        item.author.id === this.session.person()?.id
          ? DELETE_OWN
          : $localize`${name}:name:'s comment is removed for everyone and cannot be brought back. The activity keeps a line that you deleted it.`,
      action: DELETE_ACTION,
      tone: 'danger',
      busyLabel: DELETING,
      run: async () => {
        this.deleting.set(id);
        try {
          outcome = await this.store.deleteComment(id);
        } finally {
          this.deleting.set(null);
        }
      },
    });
    if (!done) {
      // The menu item that opened the question is gone: focus goes back to its "⋯".
      this.refocus(() => this.row(id)?.querySelector<HTMLElement>('button.more') ?? null);
      return;
    }
    if (outcome.ok) {
      // A deleted comment takes its files with it (owner's choice 8).
      void this.files.load(this.key());
      this.store.answered();
      if (this.toasts.message() === NOT_DELETED) this.toasts.dismiss();
      announcePolitely(this.injector, DELETED);
    } else if (outcome.reason === 'gone') this.toasts.show(DELETE_GONE);
    else if (outcome.reason === 'forbidden' || outcome.reason === 'archived')
      this.toasts.show(SAVE_MESSAGES[outcome.reason]);
    else if (outcome.reason !== 'dropped') this.toasts.show(NOT_DELETED);
    this.soon(() => {
      const row = this.row(id);
      if (row && outcome.ok) row.focus();
      else if (row) row.querySelector<HTMLElement>('button.more')?.focus();
      else {
        const next =
          around.find((each) => each?.isConnected) ??
          this.host.querySelector<HTMLElement>('app-comment-composer button.write');
        if (next) next.focus();
        else focusHeading(this.host, this.heading);
      }
    });
  }

  private row(id: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`ol.wl-entries > li[id="comment-${id}"]`);
  }

  /** The first button of a form's foot (Close, once it is read-only). */
  private footButton(within: string): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`${within} app-editor-foot button`);
  }

  /** A comment just sent fades in where it stands (none under reduced motion, entries.css). */
  private fadeIn(id: string): void {
    const row = this.row(id);
    if (!row) return;
    row.classList.add('wl-new');
    row.addEventListener('animationend', () => row.classList.remove('wl-new'), { once: true });
  }

  /** F (For you design, "Keyboard"): Follow or Stop following, in this holder, outside every field, menu and dialog; only once the follow line is drawn. */
  protected followKey(event: KeyboardEvent): void {
    if (
      this.store.state() !== 'ready' ||
      this.store.follow() === null ||
      !opensOnKey(event, this.dialogs.openDialogs.length, 'f', this.host)
    )
      return;
    event.preventDefault();
    void this.toggleFollow();
  }

  /** The follow line's toggle, F and the command menu's verb: the toast says the new state with Undo; a failure says the page's own words. Focus stays where it was (the toggle is one button). */
  protected async toggleFollow(): Promise<void> {
    if (this.followBusy()) return;
    this.followBusy.set(true);
    const done = await this.store.toggleFollow().finally(() => this.followBusy.set(false));
    if (done === 'dropped') return;
    if (done === 'failed') {
      this.toasts.show(SAVE_MESSAGES.not_saved);
      return;
    }
    this.followed.emit({ key: done.key, following: done.after.following });
    this.toasts.show(followSaid(done.key, done.after.following), 'done', undefined, {
      label: UNDO,
      run: () => void this.followBack(done.key, done.undo),
    });
  }

  /** The toast's Undo: the old choice put back, said without an Undo; focus on the toggle, never the body. */
  private async followBack(key: string, state: 'follow' | 'stop' | 'default'): Promise<void> {
    this.followBusy.set(true);
    const done = await this.store.putFollowBack(state).finally(() => this.followBusy.set(false));
    if (done === 'dropped') return;
    const now = this.store.follow();
    if (done === 'ok' && now) {
      this.followed.emit({ key, following: now.following });
      this.toasts.show(followSaid(key, now.following), 'done');
    } else this.toasts.show(SAVE_MESSAGES.not_saved);
    this.soon(() => {
      const toggle = this.host.querySelector<HTMLElement>('app-follow-line button');
      if (toggle) toggle.focus();
      else focusHeading(this.host, this.heading);
    });
  }

  /** X (For you design, "Keyboard"): Nothing to answer, in this holder, outside every field, menu and dialog, only while a mention of the person waits here; otherwise the key does nothing. */
  protected releaseKey(event: KeyboardEvent): void {
    if (
      this.store.state() !== 'ready' ||
      !this.store.follow()?.waiting ||
      !opensOnKey(event, this.dialogs.openDialogs.length, 'x', this.host)
    )
      return;
    event.preventDefault();
    void this.release();
  }

  /** A request's Reopen, under its hear line: the status menu, open on the moves the workflow allows; focus on the heading when there is no pill. */
  protected reopen(): void {
    if (!this.header()?.openStatus()) focusHeading(this.host, this.heading);
  }

  /** A request's Nothing to answer, under its hear line (a week to answer): the wait ends with no mail, the issue is read again, the toast says so with Undo; the buttons leave with the wait, so focus goes to the status pill, else the heading. Refused (someone answered first), said, and read again. */
  protected async settleRequest(): Promise<void> {
    const key = this.key();
    const refused = await this.requests.settle(key);
    await this.readAgain();
    if (refused !== null) {
      this.toasts.show(refused.text, refused.tone);
      return;
    }
    this.soon(() => this.focusStatus());
    this.toasts.show($localize`Nothing to answer on ${key}:key:.`, 'done', undefined, {
      label: UNDO,
      run: () => void this.unsettleRequest(key),
    });
  }

  /** Its Undo: the wait back, the issue read again; a refusal said. */
  private async unsettleRequest(key: string): Promise<void> {
    const refused = await this.requests.unsettle(key);
    if (key === this.key()) await this.readAgain();
    if (refused !== null) this.toasts.show(refused.text, refused.tone);
    else this.soon(() => this.focusStatus());
  }

  /** Nothing to answer asked by the holder's view (For you's X on a row with this frame open): true when a mention waits here and the release started. */
  releaseHere(): boolean {
    if (this.store.state() !== 'ready' || !this.store.follow()?.waiting) return false;
    void this.release();
    return true;
  }

  /** Nothing to answer (X, the button beside the waiting comment, the command menu): the toast says so with Undo; the button leaves, so focus that was on it goes to the heading, never the body. */
  protected async release(): Promise<void> {
    if (this.releaseBusy) return;
    this.releaseBusy = true;
    const done = await this.store.release().finally(() => (this.releaseBusy = false));
    if (done === 'dropped') return;
    if (done === 'failed') {
      this.toasts.show(SAVE_MESSAGES.not_saved);
      return;
    }
    this.released.emit({ key: done.key, released: true });
    this.keepFocus();
    this.toasts.show(releaseWords.toast(done.key), 'done', undefined, {
      label: UNDO,
      run: () => void this.releaseBack(done.key, done.previous, done.waiting),
    });
  }

  /** The release's Undo: the comment waits again, its button back; focus on it, never the body. */
  private async releaseBack(
    key: string,
    previous: string | null,
    waiting: { commentId: string; since: string },
  ): Promise<void> {
    const done = await this.store.putReleaseBack(previous, waiting);
    if (done === 'dropped') return;
    if (done === 'ok') this.released.emit({ key, released: false });
    else this.toasts.show(SAVE_MESSAGES.not_saved);
    this.soon(() => {
      const button = this.host.querySelector<HTMLElement>('li[appCommentEntry] button.answer');
      if (button) button.focus();
      else this.keepFocus();
    });
  }

  /** After a control that had focus left: focus on the heading, never the body. */
  private keepFocus(): void {
    this.soon(() => {
      const at = document.activeElement;
      if (!at || at === document.body || !at.isConnected) focusHeading(this.host, this.heading);
    });
  }

  /** L (links design "L"): opens the picker from anywhere on the page, outside every field, editor, menu and dialog, or moves focus to its field when it is open. */
  protected linkKey(event: KeyboardEvent): void {
    if (
      this.store.state() !== 'ready' ||
      !this.canUpdate() ||
      !opensOnKey(event, this.dialogs.openDialogs.length, 'l', this.host)
    )
      return;
    event.preventDefault();
    this.openLinking();
  }

  /** "Link an issue" and "Done linking". */
  protected toggleLinking(): void {
    if (this.linking()) this.closeLinking();
    else this.openLinking();
  }

  /** Opens the picker (reading the project list the first time, plan decision 12) with the caret in its field, drawn and focused in this key's or click's own task, so a key typed next goes into it. From the command menu the section is brought into view. */
  private openLinking(scroll = false): void {
    if (!this.canUpdate()) return;
    if (!this.linking()) {
      this.linkNote.set(null);
      this.linking.set(true);
      if (this.store.projects() === null) void this.store.loadProjects();
    }
    this.soon(() => {
      if (scroll)
        this.host.querySelector('app-links-section')?.scrollIntoView?.({
          block: 'nearest',
          behavior: reducedMotion() ? 'instant' : 'smooth',
        });
      this.linksSection()?.focusField();
    });
    this.app.tick();
  }

  /** Escape on the empty field and "Done linking": focus back on "Link an issue". */
  protected closeLinking(): void {
    this.linking.set(false);
    this.linkNote.set(null);
    this.search.clear();
    this.soon(() => this.linksSection()?.focusButton());
  }

  protected queryLinks(text: string): void {
    this.linkNote.set(null);
    this.search.query(text);
  }

  /** Another issue: the picker closes and a standing Undo goes (it belonged to the issue before). */
  private resetLinking(): void {
    this.linking.set(false);
    this.linkNote.set(null);
    this.linkBusy.set(false);
    this.search.clear();
    this.unlinking.clear();
    this.withdrawUndo();
  }

  /** Links the picked issue (links design "Linking"). Linked: the row where the order puts it, the field empty with the caret still in it, the sentence said. Refused: the text stays and the note line says why; a failure is the toast's. A refusal that took this person's right away here leaves the section read-only, the toast saying why, focus on the heading. */
  protected async addLink({ as, key }: { as: LinkAs; key: string }): Promise<void> {
    if (this.linkBusy()) return;
    this.linkNote.set(null);
    this.withdrawUndo();
    this.linkBusy.set(true);
    const outcome = await this.store.addLink(as, key).finally(() => this.linkBusy.set(false));
    if (outcome.ok) {
      this.linkChanged();
      this.linksSection()?.clearPicker();
      this.search.clear();
      // Focus stays in the field, for the next one.
      announcePolitely(this.injector, linked(as, outcome.link.issue.key));
      return;
    }
    if (outcome.reason === 'dropped') return;
    const words = linkRefused(key, outcome, this.store.archivedName(key));
    if (outcome.reason === 'failed') {
      if (words) this.toasts.show(words);
      return;
    }
    // The note line goes with the picker when the right is gone: the toast says it then, as the description's save does.
    if (this.canUpdate()) {
      this.linkNote.set(words);
    } else {
      if (words) this.toasts.show(words);
      this.linking.set(false);
      this.search.clear();
      this.refocus();
    }
  }

  /** Remove (links design "Removing"): the row fades out once the answer came (`wl-fade-out`), focus goes to the next row's Remove, else the one before, else "Link an issue", and the toast says so with Undo, taking back any earlier Undo. Refused: the row stays (or is put right) and the toast says why. */
  protected async removeLink(link: IssueLink): Promise<void> {
    const other = link.issue.id;
    if (this.unlinking.has(other) || this.store.pending().has(link.id)) return;
    this.unlinking.add(other);
    this.withdrawUndo();
    const buttons = [...this.host.querySelectorAll<HTMLElement>('app-links-section button.remove')];
    const at = buttons.findIndex(
      (button) => button.getAttribute('aria-label') === removeName(link.issue.key),
    );
    const around = [buttons[at + 1], buttons[at - 1]];
    const key = link.issue.key;
    this.linkFocus = () =>
      around.find((button) => button?.isConnected) ??
      this.host.querySelector<HTMLElement>('app-links-section .head button');
    const outcome = await this.store
      .removeLink(link, this.slideLinks)
      .finally(() => this.unlinking.delete(other));
    const moveOn = () =>
      this.soon(() => {
        const next = around.find(
          (button) => button?.isConnected && !button.closest('.wl-fade-out'),
        );
        if (next) next.focus();
        else this.focusLinkButton();
      });
    if (outcome.ok) {
      this.linkChanged();
      this.undoOffer = link;
      this.toasts.show(removed(key), 'done', undefined, {
        label: UNDO,
        run: () => void this.undoRemove(link),
      });
      moveOn();
      return;
    }
    if (outcome.reason === 'dropped') return;
    const words = unlinkRefused(key, outcome, this.store.archivedName(key));
    if (words) this.toasts.show(words);
    if (outcome.reason === 'link_not_found') moveOn();
    else {
      const id = outcome.reason === 'link_replaced' ? outcome.link.id : link.id;
      this.soon(() => {
        if (!this.linksSection()?.focusRemove(id)) this.focusLinkButton();
      });
    }
  }

  /** The toast's Undo (links design "Undo"): the row back at once, inert until the answer, focus on its Remove; put back, the toast says so; refused, the row goes again and the toast says why; not saved, the same Undo offered again. */
  private async undoRemove(link: IssueLink): Promise<void> {
    if (this.undoOffer !== link) return;
    this.undoOffer = null;
    const key = link.issue.key;
    this.linkFocus = () =>
      this.host.querySelector<HTMLElement>(
        `app-links-section button.remove[aria-label="${removeName(key)}"]`,
      );
    // Said as the row shows back, the board's Undo pattern ("Moved DSP-6 back to To do."): in the same change, so the toast's Undo (with focus on it) goes in the render that brings the row and its Remove, and focus never rests on the body. The toast's status region says it, and a refusal replaces it.
    let said = false;
    const undoing = this.store.undoRemove(link, (change) =>
      this.slideLinks(() => {
        if (!said) this.toasts.show(putBack(key), 'done');
        said = true;
        change();
      }),
    );
    this.soon(() => this.linksSection()?.focusRemove(link.id));
    const outcome = await undoing;
    if (outcome.ok) this.linkChanged();
    if (outcome.ok || outcome.reason === 'dropped') return;
    if (outcome.reason === 'failed') {
      this.undoOffer = link;
      this.toasts.show(undoRefused(key, outcome, null) ?? '', 'failure', undefined, {
        label: UNDO,
        run: () => void this.undoRemove(link),
      });
    } else {
      const words = undoRefused(key, outcome, this.store.archivedName(key));
      if (words) this.toasts.show(words);
    }
    this.soon(() => this.focusLinkButton());
  }

  /** A link written or removed: the holder hears it as a change (the issue as last confirmed), so a page under a pane reads its own links again (issue preview plan, call 13). */
  private linkChanged(): void {
    // A link is the person's act on the issue: it answers a mention that waits on them.
    this.store.answered();
    const issue = this.store.issue();
    if (issue) this.changed.emit(issue);
  }

  /** Takes a standing Undo back, as a later link or remove makes it untrue: the toast keeps its sentence, and focus on its Undo goes to "Link an issue". */
  private withdrawUndo(): void {
    if (!this.undoOffer) return;
    this.undoOffer = null;
    if (this.toasts.current()?.action?.label !== UNDO) return;
    const held = !!document.activeElement?.closest('app-toasts');
    this.toasts.withdraw();
    if (held) this.soon(() => this.focusLinkButton());
  }

  /** "Link an issue", else the heading (a person who may no longer link). */
  private focusLinkButton(): void {
    const button = this.host.querySelector<HTMLElement>('app-links-section .head button');
    if (button) button.focus();
    else focusHeading(this.host, this.heading);
  }

  /** The status pill after a move panel closed; the heading when the status is no longer a control (no move left from it). */
  private focusStatus(): void {
    if (!this.header()?.focusStatus()) focusHeading(this.host, this.heading);
  }

  private soon(focus: () => void): void {
    afterNextRender(focus, { injector: this.injector });
  }

  /** `refocusAfterRender`, with this container's own heading as the last resort (`HOLDER_HEADING`, provided above). */
  private refocus(target: () => HTMLElement | null = () => null): void {
    refocusAfterRender(this.injector, this.host, target);
  }
}
