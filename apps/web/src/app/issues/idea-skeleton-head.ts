import { Component, input } from '@angular/core';
import type { IdeaRow, IdeasBoard } from '@wilco/contracts';
import { ROLE_GROUPS, ideaRail } from '../ideas/idea-rail';
import { updateWords } from '../ideas/idea-words';
import { SkeletonStage } from './skeleton-stage';
import { SkeletonWords } from './skeleton-words';

/** What the header of an idea will hold, as far as the Ideas list's row says it before the read: the share with its line (`line`), the share alone (`bar`), "Not in delivery yet" (`not-yet`) or neither (a done idea with nothing attached); and its last line signed with a sentence under it (`sentence`), or with a health-only update's short "Set to At risk", which never wraps (`set`), signed alone (`signed`), "No update yet" on one line (`alone`) or none (Not doing without its words). */
export interface IdeaShape {
  share: 'line' | 'bar' | 'not-yet' | null;
  last: 'sentence' | 'set' | 'signed' | 'alone' | null;
  /** Details, as the idea's part will count it (`ideaRail`): its groups, each row a field's term by its name (the skeleton lays it out as the rail does), or false for a term of one line the board's answer does not name; how many groups stand on the left on a sheet 640 to 960 wide; and the closed Details' summary under 640, the stage's and the owner's words, in characters. Left out, the template board's (`TEMPLATE_DETAILS`). */
  details?: IdeaDetailsShape;
  /** The person is not on a live board: the header ends in the reader's line ("You can read everything here; …"). */
  reader?: boolean;
  /** The last line ends in "Post an update" (a person on a live board, an open idea), as the drawn line does. Left out, it does. */
  post?: boolean;
  /** The stage, the title, the pitch and the last line's sentence as the Ideas list's row says them ('' for none): each takes its own lines. Left out, a short stage, a title of two lines, a pitch of two and a sentence of one (two under 640). */
  words?: { stage: string; title: string; pitch: string; say: string };
}

export interface IdeaDetailsShape {
  groups: readonly (readonly (string | false)[])[];
  left: number;
  summary: readonly [stage: number, owner: number];
}

/** The template board's Details for a person on it (16 rows in five groups, "Customer segments" laid out by its name: two lines), and a short stage and owner: what a pasted link's skeleton draws before any row is read. */
export const TEMPLATE_DETAILS: IdeaDetailsShape = {
  groups: [
    ...ROLE_GROUPS.map((group) => group.map((role) => role === 'segments' && 'Customer segments')),
    [false],
  ],
  left: 2,
  summary: [12, 6],
};

/** A reader's Details when no row says the idea's values: the fields an idea usually has (Horizon, Impact and Effort, the list's default columns, and Area, its kicker), each in its group, then Key, as the seeded ideas draw for a reader. */
export const READER_DETAILS: IdeaDetailsShape = {
  groups: [[false, false, false, false, false], [false, false], [false], [false]],
  left: 2,
  summary: [12, 6],
};

/** Whether the person is on an Ideas board and whether it is archived: the board's own answer once read, else the session's place for it (`Me.ideasBoards`). */
export interface IdeaPlace {
  onBoard: boolean;
  archived: boolean;
}

/** An idea's shape from its row on the Ideas list and its board, by the rules `app-idea-head` draws by: the share when work is attached, its line when some of it is moving, it grew in a week or a Target is set; "Not in delivery yet" only for an open idea. An open idea's last line is its latest update with the sentence under it, a health-only one's "Set to At risk" too, else "No update yet"; a done one's is its done words: Shipped (the board's first done stage) always signs a line, its note under it, Not doing only with its words. With no row (a pasted link, a reload, For you, an idea the list did not read), an idea not in delivery yet (13 of the 18 seeded open ones) with an update. Details are counted as the idea's part counts them (`ideaRail`), with the row's values, or with none when the board was read without the row for a person on it; with no board, the template's for a person on it and the usual reader's (`READER_DETAILS`) for one who may not change it, by the board's answer or the session's `place`. */
export function ideaShapeOf(
  row: IdeaRow | undefined,
  board: Pick<IdeasBoard, 'statuses' | 'fields' | 'view' | 'you' | 'project'> | null | undefined,
  place?: IdeaPlace | null,
): IdeaShape {
  const you = board ? { onBoard: board.you.onBoard, archived: board.project.archived } : place;
  // Unknown is on the board, as the page was drawn before the session said.
  const may = !you || (you.onBoard && !you.archived);
  const rail =
    board && (row || may)
      ? ideaRail(board, row?.customValues ?? {}, may, row?.status.category === 'done')
      : null;
  const template = may ? TEMPLATE_DETAILS : READER_DETAILS;
  const details: IdeaDetailsShape = {
    // A field's term by its name, laid out unseen as the rail lays it: a guess by its length missed names such as "Horizon (Ideas 7)" by a line (review-phone fix round).
    groups: rail
      ? rail.rail.map((group) =>
          group.map(
            (each) =>
              (typeof each === 'object' &&
                board?.fields.find((field) => field.id === each.field)?.name) ||
              false,
          ),
        )
      : template.groups,
    left: rail ? rail.railLeft : template.left,
    summary: row
      ? [row.status.name.length, row.owner?.name.length ?? 'Unassigned'.length]
      : template.summary,
  };
  const reader = !!you && !you.onBoard && !you.archived;
  if (!row) return { share: 'not-yet', last: 'sentence', details, reader, post: may };
  const done = row.status.category === 'done';
  const first = board?.statuses.find((status) => status.category === 'done');
  const shipped = done && (first ? first.id === row.status.id : true);
  const { attached, done: share, inProgress, doneWeekAgo } = row.delivery;
  const field = board?.fields.find((each) => each.role === 'target');
  const target = field ? row.customValues[field.id] : undefined;
  const line =
    (share < 100 && inProgress > 0) ||
    (doneWeekAgo > 0 && doneWeekAgo < share) ||
    (target !== undefined && target !== '' && !(Array.isArray(target) && !target.length));
  const words = row.doneWords;
  return {
    share: attached ? (line ? 'line' : 'bar') : done ? null : 'not-yet',
    last: !done
      ? row.latestUpdate
        ? row.latestUpdate.body
          ? 'sentence'
          : 'set'
        : 'alone'
      : shipped || words
        ? words?.note
          ? 'sentence'
          : 'signed'
        : null,
    details,
    reader,
    post: may && !done,
    words: {
      stage: row.status.name,
      title: row.title,
      pitch: row.pitch,
      say:
        (done ? words?.note : row.latestUpdate?.body && updateWords(row.latestUpdate.body)) || '',
    },
  };
}

/** The skeleton of an idea's header (ideas design, "The web: the idea's page"), drawn under the crumbs by `app-issue-skeleton-head` when the key is known to be an idea's: the key line with the stage, a display title of two lines, the follow line, the pitch of two lines, the Raised-by line, the share over its hairline with its line or "Not in delivery yet", and the last line (the latest update, or a done idea's words) with its sentence, then the reader's line for a person not on the board (`ideaShapeOf`; under 640 a line more for the title, the pitch and the reader's line, not in a frame, and two for the sentence, as a phone's column wraps them), each on the drawn part's own line, so nothing under it jumps when a typical idea arrives. When the Ideas list's row is known (`words`), the stage, the title, the pitch and the update's sentence take their own lines instead, in the drawn type (`app-skeleton-stage`, `app-skeleton-words`). Its own part only to keep each part's style under its budget. */
@Component({
  selector: 'app-idea-skeleton-head',
  imports: [SkeletonStage, SkeletonWords],
  template: `
    <div class="key">
      @if (words(); as known) {
        <app-skeleton-stage [name]="known.stage" />
      } @else {
        <span class="wl-skeleton stage"></span><span class="wl-skeleton kicker"></span>
      }
    </div>
    @if (words(); as known) {
      <app-skeleton-words class="idea-title" [text]="known.title" />
    } @else {
      <div class="title">
        <span class="wl-skeleton" [style.--w]="'78%'"></span
        ><span class="wl-skeleton" [style.--w]="'56%'"></span
        ><span class="wl-skeleton small" [style.--w]="'40%'"></span>
      </div>
    }
    <div class="line follow"><span class="wl-skeleton" [style.--w]="'200px'"></span></div>
    @if (!words()) {
      <div class="pitch">
        <span class="line"><span class="wl-skeleton" [style.--w]="'94%'"></span></span
        ><span class="line"><span class="wl-skeleton" [style.--w]="'30%'"></span></span
        ><span class="line small"><span class="wl-skeleton" [style.--w]="'24%'"></span></span>
      </div>
    } @else if (words()?.pitch; as pitch) {
      <app-skeleton-words class="idea-pitch" [text]="pitch" />
    }
    <div class="line raised"><span class="wl-skeleton" [style.--w]="'112px'"></span></div>
    @if (share() === 'not-yet') {
      <div class="not-yet">
        <span class="line"><span class="wl-skeleton" [style.--w]="'86%'"></span></span
        ><span class="line small"><span class="wl-skeleton" [style.--w]="'30%'"></span></span>
      </div>
    } @else if (share()) {
      <div class="share">
        <div class="line bar">
          <span class="wl-skeleton track"></span
          ><span class="wl-skeleton" [style.--w]="'64px'"></span>
        </div>
        @if (share() === 'line') {
          <div class="line share-line">
            <span class="wl-skeleton" [style.--w]="'120px'"></span>
          </div>
        }
      </div>
    }
    @if (last()) {
      <div class="line now" [class.alone]="last() === 'alone'">
        <span class="wl-skeleton health" [style.--w]="'77px'"></span
        ><span class="wl-skeleton face"></span
        ><span class="wl-skeleton signer" [style.--w]="'86px'"></span>
        @if (post()) {
          <span class="wl-skeleton post" [style.--w]="'99px'"></span>
        }
      </div>
    }
    @if (last() === 'sentence' && words()?.say) {
      <app-skeleton-words class="idea-say" [text]="words()!.say" />
    } @else if (last() === 'sentence' || last() === 'set') {
      <div class="say">
        <span class="line"><span class="wl-skeleton" [style.--w]="'64%'"></span></span>
        @if (last() === 'sentence') {
          <span class="line narrow"><span class="wl-skeleton" [style.--w]="'36%'"></span></span>
        }
      </div>
    }
    @if (reader()) {
      <div class="reader">
        <span class="line"><span class="wl-skeleton" [style.--w]="'72%'"></span></span
        ><span class="line small"><span class="wl-skeleton" [style.--w]="'40%'"></span></span>
      </div>
    }
  `,
  styles: `
    /* The drawn header's lines (issue-header.ts, idea-sections.ts, 2026-12-13): the key line's 20 with the stage's 32 inside it, the title 12 under it at 48 a line, the follow line's 28 12 under the title, the pitch 12 under it at 28 a line, Raised by 10 under it, the share 22 under that over its hairline (18 in, its row and its line 6 apart), the latest update 16 under the share, its sentence 6 under its signed line. */
    :host {
      display: block;
      --idea-skeleton-stage: 128px;
      --idea-skeleton-kicker: 64px;
      --idea-skeleton-title: var(--space-32);
      --idea-skeleton-title-line: calc(var(--lh-display-reading) + var(--space-2));
      --idea-skeleton-type: calc(var(--fs-display-reading) + var(--space-2));
      --idea-skeleton-lead: calc(var(--fs-lead) + var(--space-6) / 4);
      --idea-skeleton-pitch: calc(var(--lh-lead) + var(--space-4));
      --idea-skeleton-share-row: calc(var(--space-20) + var(--space-2));
      --idea-skeleton-share-line: calc(var(--lh-small) + 1px);
      --idea-skeleton-track: 220px;
      --idea-skeleton-say: calc(var(--lh-long) + 1px);
    }
    .wl-skeleton {
      display: block;
      block-size: var(--space-10);
    }
    .key,
    .line {
      display: flex;
      align-items: center;
      gap: var(--space-8);
    }
    .key {
      min-block-size: var(--space-20);
    }
    .stage {
      inline-size: var(--idea-skeleton-stage);
      block-size: var(--control-md);
      margin-block: calc(-1 * var(--space-6));
      border-radius: var(--radius-pill);
    }
    .kicker {
      inline-size: var(--idea-skeleton-kicker);
    }
    .title {
      display: flex;
      flex-direction: column;
      margin-block-start: var(--space-12);
    }
    /* Each bar centred on the title's line. */
    .title > *,
    .line > [style] {
      inline-size: var(--w);
    }
    .title > * {
      block-size: var(--idea-skeleton-title);
      margin-block: calc((var(--idea-skeleton-title-line) - var(--idea-skeleton-title)) / 2);
    }
    .follow {
      min-block-size: var(--control-sm);
      margin-block-start: var(--space-12);
    }
    .follow > *,
    .say .wl-skeleton {
      block-size: var(--space-12);
    }
    .pitch,
    .say {
      display: flex;
      flex-direction: column;
      max-inline-size: 62ch;
      margin-block-start: var(--space-12);
    }
    .pitch > .line {
      min-block-size: var(--idea-skeleton-pitch);
    }
    .pitch .wl-skeleton {
      block-size: var(--space-14);
    }
    .raised {
      min-block-size: var(--space-20);
      margin-block-start: var(--space-10);
    }
    .share {
      margin-block-start: calc(var(--space-20) + var(--space-2));
      padding-block-start: var(--space-18);
      box-shadow: var(--divider);
    }
    .bar {
      min-block-size: var(--idea-skeleton-share-row);
    }
    .track {
      inline-size: var(--idea-skeleton-track);
    }
    .share-line {
      min-block-size: var(--idea-skeleton-share-line);
      margin-block-start: var(--space-6);
    }
    .now {
      gap: var(--space-8);
      min-block-size: var(--space-20);
      margin-block-start: var(--space-16);
    }
    /* As wide as the drawn line's parts ("On track", Anna K.'s signature, "Post an update", 16 apart), each on the line's 20: on a phone the button wraps under the signature as the drawn one does. */
    .now:not(.alone) {
      flex-wrap: wrap;
      row-gap: var(--space-6);
    }
    .now > * {
      margin-block: calc(var(--space-10) / 2);
    }
    .health,
    .signer {
      margin-inline-end: var(--space-8);
    }
    .now > .face {
      inline-size: var(--space-16);
      block-size: var(--space-16);
      margin-block: var(--space-2);
      border-radius: var(--radius-round);
    }
    .post {
      margin-inline-start: auto;
    }
    .say {
      margin-block-start: var(--space-6);
    }
    /* "No update yet." on the sentence's line, with "Post the first update". */
    .now.alone {
      min-block-size: var(--idea-skeleton-say);
    }
    /* "Not in delivery yet", 14 under Raised by on the body's 20. */
    .not-yet {
      display: flex;
      flex-direction: column;
      margin-block-start: var(--space-14);
    }
    .not-yet > .line {
      min-block-size: var(--space-20);
    }
    .say > .line {
      min-block-size: var(--idea-skeleton-say);
    }
    /* The reader's line, 16 under the header's last line on the body's 20. */
    .reader {
      display: flex;
      flex-direction: column;
      margin-block-start: var(--space-16);
    }
    .reader > .line {
      min-block-size: var(--lh-body);
    }
    .small,
    .narrow {
      display: none;
    }
    /* Under 640, as the page: the title at 38 a line and the pitch at 25, each a line longer in a phone's column (not in a frame, whose column is wider: \`framed\`), the share's bar 140, the update's sentence on two lines. */
    @media (width < 640px) {
      :host {
        --idea-skeleton-title: var(--space-24);
        --idea-skeleton-title-line: calc(var(--lh-display-workspace) - var(--space-2));
        --idea-skeleton-type: calc(var(--fs-display-workspace) - var(--space-2));
        --idea-skeleton-pitch: calc(var(--lh-lead) + 1px);
        --idea-skeleton-lead: var(--fs-lead);
        --idea-skeleton-track: 140px;
      }
      :host(:not(.framed)) :is(.title > .small, .line.small),
      .line.narrow {
        display: flex;
      }
    }
    /* The same narrow look in a preview, by its frame's width. */
    @container frame (width < 640px) {
      :host {
        --idea-skeleton-title: var(--space-24);
        --idea-skeleton-title-line: calc(var(--lh-display-workspace) - var(--space-2));
        --idea-skeleton-type: calc(var(--fs-display-workspace) - var(--space-2));
        --idea-skeleton-pitch: calc(var(--lh-lead) + 1px);
        --idea-skeleton-lead: var(--fs-lead);
        --idea-skeleton-track: 140px;
      }
      :host(:not(.framed)) :is(.title > .small, .line.small),
      .line.narrow {
        display: flex;
      }
    }
  `,
})
export class IdeaSkeletonHead {
  readonly share = input<IdeaShape['share']>('line');
  readonly words = input<IdeaShape['words'] | null>(null);
  readonly last = input<IdeaShape['last']>('sentence');
  readonly reader = input(false);
  readonly post = input(true);
}
