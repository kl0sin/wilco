import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { mentionForm } from '@wilco/contracts';
import type {
  ActivityItem,
  ActivityShow,
  Comment,
  HistoryChange,
  IssueListItem,
  PersonRef,
  Status,
} from '@wilco/contracts';
import {
  ActivitySection,
  type CommentWriting,
  type ComposerState,
} from '../issues/activity-section';
import { answerLater } from './pretend-server';
import { ButtonDirective } from '../ui/atoms/button';
import { ConflictBanner } from '../issues/conflict-banner';
import { DescriptionField } from '../issues/description-field';
import { DescriptionCard } from '../issues/description-card';
import { IssueHeader } from '../issues/issue-header';
import { DetailsRail, narrowWindow } from '../issues/details-rail';
import { IssueList } from '../issues/issue-list';
import { MovePanel } from '../issues/move-panel';
import { MentionPicker, type MentionChoices } from '../issues/mention-picker';
import { StatusControl } from '../issues/status-control';
import { WhoTag } from '../ui/atoms/who-tag';
import { PresenceLine } from '../issues/presence-line';
import { FLEET, SPRINTS, fleetIssue, issuePeople, listItem, status, type } from '../issues/testing';

const person = (n: number, name: string): PersonRef => ({
  id: `019aa0c0-0000-7000-8000-00000000000${n}`,
  name,
  image: null,
});
const ANNA = person(1, 'Anna K.');
const PIOTR = person(2, 'Piotr');
const JAN = person(3, 'Jan S. – test account for the maintenance crew');
const TOM = person(4, 'Tom R.');
const LONG_TITLE =
  'Offline sync drops the last edit when the crew loses signal under the ferry deck and the queue replays out of order after reconnecting at the harbour gate tonight';
const item = (n: number, overrides: Partial<IssueListItem>): IssueListItem => ({
  ...listItem(
    fleetIssue({ id: `019aa0c0-0000-7000-8000-0000000007${String(n).padStart(2, '0')}` }),
  ),
  ...overrides,
});

/** Mentions in a description (For you design, "Reading"): two of the issue's people by their current names (Piotr's stored label is older), and a person who has left by the label stored with the mention, quiet. The issue's people come from a stand-in store, as the page's own would hold them. */
@Component({
  selector: 'app-mention-sample',
  imports: [DescriptionCard],
  providers: [issuePeople([ANNA, PIOTR])],
  template: `<app-description-card [description]="text" />`,
})
class MentionSample {
  protected readonly text = `Could ${mentionForm(ANNA.id, 'Anna K.')} read the route sheet before Friday? ${mentionForm(PIOTR.id, 'Piotr W.')} wrote the fix, and ${mentionForm('019aa0c0-0000-7000-8000-0000000000e5', 'Ewa N.')} set up the depot printer before she left.`;
}

/** The issue page's and the issue list's feature-local parts as they are (wave C, issue-c, issue-c-rail and issue-list-c mockups), in their states: the status control with its moves, read-only and with none left; the Details rail full, empty, read-only and with the labels field refused; the move panel with and without resolutions (shown on demand, since it takes focus when it opens); the conflict banner; the description editor in the issue page's look (a table, a task list and a kept HTML block) and read-only (the dialog's look, focus shown by the caret alone, is checked by the New issue flow); the issue rows with odd data, Show more, and the skeleton. Invented data only. */
@Component({
  selector: 'app-issue-parts',
  imports: [
    ButtonDirective,
    StatusControl,
    DetailsRail,
    MovePanel,
    ConflictBanner,
    DescriptionField,
    DescriptionCard,
    IssueHeader,
    IssueList,
    ActivitySection,
    MentionSample,
    MentionPicker,
    WhoTag,
    PresenceLine,
  ],
  template: `
    <h3 i18n>Status control: moves, read-only, no move left</h3>
    <ul class="row">
      <li>
        <app-status-control
          [status]="issue.status"
          [transitions]="issue.transitions"
          [statuses]="statuses"
          [canMove]="true"
        />
      </li>
      <li>
        <app-status-control
          [status]="issue.status"
          [transitions]="issue.transitions"
          [statuses]="statuses"
        />
      </li>
      <li>
        <app-status-control
          [status]="closed"
          [transitions]="[]"
          [statuses]="statuses"
          [canMove]="true"
        />
      </li>
    </ul>

    <h3 i18n>
      Details rail: every value with the Sprint row's choices, every value empty, read-only, the
      labels refused
    </h3>
    <div class="rails">
      <app-details-rail
        [narrow]="narrow()"
        [issue]="full"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [sprints]="sprints"
      />
      <app-details-rail
        [narrow]="narrow()"
        [issue]="empty"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
      />
      <app-details-rail [narrow]="narrow()" [issue]="full" [project]="project" [people]="people" />
      <app-details-rail
        [narrow]="narrow()"
        [issue]="full"
        [project]="project"
        [people]="people"
        [canUpdate]="true"
        [labelsEditing]="true"
        [labelsDraft]="typed"
        labelsError="Up to 20 labels, each at most 50 characters."
        i18n-labelsError
      />
    </div>

    <h3 i18n>
      Move panel, with resolutions and without, and to Done on a customer's request, saying who
      hears and when
    </h3>
    <ul class="row">
      @for (target of targets; track target.id) {
        <li>
          <button
            type="button"
            appButton
            size="md"
            [attr.aria-pressed]="moving()?.id === target.id"
            (click)="moving.set(moving()?.id === target.id ? null : target)"
            i18n
          >
            Move to {{ target.name }}
          </button>
        </li>
      }
    </ul>
    @if (moving(); as target) {
      <app-move-panel
        [status]="target"
        [hear]="target.resolutions.length === 0 && target.category === 'done' ? hear : null"
        (cancelled)="moving.set(null)"
        (confirmed)="moving.set(null)"
      />
    }

    <h3 i18n>Conflict banner, shown on demand (it is an alert)</h3>
    <button
      type="button"
      appButton
      size="md"
      [attr.aria-pressed]="conflicts() > 0"
      (click)="conflicts.set(conflicts() + 1)"
      i18n
    >
      Show a conflict
    </button>
    @if (conflicts() > 0) {
      <app-conflict-banner
        message="This issue changed while you were editing. Your change was not saved."
        i18n-message
        [count]="conflicts()"
        (dismissed)="conflicts.set(0)"
      />
    }

    <h3 i18n>Description editor: the issue page's, with a table, a task list and kept Markdown</h3>
    <app-description-field class="editor" [(value)]="description" />

    <h3 i18n>Description editor, read-only (a lost role): no toolbar, the text kept to copy</h3>
    <app-description-field class="editor" [value]="readOnlyText" [readOnly]="true" />

    <h3 i18n>
      Activity on DSP-14: comments and changes in one stream, newest first, with the filter (Show
      earlier takes a moment)
    </h3>
    <app-activity-section
      class="activity"
      [items]="shownStream()"
      [show]="show()"
      [statuses]="statuses"
      [hasMore]="moreStream()"
      [loading]="loadingStream()"
      (showChange)="show.set($event)"
      (more)="showEarlier()"
    />

    <h3 i18n>Activity under Comments, Show earlier busy</h3>
    <app-activity-section
      class="activity"
      [items]="commentsOnly"
      [show]="'comments'"
      [statuses]="statuses"
      [hasMore]="true"
      [loading]="true"
    />

    <h3 i18n>Activity under Changes: the order moves fold without the comment between them</h3>
    <app-activity-section
      class="activity"
      [items]="changesOnly"
      [show]="'changes'"
      [statuses]="statuses"
    />

    <h3 i18n>Activity under Comments on an issue without comments</h3>
    <app-activity-section class="activity" [items]="[]" [show]="'comments'" [statuses]="statuses" />

    <h3 i18n>
      Activity with a code rule’s move: wilco’s mark, the rule and its cause in the small print, and
      Put back while it is the newest status change
    </h3>
    <app-activity-section
      class="activity"
      [items]="ruleMoves"
      [show]="'changes'"
      [statuses]="statuses"
      [project]="'DSP'"
      [undoable]="ruleUndoable"
    />

    <h3 i18n>
      Writing in the Activity: Anna, a Member, writes (Comment takes a moment); Edit and Delete… on
      her own comments, Copy link on the others
    </h3>
    <app-activity-section
      class="activity writing"
      [items]="written()"
      [statuses]="statuses"
      [composer]="composing()"
      [writing]="editingState()"
      (compose)="composerOpen.set(true)"
      (composeTyped)="composerText.set($event)"
      (composeSend)="sendSample()"
      (composeCancel)="closeSample()"
      (composeEscape)="composerOpen.set(false)"
      (edit)="editing.set($event)"
      (editTyped)="editText.set($event)"
      (editSave)="editing.set(null)"
      (editCancel)="editing.set(null)"
      (editEscape)="editing.set(null)"
    />

    <h3 i18n>The composer opened with a restored draft</h3>
    <app-activity-section
      class="activity"
      [items]="streams.restored"
      [statuses]="statuses"
      [composer]="composer({ open: true, restored: true, draft: halfDraft })"
      [writing]="writer({})"
    />

    <h3 i18n>Description: draft kept</h3>
    <app-description-card
      class="activity kept-description"
      [description]="halfDraft"
      [canEdit]="true"
      [kept]="true"
    />

    <h3 i18n>An idea's "Why it matters, and for whom": draft kept</h3>
    <app-description-card
      class="activity kept-why"
      heading="Why it matters, and for whom"
      i18n-heading
      [description]="halfDraft"
      [canEdit]="true"
      [kept]="true"
    />

    <h3 i18n>Composer: draft kept, and an edit's draft kept beside its comment's ⋯</h3>
    <app-activity-section
      class="activity kept-drafts"
      [items]="streams.kept"
      [statuses]="statuses"
      [composer]="composer({ kept: true })"
      [writing]="writer({ kept: [keptId] })"
    />

    <h3 i18n>The composer sending</h3>
    <app-activity-section
      class="activity"
      [items]="streams.sending"
      [statuses]="statuses"
      [composer]="composer({ open: true, sending: true, draft: halfDraft })"
      [writing]="writer({})"
    />

    <h3 i18n>The composer after id_conflict: its line in the foot, the text kept</h3>
    <app-activity-section
      class="activity"
      [items]="streams.idConflict"
      [statuses]="statuses"
      [composer]="composer({ open: true, draft: halfDraft, status: idConflictLine })"
      [writing]="writer({})"
    />

    <h3 i18n>
      An in-place edit after a conflict: the page's banner above, the edit's line in its foot
    </h3>
    <button
      type="button"
      appButton
      size="md"
      [attr.aria-pressed]="commentConflicts() > 0"
      (click)="commentConflicts.set(commentConflicts() + 1)"
      i18n
    >
      Show the comment's conflict
    </button>
    @if (commentConflicts() > 0) {
      <app-conflict-banner
        class="comment-conflict"
        [message]="commentConflict"
        [count]="commentConflicts()"
        (dismissed)="commentConflicts.set(0)"
      />
    }
    <app-activity-section
      class="activity"
      [items]="streams.conflict"
      [statuses]="statuses"
      [composer]="composer({})"
      [writing]="writer({ editing: conflictId, editText: halfDraft, editStatus: conflictLine })"
    />

    <h3 i18n>The read-only line for a Viewer, and in an archived project</h3>
    <app-activity-section
      class="activity"
      [items]="streams.viewer"
      [statuses]="statuses"
      [composer]="composer({ may: 'viewer' })"
      [writing]="writer({ mayWork: false })"
    />
    <app-activity-section
      class="activity"
      [items]="streams.archived"
      [statuses]="statuses"
      [composer]="composer({ may: 'archived' })"
      [writing]="writer({ mayWork: false })"
    />

    <h3 i18n>An Admin's menu: Delete… on another's comment, never Edit</h3>
    <app-activity-section
      class="activity"
      [items]="streams.admin"
      [statuses]="statuses"
      [composer]="composer({})"
      [writing]="writer({ admin: true })"
    />

    <h3 i18n>Mentions: in the text, and a person who has left</h3>
    <app-mention-sample class="activity" />

    <h3 i18n>Mentions: the picker (readers offered, a person not offered, nobody, a long name)</h3>
    <ul class="row pickers">
      @for (state of pickers; track $index) {
        <li>
          <app-mention-picker
            [ids]="'wl-mention-sample-' + $index"
            [project]="'Dispatch'"
            [choices]="state"
            [chosen]="$index === 0 ? 1 : 0"
          />
        </li>
      }
    </ul>

    <h3 i18n>Issue rows: odd data, columns in line, Show more</h3>
    <app-issue-list [items]="items" [hasMore]="true" />

    <h3 i18n>Issue rows while loading</h3>
    <app-issue-list [items]="null" />

    <h3 i18n>
      Live updates: who changed a field just now (a person, an assistant, a short and a long name in
      a narrow row), standing here; on the page for 4 s
    </h3>
    <ul class="live-tags">
      <li><app-who-tag [person]="tagged.piotr" /></li>
      <li><app-who-tag [person]="tagged.jan" [client]="assistant" /></li>
      <li class="narrow-tag"><app-who-tag [person]="tagged.maja" [client]="assistant" /></li>
      <li class="narrow-tag"><app-who-tag [person]="tagged.long" [client]="assistant" /></li>
    </ul>

    <h3 i18n>Presence: who else is looking at the issue (one, two and four people)</h3>
    <div class="presence">
      @for (count of [1, 2, 4]; track count) {
        <app-presence-line [attr.data-people]="count" [people]="here.slice(0, count)" />
      }
    </div>

    <h3 i18n>Live updates: the note under a title and a description being written</h3>
    <div class="live-notes">
      <app-issue-header
        [issue]="full"
        [statuses]="project.statuses"
        [canUpdate]="true"
        [canMove]="true"
        [level]="2"
        [editingTitle]="true"
        [titleDraft]="'Show the arrival window in the driver app, per stop'"
        [titleNote]="titleNote"
      />
      <app-description-card
        [description]="halfDraft"
        [canEdit]="true"
        [editing]="true"
        [draft]="halfDraft"
        [note]="descriptionNote"
      />
    </div>

    <!-- The parts in a preview's frame: their narrow look by the frame's width, whatever the window (issue preview plan, task 1b.4). -->
    <h3 i18n>Issue parts in a container: 639 and 641 px wide</h3>
    @for (width of containers; track width) {
      <div class="container" [attr.data-container]="width">
        <app-issue-header
          [issue]="full"
          [statuses]="project.statuses"
          [canUpdate]="true"
          [canMove]="true"
          [level]="2"
          [follow]="following"
        />
        <app-details-rail
          [narrow]="narrow()"
          [issue]="full"
          [project]="project"
          [people]="people"
        />
        <app-description-card [description]="halfDraft" [canEdit]="true" />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .live-tags {
      --who-motion: none;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .live-tags > li {
      display: flex;
      min-inline-size: 0;
    }
    .narrow-tag {
      --narrow-row: 120px;
      inline-size: var(--narrow-row);
    }
    /* Each as it stands at a key line's end: its own size, and room for the 32 px box it centres on a 20 px line. */
    .presence {
      display: grid;
      justify-items: start;
      gap: var(--space-16);
    }
    .live-notes {
      display: grid;
      gap: var(--space-16);
    }
    /* A preview's frame declares both names: sheet for the page's grid, frame for the parts' narrow look. */
    .container {
      --container-narrow: 639px;
      --container-wide: 641px;
      container: sheet frame / inline-size;
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      inline-size: var(--container-wide);
      max-inline-size: 100%;
      margin-block-end: var(--space-24);
    }
    .container[data-container='narrow'] {
      inline-size: var(--container-narrow);
    }
    .activity,
    .comment-conflict {
      max-inline-size: var(--measure-prose);
    }
    .comment-conflict {
      margin-block-start: var(--space-12);
    }
    .editor {
      --sample-width: 760px; /* the New issue dialog's column */
      display: block;
      max-inline-size: var(--sample-width);
      margin-block-end: var(--space-12);
    }
    h3 {
      margin: var(--space-24) 0 var(--space-12);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    /* One rail under the other, so the keyboard walk goes down the page as the eye does. */
    .rails {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
    }
    .rails app-details-rail {
      inline-size: min(100%, var(--rail-width));
      max-inline-size: 100%;
    }
  `,
})
export class IssueParts {
  /** The rails close under 640 as the issue page's does. */
  protected readonly narrow = narrowWindow();
  /** The @ picker's states (For you design, "Mentions"): Dispatch's readers with the assignee first and a long name, the second one chosen; "@ol", which names Olek B. and offers nobody; a name nobody has; nine readers, of whom eight rows show. */
  protected readonly pickers: readonly MentionChoices[] = [
    { offered: [TOM, ANNA, JAN, PIOTR], named: [] },
    { offered: [], named: ['Olek B.'] },
    { offered: [], named: [] },
    // Nine readers: eight rows show and the list scrolls.
    {
      offered: [
        ANNA,
        person(5, 'Ewa N.'),
        person(6, 'Ewa N. – depot floor'),
        TOM,
        person(7, 'Maja W.'),
        person(8, 'Olek B.'),
        PIOTR,
        person(9, 'Piotr W.'),
        { ...JAN, name: 'Jan S.' },
      ],
      named: [],
    },
  ];
  protected readonly containers = ['narrow', 'wide'] as const;
  private readonly destroyRef = inject(DestroyRef);
  /** The first sample's stream: the filter chooses from it as the server would; Show earlier adds the older part. */
  private readonly stream = activityStream(1);
  private readonly olderStream = activityStream(2).slice(-3);
  protected readonly show = signal<ActivityShow>('everything');
  protected readonly loadingStream = signal(false);
  protected readonly moreStream = signal(true);
  private readonly loaded = signal<ActivityItem[]>(this.stream);
  protected readonly shownStream = computed(() => shownUnder(this.show(), this.loaded()));
  protected readonly commentsOnly = shownUnder('comments', activityStream(3));
  protected readonly changesOnly = shownUnder('changes', activityStream(4));
  /** A code rule's moves (code rules design, decision 6, the owner's option A): one by a pull request merged, one by a branch pushed. */
  protected readonly ruleUndoable = '019aa0c0-0000-7000-8000-000000000d01';
  protected readonly ruleMoves: ActivityItem[] = [
    ruleMove(
      '019aa0c0-0000-7000-8000-000000000d01',
      'Code review',
      'Ready for QA',
      'Merged into main',
      {
        number: 42,
        url: 'https://github.com/dispatch-team/dispatch-web/pull/42',
        login: 'maja-w',
      },
    ),
    ruleMove('019aa0c0-0000-7000-8000-000000000d02', 'To do', 'In progress', 'Branch', {
      branch: 'feature/dsp-14-pad-rotation',
      login: 'jan-s',
    }),
  ];

  /** Writing samples (comments plan Task 3.9): Anna, a Member of Dispatch. Each stream keeps its own comment ids. */
  protected readonly halfDraft = 'Checked the depot zone: **Europe/Warsaw**, not the browser’s.';
  /** Who the tags name: a person, a person's assistant, and a short and a long name with an assistant in a narrow row. */
  protected readonly tagged = {
    piotr: PIOTR,
    jan: { ...JAN, name: 'Jan S.' },
    maja: { id: '019aa0c0-0000-7000-8000-000000000078', name: 'Maja W.', image: null },
    long: {
      id: '019aa0c0-0000-7000-8000-000000000077',
      name: 'Magdalena Wiśniewska-Kowalczyk',
      image: null,
    },
  };
  /** Who else has the issue open, by first arrival (presence). */
  protected readonly here = [
    this.tagged.maja,
    this.tagged.piotr,
    this.tagged.jan,
    { id: '019aa0c0-0000-7000-8000-000000000079', name: 'Tom R.', image: null },
  ];
  /** An assistant's own name, as its client sends it: not words of wilco's. */
  protected readonly assistant = 'Claude Code';
  protected readonly titleNote = $localize`Piotr changed the title while you were writing. Enter puts yours in its place; Escape shows theirs.`;
  protected readonly descriptionNote = $localize`Maja W. changed the description over MCP · Claude Code while you were writing. Save puts yours in its place; Cancel shows theirs.`;
  protected readonly idConflictLine = $localize`A comment from this draft was already sent. Comment again to add this text as a new comment.`;
  protected readonly commentConflict = $localize`This comment changed while you were editing. Your change was not saved.`;
  protected readonly conflictLine = $localize`Not saved: this comment changed meanwhile.`;
  /** The banner is an alert: shown on demand, as the issue's. */
  protected readonly commentConflicts = signal(0);
  protected readonly streams = {
    restored: activityStream(5).slice(0, 2),
    sending: activityStream(6).slice(0, 2),
    idConflict: activityStream(7).slice(0, 2),
    conflict: activityStream(8).slice(0, 3),
    viewer: activityStream(9).slice(0, 2),
    archived: activityStream(9).slice(1, 2),
    admin: activityStream(4).slice(1, 3),
    kept: activityStream(0).slice(0, 3),
  };
  protected readonly keptId = commentId(this.streams.kept[0]);
  protected readonly conflictId = commentId(this.streams.conflict[0]);
  protected readonly composerOpen = signal(false);
  protected readonly composerText = signal('');
  protected readonly sending = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  private readonly sent = signal<ActivityItem[]>([]);
  protected readonly written = computed(() => [...this.sent(), ...activityStream(2).slice(0, 6)]);
  protected readonly composing = computed(() =>
    this.composer({
      open: this.composerOpen(),
      draft: this.composerText(),
      sending: this.sending(),
      // Escape closes it keeping the text, as on the page; Cancel clears it.
      kept: !this.composerOpen() && /\S/.test(this.composerText()),
    }),
  );
  protected readonly editingState = computed(() =>
    this.writer({ editing: this.editing(), editText: this.editText() }),
  );

  protected composer(state: Partial<ComposerState>): ComposerState {
    return {
      person: ANNA,
      may: 'write',
      projectName: 'Dispatch',
      open: false,
      draft: '',
      restored: false,
      sending: false,
      status: null,
      readOnly: false,
      ...state,
    };
  }

  protected writer(rules: Partial<CommentWriting>): CommentWriting {
    return {
      me: ANNA.id,
      mayWork: true,
      admin: false,
      editing: null,
      editText: '',
      editBusy: false,
      editStatus: null,
      editReadOnly: false,
      editRestored: false,
      deleting: null,
      ...rules,
    };
  }

  protected sendSample(): void {
    const body = this.composerText();
    answerLater(
      this.sending,
      () => {
        const [first] = activityStream(3);
        if (first?.type === 'comment')
          this.sent.update((items) => [
            {
              ...first,
              id: `019aa0c0-0000-7000-8000-0000000390${String(items.length).padStart(2, '0')}`,
              author: ANNA,
              via: 'web',
              clientName: null,
              body,
              occurredAt: new Date().toISOString(),
            },
            ...items,
          ]);
        this.closeSample();
      },
      this.destroyRef,
    );
  }

  protected closeSample(): void {
    this.composerOpen.set(false);
    this.composerText.set('');
  }

  protected showEarlier(): void {
    answerLater(
      this.loadingStream,
      () => {
        this.loaded.update((items) => [...items, ...this.olderStream]);
        this.moreStream.set(false);
      },
      this.destroyRef,
    );
  }

  /** Invented: what an assistant might have written on a Fleet issue. */
  protected readonly description = signal(
    '## Steps\n\n1. Start a route with two legs.\n2. Answer a call and hang up.\n\n| Device | Route kept |\n| --- | --- |\n| Tablet A | no |\n| Tablet B | yes |\n\n- [x] reproduce on the test tablet\n- [ ] write the fix\n\n<details>\n<summary>Log</summary>\n\nstate lost after resume\n\n</details>\n\nSee [the crash report](https://example.com/crash/18244).\n',
  );
  protected readonly readOnlyText = 'What was typed stays readable, and can be copied.';
  protected readonly project = FLEET;
  /** The first rail offers the Sprint row's choices (sprint frame 17). */
  protected readonly sprints = SPRINTS;
  protected readonly statuses = FLEET.statuses;
  protected readonly people = [ANNA, PIOTR, JAN, TOM];
  protected readonly issue = fleetIssue();
  protected readonly closed = status('Closed');
  /** The follow line under the status row (For you plan task 3.2). */
  protected readonly following = {
    following: true,
    why: 'reported' as const,
    hand: null,
    waiting: null,
  };
  protected readonly full = fleetIssue({
    assignee: PIOTR,
    priority: 'highest',
    size: 'L',
    labels: ['auth', 'Übergabeschein', 'tablet-sign-in-loop-after-the-session-token-expires'],
    sprint: { number: 15, name: 'Sprint 15' },
  });
  protected readonly empty = fleetIssue({ type: type('Task'), priority: 'lowest' });
  protected readonly targets: Status[] = [status('Closed'), status('In progress'), status('Done')];
  /** Request 14's move to Done while its fix, FLT-455, waits in 2.4 (solved-when-shipped design, support F8). */
  protected readonly hear = {
    text: 'Lena P. hears request 14 is solved when 2.4 ships, the release with its fix FLT-455 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”.',
    setting: { label: 'Fleet’s setting', link: ['/projects', 'FLT', 'settings', 'service'] },
  };
  protected readonly moving = signal<Status | null>(null);
  protected readonly conflicts = signal(0);
  /** What a person typed into the labels field: data, not a sentence to translate. */
  protected readonly typed = 'auth, tablet, sso';
  protected readonly items: IssueListItem[] = [
    item(1, {
      key: 'FLT-1',
      title: 'Sign-in loop with single sign-on on the depot tablets',
      priority: 'highest',
      size: 'L',
      assignee: PIOTR,
    }),
    item(2, {
      key: 'FLT-12',
      title: LONG_TITLE,
      priority: 'high',
      size: 'M',
      assignee: ANNA,
      type: type('Task'),
    }),
    item(3, {
      key: 'FLT-123',
      title: 'Lagerverwaltungssoftwareaktualisierungfürdaszentrallager',
      priority: 'medium',
      size: null,
      assignee: null,
    }),
    item(4, {
      key: 'LOGISTICS1-1234',
      title: 'Bulk order disappears after a warehouse change',
      priority: 'low',
      size: 'XL',
      assignee: JAN,
      type: type('Epic'),
    }),
    item(5, {
      key: 'FLT-5',
      title: 'Dark map style',
      priority: 'lowest',
      size: 'XS',
      assignee: TOM,
      status: status('Done'),
    }),
  ];
}

function commentId(item: ActivityItem | undefined): string {
  return item?.type === 'comment' ? item.id : '';
}

/** What the stream answers under a filter: deleted lines belong to Everything and Changes. */
function shownUnder(show: ActivityShow, items: readonly ActivityItem[]): ActivityItem[] {
  if (show === 'everything') return [...items];
  return items.filter((item) =>
    show === 'comments'
      ? item.type === 'comment' && !item.deleted
      : item.type === 'change' || !!item.deleted,
  );
}

/** An invented stream on Dispatch's DSP-14, newest first; `sample` keeps each sample's comment ids its own, since a row's id is `comment-<id>`. */
function activityStream(sample: number): ActivityItem[] {
  const id = (n: number) => `019aa0c0-0000-7000-8000-0000000${sample}${String(n).padStart(4, '0')}`;
  const at = (minutes: number) =>
    new Date(Date.UTC(2026, 10, 24, 10, 12) - minutes * 60_000).toISOString();
  const anna = { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null };
  const piotr = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
  const jan = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
  const comment = (
    n: number,
    minutes: number,
    author: PersonRef,
    body: string,
    extra: Partial<Comment> = {},
  ): ActivityItem => ({
    type: 'comment',
    id: id(n),
    issueKey: 'DSP-14',
    author,
    occurredAt: at(minutes),
    via: 'web',
    clientName: null,
    body,
    version: 1,
    editedAt: null,
    deleted: null,
    health: null,
    ...extra,
  });
  const change = (
    n: number,
    minutes: number,
    actor: PersonRef,
    changes: HistoryChange[],
  ): ActivityItem => ({
    type: 'change',
    requestId: id(500 + n),
    occurredAt: at(minutes),
    actor,
    via: 'web',
    clientName: null,
    changes,
  });
  const field = (
    name: string,
    oldDisplay: string | null,
    newDisplay: string | null,
  ): HistoryChange => ({
    kind: 'field_changed',
    field: name,
    oldId: null,
    newId: null,
    oldDisplay,
    newDisplay,
  });
  const deleted = (by: PersonRef, minutes: number) => ({
    at: at(minutes),
    by,
    via: 'web' as const,
    clientName: null,
  });
  return [
    comment(1, 0, anna, 'Checked on the **night shift**: the window is right after the fix.', {
      via: 'mcp',
      clientName: 'Shift helper',
    }),
    change(1, 5, piotr, [
      {
        kind: 'transitioned',
        field: 'status',
        oldId: null,
        newId: null,
        oldDisplay: 'To do',
        newDisplay: 'In progress',
      },
    ]),
    comment(2, 8, piotr, LONG_COMMENT, { version: 3, editedAt: at(2) }),
    comment(3, 20, jan, '', { deleted: deleted(jan, 15) }),
    change(2, 30, anna, [field('rank', null, 'after DSP-12')]),
    comment(4, 32, jan, 'Moved it up: it blocks the Depot floor rollout.'),
    change(3, 34, anna, [field('rank', null, 'after DSP-11')]),
    comment(5, 40, jan, '', { deleted: deleted(piotr, 25) }),
    change(4, 60, piotr, [field('priority', 'medium', 'high')]),
    change(5, 600 * sample, anna, [
      {
        kind: 'created',
        field: null,
        oldId: null,
        newId: null,
        oldDisplay: null,
        newDisplay: null,
      },
    ]),
  ];
}

/** Invented: a long comment with a list, code and a link. */
const LONG_COMMENT =
  "Found it. The export reads the depot's zone, the screen reads the browser's.\n\n1. Open DSP-14 on the night shift\n2. Compare with the export\n\n```ts\nconst window = formatInZone(arrival, depot.zone ?? 'UTC'); // the depot's zone, never the browser's\n```\n\nSee [the zone notes](https://example.com/zones).";

/** A code rule's move as history answers it: no person, through automation, the rule and its cause kept on the row. */
function ruleMove(
  requestId: string,
  from: string,
  to: string,
  rule: string,
  cause: { number?: number; url?: string; branch?: string; login: string },
): ActivityItem {
  const id = (name: string) => FLEET.statuses.find((status) => status.name === name)?.id ?? null;
  return {
    type: 'change',
    requestId,
    occurredAt: '2026-12-03T10:42:00.000Z',
    actor: null,
    via: 'automation',
    clientName: null,
    changes: [
      {
        kind: 'transitioned',
        field: 'status',
        oldId: id(from),
        newId: id(to),
        oldDisplay: from,
        newDisplay: to,
      },
    ],
    rule: { id: '019aa0c0-0000-7000-8000-000000000d10', name: rule },
    cause: {
      trigger: cause.number === undefined ? 'branch_pushed' : 'pr_merged',
      repository: 'dispatch-team/dispatch-web',
      number: cause.number ?? null,
      title: null,
      url: cause.url ?? null,
      login: cause.login,
      branch: cause.branch ?? null,
      environment: null,
      sha: null,
    },
  };
}
