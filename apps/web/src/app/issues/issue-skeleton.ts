import { Component, computed, input } from '@angular/core';
import { TEMPLATE_DETAILS, type IdeaShape } from './idea-skeleton-head';
import type { IssueHint } from '../commands/issue-hints';
import type { SkeletonCrumbs } from './issue-crumbs-skeleton';
import { IssueSkeletonHead } from './issue-skeleton-head';
import { SkeletonWords } from './skeleton-words';
import { PersonLabel } from '../ui/atoms/person-label';
import { PriorityLabel } from '../ui/atoms/priority-label';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusLabel } from '../ui/atoms/status-label';
import { TypeLabel } from '../ui/atoms/type-label';

interface SkeletonRow {
  w: string;
  group?: true;
  start?: true;
  hairline?: true;
  wrap?: true;
  /** A field's name, laid out unseen in the term's column: the row is as tall as its lines. */
  term?: string;
}

/** Each Details row's value bar, by the row it stands for. */
const WIDTHS = {
  status: '40%',
  assignee: '46%',
  reporter: '38%',
  type: '30%',
  priority: '38%',
  size: '17%',
  sprint: '50%',
  environment: '36%',
  release: '30%',
  parent: '34%',
  colour: '22%',
  labels: '28%',
  created: '42%',
} as const;
type RowName = keyof typeof WIDTHS;
/** A group's rows, its first behind the rail's gap (`group`) or opening the right column (`start`). */
const rowsOf = (names: readonly (RowName | false)[], mark: 'group' | 'start' | null) =>
  names
    .filter((name) => name !== false)
    .map((name, at): SkeletonRow => ({
      w: WIDTHS[name],
      ...(at === 0 && mark && { [mark]: true }),
    }));
/** The bars of the project's fields, in turn. */
const FIELD_WIDTHS = ['40%', '46%', '38%', '30%', '38%', '17%', '50%', '30%'];

/** What the page knows of the issue's project before the read (`IssueWork`): whether it plans in sprints (the person's project list) and whether it has environments (its code settings, once read this visit). */
export interface SkeletonProject {
  sprints?: boolean;
  environments?: boolean;
}

/** The issue page while it loads (issue-c-states frames 01 and 05): the header as tall as the drawn one (`app-issue-skeleton-head`), the Details rows, the description, Linked issues' heading and line, and two activity rows, as `.wl-skeleton` blocks that show only once the wait has lasted. Its parts take the page's grid areas (`head`, `rail`, `body`), so the page puts it inside its own layout and nothing jumps when the issue arrives. Under 640 it draws what the page shows there rather than frame 05's open rail: the closed Details with its summary's labels (frame 09, the owner's default; app-designed), and each entry's time under its sentence. Presentational; the page state around it hides it from screen readers and says "Loading the issue…". */
@Component({
  selector: 'app-issue-skeleton',
  imports: [
    IssueSkeletonHead,
    PersonLabel,
    PriorityLabel,
    SizeChip,
    SkeletonWords,
    StatusLabel,
    TypeLabel,
  ],
  host: {
    '[class.body-only]': "part() === 'body'",
    '[class.framed]': 'framed()',
    '[class.idea]': '!!idea()',
  },
  template: `
    @if (part() === 'all') {
      <app-issue-skeleton-head
        class="head"
        [framed]="framed()"
        [crumbs]="crumbs()"
        [idea]="idea()"
        [hint]="hint()"
      />
    }
    <div class="rail wl-card">
      <span class="wl-skeleton rail-heading"></span>
      <div class="summary">
        @let known = idea() ? null : hint();
        @if (known) {
          <!-- The labels the row said, as details-rail.html draws them, unseen under their bars; the assignee and the priority as wide as Anna K.'s and Medium where the row did not say them (For you). -->
          <app-skeleton-words class="said"
            ><app-status-label [status]="known.status"
          /></app-skeleton-words>
          @if (known.assignee !== undefined) {
            <app-skeleton-words class="said"
              ><app-person-label [person]="known.assignee" [size]="20"
            /></app-skeleton-words>
          } @else {
            <span class="wl-skeleton" [style.--w]="'74px'"></span>
          }
          <app-skeleton-words class="said"
            ><app-type-label [type]="known.type" [color]="known.epicColor"
          /></app-skeleton-words>
          @if (known.priority; as priority) {
            <app-skeleton-words class="said"
              ><app-priority-label [priority]="priority"
            /></app-skeleton-words>
          } @else {
            <span class="wl-skeleton" [style.--w]="'72px'"></span>
          }
          @if (known.size; as size) {
            <app-skeleton-words class="said"><app-size-chip [size]="size" /></app-skeleton-words>
          }
        } @else {
          @for (width of summary(); track $index) {
            <span class="wl-skeleton" [style.--w]="width"></span>
          }
        }
      </div>
      <div class="rows">
        @for (row of rows(); track $index) {
          <div
            class="row"
            [class.group]="row.group"
            [class.column-start]="row.start"
            [class.hairline]="row.hairline"
            [class.wrap]="row.wrap"
          >
            @if (row.term; as term) {
              <!-- The name in the rail's term column and type, unseen under the term's bar (review-phone fix round). -->
              <span class="term-box"
                ><span class="wl-skeleton term"></span
                ><span class="term-words">{{ term }}</span></span
              >
            } @else {
              <span class="wl-skeleton term"></span>
            }
            <span class="wl-skeleton value" [style.--w]="row.w"></span>
          </div>
        }
      </div>
    </div>
    <div class="body">
      <div class="wl-card description">
        <span class="wl-skeleton card-heading"></span>
        @for (width of lines; track $index) {
          <span class="wl-skeleton line" [style.--w]="width"></span>
        }
      </div>
      <!-- Linked issues with no links, for a person who may link (links-section.ts): its heading row and its line, 28 under the description. -->
      @if (hint()?.may !== false && !idea()) {
        <div class="links">
          <span class="wl-skeleton activity-heading"></span
          ><span class="wl-skeleton line" [style.--w]="'52%'"></span>
        </div>
      }
      <div class="activity">
        <span class="wl-skeleton activity-heading"></span>
        <span class="wl-skeleton lead"></span>
        <div class="wl-card entries">
          @for (width of entries; track $index) {
            <div class="entry">
              <span class="wl-skeleton face"></span>
              <span class="text"
                ><span class="wl-skeleton sentence" [style.--w]="width"></span
                ><span class="wl-skeleton time"></span
              ></span>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    /* The skeleton's parts sit on the page's grid; the sizes are frame 01's. */
    :host {
      display: contents;
      --issue-skeleton-term: 64px;
      --issue-skeleton-heading: 90px;
      --issue-skeleton-activity: 80px;
      --issue-skeleton-time: 90px;
      --issue-skeleton-group: 17px;
      --issue-skeleton-row: var(--control-sm);
      --issue-skeleton-term-words: calc(112px - var(--space-8));
    }
    .head {
      grid-area: head;
      min-inline-size: 0;
    }
    /* Under a header drawn from a seed (issue preview design, "States"): no page state fades this in, so its cards wait out the busy delay themselves and flash nothing on a quick answer. */
    :host(.body-only) :is(.rail, .body) {
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    .rail {
      grid-area: rail;
      min-inline-size: 0;
      padding: var(--space-16) var(--space-16) var(--space-14);
    }
    .body {
      grid-area: body;
      display: flex;
      flex-direction: column;
      gap: var(--space-36);
      min-inline-size: 0;
    }
    .wl-skeleton {
      display: block;
      block-size: var(--space-12);
    }
    .row,
    .entry,
    .text {
      display: flex;
      align-items: center;
    }
    /* The h2's 20 line, its bar centred on it, and the 8 to the rows (the rail's). */
    .rail-heading {
      inline-size: var(--issue-skeleton-term);
      block-size: var(--space-14);
      margin: calc((var(--lh-body) - var(--space-14)) / 2) var(--space-8)
        calc((var(--lh-body) - var(--space-14)) / 2 + var(--space-8));
    }
    /* The values start where the rail's own do: its 96 term column, 64 drawn and 32 to the value. */
    .row {
      gap: var(--space-32);
      min-block-size: var(--issue-skeleton-row);
      padding: 0 var(--space-8);
    }
    .row + .row {
      margin-block-start: var(--space-2);
    }
    /* An idea's groups keep the rail's 17 at every width, and a term on two lines makes its row a line taller. */
    .row + .row.hairline {
      margin-block-start: var(--issue-skeleton-group);
    }
    .wrap {
      min-block-size: calc(var(--issue-skeleton-row) + var(--lh-small));
    }
    /* A named term: its words in the rail's term column (its 112 less the 8 before the words) and type, padded as the rail pads an idea's term, under the bar; the row grows by their lines as the drawn one does. */
    .term-box {
      display: grid;
      align-items: center;
      inline-size: var(--issue-skeleton-term);
    }
    .term-box > * {
      grid-area: 1 / 1;
    }
    .term-words {
      visibility: hidden;
      inline-size: var(--issue-skeleton-term-words);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      padding-block: calc((var(--issue-skeleton-row) - var(--lh-small)) / 2);
    }
    .term {
      inline-size: var(--issue-skeleton-term);
      block-size: var(--space-10);
    }
    .value,
    .line,
    .sentence,
    .summary > * {
      inline-size: var(--w);
    }
    .description {
      display: flex;
      flex-direction: column;
      gap: var(--space-10);
      padding: var(--space-18) var(--space-24) var(--space-24);
    }
    .links {
      display: grid;
      grid-template-rows: var(--control-sm) var(--lh-small);
      gap: var(--space-8);
      align-items: center;
      margin-block-start: calc(-1 * var(--space-8));
    }
    .card-heading {
      inline-size: var(--issue-skeleton-heading);
      block-size: var(--space-14);
      margin-block: var(--space-6) var(--space-6);
    }
    .activity-heading {
      inline-size: var(--issue-skeleton-activity);
      block-size: var(--space-16);
    }
    .lead {
      inline-size: 46%;
      margin-block: var(--space-10) var(--space-16);
    }
    .entry {
      gap: var(--space-12);
      padding: var(--space-14) var(--space-20);
    }
    .entry + .entry {
      box-shadow: var(--divider);
    }
    .face {
      flex-shrink: 0;
      inline-size: var(--space-24);
      block-size: var(--space-24);
      border-radius: var(--radius-round);
    }
    .text {
      flex: 1;
      gap: var(--space-12);
      min-inline-size: 0;
    }
    .sentence {
      flex: 0 1 auto;
    }
    .time {
      flex-shrink: 0;
      inline-size: var(--issue-skeleton-time);
      block-size: var(--space-10);
      margin-inline-start: auto;
    }
    .summary {
      display: none;
    }
    /* The closed Details' labels under 640, wrapping as the rail's: each label's 18 line, the face's 20 (the second: the assignee, an idea's owner). */
    .summary {
      flex-flow: row wrap;
      align-items: flex-start;
      gap: var(--space-6) var(--space-14);
      padding: var(--space-4) 0 var(--space-4) var(--space-20);
    }
    .summary > span {
      margin-block: calc((var(--lh-small) - var(--space-12)) / 2);
    }
    .summary > span:nth-child(2) {
      margin-block: var(--space-4);
    }
    /* Details as a plain issue's, on the page and in a frame: all eleven rows (who, what, the plan, Created) and the rail's 17 above a group, so the card does not grow when the issue lands (review-skeletons minor 16). */
    .row + .row.group {
      margin-block-start: var(--issue-skeleton-group);
    }
    /* A sheet 640 to 960 wide, as the rail draws it there (\`details-rail.ts\`, option B): its rows in two columns from one top, who and what on the left (two groups of three), the plan and the date on the right from Sprint, so the card is as tall as the drawn one. Only a wide card: the rail's 480, less this card's own 16 a side (a container measures inside its padding). */
    .rail {
      container-type: inline-size;
    }
    @container sheet (640px <= width < 960px) {
      @container (width >= 448px) {
        .rows {
          columns: 2;
          gap: var(--space-2);
        }
        .row + .row.column-start {
          break-before: column;
          margin-block-start: 0;
        }
      }
    }
    /* Under 640, as the page: Details closed on the page (its 32 toggle and the summary's labels, padded 6 and 10) and open in a frame, the time under the sentence. */
    @media (width < 640px) {
      .text {
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-8);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
      :host(:not(.framed)) .rail-heading {
        margin-block: var(--space-10) var(--space-8);
        margin-inline: var(--space-6) 0;
      }
      :host(:not(.framed)) .rows {
        display: none;
      }
      /* A frame keeps Details open (issue-work's narrow is the page's only): its rows 36 high, for touch, as the rail's. */
      :host(.framed) {
        --issue-skeleton-row: var(--control-lg);
      }
      :host(:not(.framed)) .summary {
        display: flex;
      }
      .description {
        padding: var(--space-16);
      }
      .entry {
        padding-inline: var(--space-16);
      }
      .time {
        margin-inline-start: 0;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      .text {
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-8);
      }
      .rail {
        padding: var(--space-6) var(--space-16) var(--space-10);
      }
      :host(:not(.framed)) .rail-heading {
        margin-block: var(--space-10) var(--space-8);
        margin-inline: var(--space-6) 0;
      }
      :host(:not(.framed)) .rows {
        display: none;
      }
      /* A frame keeps Details open (issue-work's narrow is the page's only): its rows 36 high, for touch, as the rail's. */
      :host(.framed) {
        --issue-skeleton-row: var(--control-lg);
      }
      :host(:not(.framed)) .summary {
        display: flex;
      }
      .description {
        padding: var(--space-16);
      }
      .entry {
        padding-inline: var(--space-16);
      }
      .time {
        margin-inline-start: 0;
      }
    }
  `,
})
export class IssueSkeleton {
  /** The whole page, or only what stands under the header (`'body'`): Details, the description and Activity, under a header drawn from a seed (issue preview design, call 34). */
  readonly part = input<'all' | 'body'>('all');
  /** In a preview's frame: the header without the page's crumbs and help (`app-issue-skeleton-head`), and Details open with a plain issue's eleven rows at every width, as a frame draws it. */
  readonly framed = input(false);
  /** A key known to be an idea's before the read (`isIdeaKey`), with its shape as the Ideas list's row says it (`ideaShapeOf`): the header is an idea's (`app-idea-skeleton-head`), so what stands under it does not jump when the idea arrives. */
  readonly idea = input<IdeaShape | null>(null);
  /** What a row the person saw says of the issue (\`IssueHints\`): the header's title and status row, the closed Details' labels and Details' field rows, and whether Linked issues stands (a person who may not link sees none). */
  readonly hint = input<IssueHint | null>(null);
  /** What the page's crumbs will say, for the header's crumbs (`app-issue-skeleton-head`). */
  readonly crumbs = input<SkeletonCrumbs | null>(null);
  /** What the page knows of the project before the read: Details' Sprint and Environment rows. */
  readonly project = input<SkeletonProject | null>(null);
  /** The rail's rows, as `details-rail.html` draws them for what the row and the project say (review-phone minor 7), a plain issue's where they say nothing: who (Status, Assignee, Reporter), what (Type, Priority, and Size unless an epic has none), the plan (Sprint unless sprints are off, Environment when the project has environments, Release, Parent for a standard issue of a project with an epic type or an epic's Colour, Labels), the project's fields for its type as the hint counts them, and Created; a group's gap before what, the fields and Created (the rail's 17: two 6s, its 1 px rule and the grid's two 2s); on a sheet 640 to 960 wide in two columns, the second from the plan's first row (`start`). An idea's are its Details' (`IdeaShape.details`): its groups behind the rail's gap (`hairline`), at every width, the right column from the first group after who and what, a field's row as tall as its name's lines (`term`), a guessed two-line term's a line taller (`wrap`). */
  protected readonly rows = computed<readonly SkeletonRow[]>(() => {
    const idea = this.idea();
    if (!idea) {
      const hint = this.hint();
      const { sprints = true, environments = false } = this.project() ?? {};
      const epic = !!hint?.epicColor;
      return [
        ...rowsOf(['status', 'assignee', 'reporter'], null),
        ...rowsOf(['type', 'priority', (!epic || !!hint?.size) && 'size'], 'group'),
        ...rowsOf(
          [
            sprints && 'sprint',
            environments && 'environment',
            'release',
            epic ? 'colour' : hint?.epics !== false && 'parent',
            'labels',
          ],
          'start',
        ),
        ...Array.from({ length: hint?.fields ?? 0 }, (_, at) => ({
          w: FIELD_WIDTHS[at % 8]!,
          ...(at === 0 && { group: true as const }),
        })),
        ...rowsOf(['created'], 'group'),
      ];
    }
    const { groups, left } = idea.details ?? TEMPLATE_DETAILS;
    return groups
      .flatMap((group, g) =>
        group.map((term, n) => ({
          ...(n === 0 && g > 0 && { hairline: true as const }),
          ...(n === 0 && g === left && { start: true as const }),
          ...(term === true && { wrap: true as const }),
          ...(typeof term === 'string' && { term }),
        })),
      )
      .map((row, at) => ({ w: FIELD_WIDTHS[at % 8]!, ...row }));
  });
  /** The closed Details' summary under 640, its labels side by side, wrapping as the rail's do: an issue's status, assignee, type and priority; an idea's stage and owner, each about as wide as its words, on one line unless the two do not fit beside each other (`IdeaShape.details`). */
  protected readonly summary = computed(() => {
    const idea = this.idea();
    // Status, assignee, type and priority as wide as a To do task's for Anna K. (55, 74, 49, 72 at 2026-12-22): one line at 600, two at 390, as the rail's.
    if (!idea) return ['55px', '74px', '49px', '72px'];
    // ponytail: about 6.5 px a character of the 13 px labels, with the glyph's 20 and the face's 26; measure the words if a label is ever cut short.
    const [stage, owner] = (idea.details ?? TEMPLATE_DETAILS).summary;
    return [`${20 + Math.round(stage * 6.5)}px`, `${26 + Math.round(owner * 6.5)}px`];
  });
  protected readonly lines = ['92%', '84%', '60%'];
  protected readonly entries = ['50%', '35%'];
}
