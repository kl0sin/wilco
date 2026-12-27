import { Component, signal } from '@angular/core';
import type { Blocker, BoardCard, EpicRef } from '@wilco/contracts';
import { cardMoves, cardsIn, lanesOf, windowDays, type CardMove } from '../issues/board';
import { BoardCardView } from '../issues/board-card';
import { BoardColumn } from '../issues/board-column';
import { BoardDonePanel } from '../issues/board-done-panel';
import { BoardDoneRail } from '../issues/board-done-rail';
import { BoardLaneSwitch } from '../issues/board-lane-switch';
import { BoardSince } from '../issues/board-since';
import { LABEL_FILTER, type LabelFilter } from '../issues/label-chips';
import { EPIC_FILTER, type EpicFilter } from '../issues/epic-filter';
import { BOARD, FLEET, PEOPLE, boardCard, status } from '../issues/testing';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { LIVE_TAGS, type Who } from '../live/live-tags';
import { CodeBlock } from '../ui/atoms/code-block';
import { CopyButton } from '../ui/atoms/copy-button';
import { KeyCap } from '../ui/atoms/key-cap';
import { NOW } from '../ui/format/now';
import { FilterPill } from '../ui/molecules/filter-pill';

/** The board's clock: Monday 23 November 2026, 10:00 in the viewer's zone (the day `BOARD` is read). */
const BOARD_NOW = new Date(2026, 10, 23, 10, 0);
const LONG_TITLE =
  'Offline sync drops the last edit when the crew loses signal under the ferry deck and the queue replays out of order after reconnecting at the harbour gate tonight, twice';
const DSP_212: Blocker = {
  key: 'DSP-212',
  title: 'Keep the active route when the app goes to the background',
  status: status('In progress'),
  assignee: PEOPLE.anna,
};
const DPF_41: Blocker = {
  key: 'DPF-41',
  title: 'Update the depot tablets to the new OS build',
  status: status('To do'),
  assignee: null,
};
const LINE = 'Start FLT-501 in wilco: call start_issue with key FLT-501, then work from its brief.';
const [ONE, CHANGED, STUCK] = [
  BOARD.cards.find((card) => card.key === 'FLT-527')!,
  BOARD.cards.find((card) => card.key === 'FLT-508')!,
  BOARD.cards.find((card) => card.key === 'FLT-504')!,
];

/** The board's feature-local parts and the atoms it brought (plan P2B Tasks 11 to 16; board-c, board-c-states frame 16, board-c-moves), as they are, on Fleet's board of Monday 23 Nov 2026 (`BOARD`): the key cap, the changed mark as a decorative legend and in its quiet tone, the filter pill's toggle mode off and on, the since-line; the card in every state (idle, changed, stuck, the system's change, a 160-character title with a 10-character key and no assignee, every priority, usually under a day, read-only), a column, an empty column, a column refusing the dragged card on the refused surface, the Done column with its rows and their Move to, the folded Done column lit under a dragged card and refusing one; the quiet named copy button and the code block selected after a failed copy, as the issue page uses them. Moves change nothing here: the last pick is written under the parts. Invented data only. */
@Component({
  selector: 'app-board-parts',
  imports: [
    BoardCardView,
    BoardColumn,
    BoardDonePanel,
    BoardDoneRail,
    BoardLaneSwitch,
    BoardSince,
    ChangedMark,
    CodeBlock,
    CopyButton,
    FilterPill,
    KeyCap,
  ],
  providers: [
    { provide: NOW, useValue: () => BOARD_NOW },
    // Two cards someone else changed just now (live updates, option B): a person, and a person's assistant with a long name.
    {
      provide: LIVE_TAGS,
      useValue: signal<ReadonlyMap<string, Who>>(
        new Map([
          ['IDEA-16', { person: PEOPLE.piotr, client: null }],
          [
            'IDEA-31',
            {
              person: {
                id: '019aa0c0-0000-7000-8000-000000000077',
                name: 'Magdalena Wiśniewska-Kowalczyk',
                image: null,
              },
              client: 'Claude Code',
            },
          ],
        ]),
      ),
    },
    {
      provide: EPIC_FILTER,
      useFactory: (): EpicFilter => {
        const active = signal<readonly string[]>(['DPF-193']);
        // As the board does, without the address: the epic joins the filter or leaves it.
        return {
          active,
          pick: (epic) =>
            active.update((now) =>
              now.includes(epic) ? now.filter((each) => each !== epic) : [...now, epic],
            ),
        };
      },
    },
    {
      provide: LABEL_FILTER,
      useFactory: (): LabelFilter => {
        const active = signal<readonly string[]>(['customer reported']);
        const folded = (label: string) => label.toLowerCase();
        return {
          active,
          // As the board does, without the address: the label joins the filter or leaves it.
          pick: (label) =>
            active.update((now) =>
              now.some((each) => folded(each) === folded(label))
                ? now.filter((each) => folded(each) !== folded(label))
                : [...now, label],
            ),
        };
      },
    },
  ],
  template: `
    <h3 i18n>The Done column folded to a rail (design 2026-11-23)</h3>
    <app-board-done-rail [folded]="true" (fold)="doneRail.set($event)" />
    @if (doneRail()) {
      <p class="wl-quiet" i18n>Folded: its button opens it.</p>
    } @else {
      <p class="wl-quiet" i18n>Opened here: nothing changes in the styleguide.</p>
    }

    <h3 i18n>
      A card dragged over the folded Done column once the board stands at its end: lit as a lane is,
      in Done's colour, saying "Lands in Done" on its top edge, next to a lit column; and refusing
      the card, with the lanes' sentence beside it while the pointer is over it
    </h3>
    <div class="lanes">
      <app-board-column
        class="wl-lit"
        [status]="readyForQa"
        [cards]="[]"
        [days]="days"
        [today]="today"
      />
      <app-board-done-rail
        class="wl-lit"
        [folded]="true"
        [statuses]="lanes.done"
        [dragged]="dragged"
      />
      <app-board-column [status]="todo" [cards]="[]" [days]="days" [today]="today" />
      <!-- At the row's end, so the sentence it shows to its left has room at 390 px too. -->
      <div class="end">
        <app-board-done-rail
          class="wl-over"
          [folded]="true"
          [statuses]="lanes.done"
          [dragged]="dragged"
          [accepts]="refuse"
        />
      </div>
    </div>

    <h3 i18n>
      Key cap beside a control and bare inside one, the changed mark as a legend and in its quiet
      tone, the toggle pill
    </h3>
    <ul class="row">
      <li><app-key-cap [key]="'J'" /></li>
      <!-- The bare form in a button's look, not a button, so the sample takes no tab stop. -->
      <li>
        <span class="wl-btn wl-btn--line wl-btn--sm"
          ><ng-container i18n>Next changed</ng-container><app-key-cap bare [key]="'J'"
        /></span>
      </li>
      <li>
        <span class="wl-btn wl-btn--accent wl-btn--md"
          ><ng-container i18n>New issue</ng-container><app-key-cap bare [key]="'C'"
        /></span>
      </li>
      <li><app-changed-mark size="line" decorative /></li>
      <li><app-changed-mark size="line" decorative tone="quiet" /></li>
      <li>
        <app-filter-pill label="Changed since my last visit" i18n-label [pressed]="false"
          ><app-changed-mark pillGlyph size="line" decorative tone="quiet"
        /></app-filter-pill>
      </li>
      <li>
        <app-filter-pill
          label="Changed since my last visit"
          i18n-label
          [pressed]="pressed()"
          (pressedChange)="pressed.set($event)"
          ><app-changed-mark pillGlyph size="line" decorative tone="quiet"
        /></app-filter-pill>
      </li>
    </ul>

    <h3 i18n>
      The lane switcher, while the strip holds one lane: the open lanes by name, the one in view
      chosen, on a second line where they do not fit on one; a press chooses it here
    </h3>
    <app-board-lane-switch
      [lanes]="lanes.open"
      [current]="laneShown()"
      (picked)="laneShown.set($event)"
    />

    <h3 i18n>Since your last visit</h3>
    <app-board-since [since]="since" (next)="said.set('next changed')" />

    <h3 i18n>
      Cards: idle, changed, stuck, the system's change, a long title with a 10-character key and no
      assignee, usually under a day, read-only
    </h3>
    <ul class="cards">
      @for (card of cards; track card.key; let i = $index) {
        <li [attr.data-key]="card.key">
          <app-board-card
            [card]="card"
            [days]="days"
            [today]="today"
            [canMove]="i < cards.length - 1"
            [moves]="movesOf(card)"
            (picked)="pick(card, $event)"
          />
        </li>
      }
    </ul>

    <h3 i18n>
      Live updates (option B): a card someone else changed just now wears their face and name on its
      top edge, a person's or an assistant's, a long name cut to the card; it stands here, on the
      board for 4 s
    </h3>
    <ul class="cards live">
      @for (card of liveCards; track card.key) {
        <li [attr.data-key]="card.key">
          <app-board-card [card]="card" [days]="days" [today]="today" />
        </li>
      }
    </ul>

    <h3 i18n>
      Cards with labels (board-labels prototype, variant A): a few, "+N" (click it), the stuck chip
      first, 20 labels with a 47-character one, and the filtered label "customer reported" in the
      ink ring, in its place or taken from behind "+N" into the last visible place; a click on a
      label filters by it here too
    </h3>
    <ul class="cards">
      @for (card of labelled; track card.key) {
        <li [attr.data-key]="card.key">
          <app-board-card [card]="card" [days]="days" [today]="today" />
        </li>
      }
    </ul>

    <h3 i18n>
      Cards with an epic (epics, "Tag alone"): the worst card (the prototype's DSP-221: stuck,
      changed, three labels, its epic's name 49 characters) without and with its tag, as tall either
      way; with a tag and blockers (DPF-223, DPF-271) as tall as with a tag and labels (DPF-221,
      DPF-272); short epics whole, "Billing export" filtered (the ink ring); a click on a tag
      filters by it here too
    </h3>
    <ul class="cards epic-cards">
      @for (card of epicCards; track card.key) {
        <li [attr.data-key]="card.key">
          <app-board-card [card]="card" [days]="days" [today]="today" />
        </li>
      }
    </ul>

    <h3 i18n>
      Blocked cards (links prototype, the board's "one line"): blocked alone, blocked with labels
      behind "+N", blocked and stuck short, the worst card with no room for labels, a long key with
      "+9" where the stuck chip hides, and a stuck card with no blocker; click a blocked chip for
      its popover
    </h3>
    <ul class="blocked">
      @for (card of blocked; track card.key) {
        <li [attr.data-blocked]="card.key">
          <app-board-card [card]="card" [days]="days" [today]="today" />
        </li>
      }
    </ul>
    <h3 i18n>The same cards unblocked: no card is taller for being blocked</h3>
    <ul class="twins">
      @for (card of twins; track card.key) {
        <li [attr.data-twin]="card.key">
          <app-board-card [card]="card" [days]="days" [today]="today" />
        </li>
      }
    </ul>

    <h3 i18n>
      Columns: with cards, empty, and refusing the card being dragged (The workflow does not go here
      from Reopened.)
    </h3>
    <div class="lanes">
      <app-board-column
        [status]="todo"
        [cards]="todoCards"
        [days]="days"
        [today]="today"
        [canMove]="true"
        [movesOf]="movesOf"
        (picked)="pick($event.card, $event.move)"
      />
      <app-board-column [status]="readyForQa" [cards]="[]" [days]="days" [today]="today" />
      <app-board-column
        [status]="inQa"
        [cards]="[]"
        [days]="days"
        [today]="today"
        [dragged]="dragged"
        [accepts]="refuse"
      />
      <app-board-done-panel
        [statuses]="lanes.done"
        [cards]="done"
        [scope]="'open'"
        [projectKey]="'FLT'"
        [more]="true"
        [canMove]="true"
        [movesOf]="movesOf"
        (picked)="pick($event.card, $event.move)"
      />
    </div>

    <h3 i18n>Copy line for assistant on the issue page, and the line after a failed copy</h3>
    <ul class="row">
      <li>
        <app-copy-button
          kind="named"
          quiet
          size="md"
          [text]="line"
          label="Copy line for assistant"
          i18n-label
        />
      </li>
    </ul>
    <!-- Under the button, as the issue header puts it (board-c-moves frame 26). -->
    <div class="block">
      <app-code-block
        [code]="line"
        label="Line for assistant"
        i18n-label
        caption="Line for assistant"
        i18n-caption
        [captionIcon]="'copy'"
        [selected]="1"
        copyAs="Copy again"
        i18n-copyAs
      />
    </div>
    <p class="said" role="status" i18n>Last pick: {{ said() }}</p>
  `,
  styles: `
    :host {
      display: block;
    }
    h3 {
      margin: var(--space-24) 0 var(--space-12);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .row,
    .cards,
    .blocked,
    .twins {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-16);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .cards,
    .blocked,
    .twins {
      align-items: flex-start;
    }
    .cards > li {
      inline-size: var(--board-column);
      max-inline-size: 100%;
    }
    /* The tags stand while the styleguide is open, and the row leaves room for the edge they sit on. */
    .live {
      --who-motion: none;
      padding-block-start: var(--space-12);
    }
    /* The card as a board column holds it: the column's 314 px less its 6 px sides, so 278 px for chips, as the links design measured. */
    .blocked > li,
    .twins > li {
      inline-size: calc(var(--board-column) - 2 * var(--space-6));
    }
    .lanes {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--board-gap);
    }
    .end {
      display: flex;
      flex: 1 1 var(--done-rail);
      justify-content: flex-end;
    }
    /* The lit rail's "Lands in Done" runs left from its top edge: on a line of its own (390 px) the rail goes to the line's end, so the tag has room; beside the column the row's end takes the room. */
    .lanes > app-board-done-rail {
      margin-inline-start: auto;
    }
    .block {
      margin-block-start: var(--space-12);
      min-inline-size: 0;
    }
    .said {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
  `,
})
export class BoardParts {
  /** The last fold of the sample Done rail. */
  protected readonly doneRail = signal(true);
  /** The lane the sample switcher shows as in view. */
  protected readonly laneShown = signal(0);
  protected readonly since = BOARD.lastVisit ?? '';
  protected readonly today = BOARD.today;
  protected readonly days = windowDays(BOARD);
  protected readonly lanes = lanesOf(FLEET);
  protected readonly todo = status('To do');
  protected readonly readyForQa = status('Ready for QA');
  protected readonly inQa = status('In QA');
  /** A done row with its epic, as a card draws it. */
  protected readonly done = BOARD.done.map((card) =>
    card.key === 'FLT-516'
      ? { ...card, parent: { key: 'FLT-193', title: 'Billing export', color: 'plum' as const } }
      : card,
  );
  protected readonly line = LINE;
  protected readonly pressed = signal(true);
  protected readonly said = signal('');
  /** A card being dragged from Reopened, which the refusing column says it may not take. */
  protected readonly dragged = boardCard('FLT-449', { status: status('Reopened') });
  protected readonly refuse = () => false;
  protected readonly liveCards: readonly BoardCard[] = [
    boardCard('IDEA-16', {
      title: 'Show the arrival window on the driver’s app',
      status: status('In progress'),
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'In progress',
        actor: PEOPLE.piotr,
        via: 'web',
        clientName: null,
        at: '2026-11-23T08:58:00.000Z',
      },
    }),
    boardCard('IDEA-31', {
      title: 'Driver app: copy for the arrival window',
      lastChange: {
        kind: 'field_changed',
        field: 'priority',
        newDisplay: 'High',
        actor: {
          id: '019aa0c0-0000-7000-8000-000000000077',
          name: 'Magdalena Wiśniewska-Kowalczyk',
          image: null,
        },
        via: 'mcp',
        clientName: 'Claude Code',
        at: '2026-11-23T08:59:00.000Z',
      },
    }),
  ];
  protected readonly cards: readonly BoardCard[] = [
    ONE,
    { ...CHANGED, priority: 'highest' },
    STUCK,
    boardCard('FLT-530', {
      title: 'Depot list loads the next sprint’s routes',
      priority: 'high',
      lastChange: {
        kind: 'field_changed',
        field: 'sprint',
        newDisplay: 'Sprint 15',
        actor: null,
        via: 'web',
        clientName: null,
        at: '2026-11-23T06:30:00.000Z',
      },
      ticks: ['2026-11-23'],
    }),
    boardCard('LOGISTICS1-1234', {
      title: LONG_TITLE,
      status: status('In progress'),
      size: 'XL',
      priority: 'low',
      assignee: null,
      stuck: { days: 3, usualDays: 0 },
      changed: true,
      lastChange: {
        kind: 'created',
        field: null,
        newDisplay: null,
        actor: PEOPLE.jan,
        via: 'web',
        clientName: null,
        at: '2026-11-20T12:00:00.000Z',
      },
      ticks: ['2026-11-20'],
    }),
    { ...ONE, key: 'FLT-531', id: '019aa0c0-0000-7000-8000-000000000531', assignee: PEOPLE.anna },
  ];
  /** Dispatch's labelled cards (board-labels prototype): every look the chip row takes. */
  protected readonly labelled: readonly BoardCard[] = [
    boardCard('DSP-231', {
      title: 'Proof of delivery photo is lost when the van drops signal mid-upload',
      priority: 'high',
      size: 'M',
      assignee: PEOPLE.jan,
      labels: ['proof of delivery', 'offline', 'driver app', 'regression', 'customer reported'],
    }),
    boardCard('DSP-219', {
      title: 'Fuel card report totals are off by one day',
      status: status('In progress'),
      priority: 'highest',
      size: 'M',
      assignee: PEOPLE.anna,
      stuck: { days: 4, usualDays: 2 },
      labels: ['reports', 'billing'],
    }),
    boardCard('DSP-211', {
      title: 'Show the depot’s opening hours on the stop sheet',
      size: 'M',
      labels: ['driver app'],
    }),
    boardCard('DSP-213', {
      title: 'Stop sheet redesign for the depot tablets',
      size: 'XL',
      assignee: PEOPLE.tom,
      labels: [
        'driver app',
        'tablet',
        'depot handover',
        'proof of delivery',
        'offline',
        'sync',
        'notifications',
        'route planning',
        'accessibility',
        'performance',
        'onboarding',
        'billing',
        'reports',
        'regression',
        'customer reported',
        'security review before release',
        'signature',
        'barcode scan',
        'dark mode',
        'ProofOfDeliveryPhotoUploadRetryQueueBackpressure',
      ],
    }),
    boardCard('DSP-229', {
      title: 'Retry queue stalls after 200 photos',
      priority: 'high',
      size: 'S',
      assignee: PEOPLE.jan,
      labels: ['ProofOfDeliveryPhotoUploadRetryQueueBackpressure'],
    }),
    boardCard('DSP-205', {
      title: 'Customers see a delivery window instead of a single time',
      size: 'L',
      assignee: PEOPLE.anna,
      labels: ['customer reported', 'notifications', 'route planning', 'sync'],
    }),
  ];
  /** The prototype's worst card (DSP-221) without and with its epic, then cards of the shorter epics. */
  protected readonly epicCards: readonly BoardCard[] = (() => {
    const offline: EpicRef = {
      key: 'DPF-180',
      title: 'Driver app works offline in tunnels and car parks',
      color: 'violet',
    };
    const worst = boardCard('DPF-221', {
      title: 'Retry queue stalls after 200 photos',
      status: status('In progress'),
      priority: 'high',
      size: 'S',
      assignee: PEOPLE.tom,
      stuck: { days: 4, usualDays: 2 },
      changed: true,
      labels: ['offline', 'sync', 'performance'],
    });
    return [
      { ...worst, key: 'DPF-220', id: '019aa0c0-0000-7000-8000-000000000220' },
      { ...worst, parent: offline },
      // Both features on one card: the tag on the key line, the blocked chip first on the chip line; each as tall as its twin without the blocked chip.
      {
        ...worst,
        key: 'DPF-223',
        id: '019aa0c0-0000-7000-8000-000000000223',
        parent: offline,
        blockedBy: [DSP_212, DPF_41],
      },
      boardCard('DPF-271', {
        title: 'Retry queue stalls after 200 photos',
        size: 'S',
        assignee: PEOPLE.tom,
        parent: offline,
        blockedBy: [DPF_41],
      }),
      boardCard('DPF-272', {
        title: 'Retry queue stalls after 200 photos',
        size: 'S',
        assignee: PEOPLE.tom,
        parent: offline,
        labels: ['offline'],
      }),
      boardCard('DPF-256', {
        title: 'Handover sheet shows the night shift’s open stops',
        size: 'M',
        assignee: PEOPLE.anna,
        parent: { key: 'DPF-212', title: 'Depot handover', color: 'moss' },
      }),
      boardCard('DPF-233', {
        title: 'Export the month’s deliveries per customer',
        priority: 'highest',
        size: 'L',
        assignee: PEOPLE.jan,
        labels: ['billing'],
        parent: { key: 'DPF-193', title: 'Billing export', color: 'plum' },
      }),
      boardCard('DPF-247', {
        title: 'Larger tap targets on the stop sheet',
        size: 'S',
        parent: { key: 'DPF-188', title: 'Stop sheet redesign', color: 'indigo' },
      }),
      boardCard('DPF-262', {
        title: 'Scanner beeps twice on a damaged barcode',
        assignee: PEOPLE.jan,
        parent: { key: 'DPF-205', title: 'Depot floor scanners', color: 'olive' },
      }),
    ];
  })();
  /** Dispatch's blocked cards (links prototype, `?view=board&chip=line`), each in its one-line form. */
  protected readonly blocked: readonly BoardCard[] = [
    boardCard('DSP-246', {
      title: 'Show the depot’s opening hours on the stop sheet',
      size: 'S',
      assignee: PEOPLE.piotr,
      blockedBy: [DSP_212],
    }),
    boardCard('DSP-214', {
      title: 'Driver app drops the route after a phone call',
      status: status('In progress'),
      priority: 'high',
      size: 'M',
      assignee: PEOPLE.piotr,
      blockedBy: [DSP_212],
      labels: ['driver app', 'regression', 'offline'],
    }),
    boardCard('DSP-219', {
      title: 'Fuel card report totals are off by one day',
      status: status('In progress'),
      priority: 'high',
      size: 'M',
      assignee: PEOPLE.anna,
      blockedBy: [DPF_41],
      stuck: { days: 4, usualDays: 2 },
      labels: ['reports', 'billing'],
    }),
    boardCard('DSP-240', {
      title: 'Let dispatch reassign a stop without calling the driver',
      status: status('In progress'),
      size: 'L',
      assignee: PEOPLE.jan,
      blockedBy: [DSP_212, DPF_41],
      stuck: { days: 3, usualDays: 1 },
      labels: ['route planning', 'notifications'],
    }),
    boardCard('DSP-217', {
      title: 'Screen reader skips the stop counter',
      status: status('In progress'),
      size: 'S',
      assignee: PEOPLE.tom,
      blockedBy: [
        { ...DPF_41, key: 'DEPOTFLOOR-10412', title: 'Move the depot floor to the new key' },
        ...Array.from({ length: 9 }, (_, i) => ({
          ...DPF_41,
          key: `DPF-4${i + 1}`,
          title: `Dock door ${i + 1} scanner firmware`,
        })),
      ],
      stuck: { days: 5, usualDays: 1 },
      labels: ['accessibility'],
    }),
    boardCard('DSP-209', {
      title: 'Navigation resumes at the wrong leg after the app is killed',
      status: status('In progress'),
      size: 'S',
      assignee: PEOPLE.anna,
      stuck: { days: 4, usualDays: 2 },
      labels: ['driver app'],
    }),
  ];
  /** Each blocked card without its blockers; the one blocked alone has a label in their place, since without either it has no chip line at all. */
  protected readonly twins: readonly BoardCard[] = this.blocked
    .filter((card) => card.blockedBy.length)
    .map((card) => ({
      ...card,
      blockedBy: [],
      labels: card.labels.length ? card.labels : ['driver app'],
    }));
  // The last card's last-change line is longer than a lane: it wraps in whole words inside the card, never widens it.
  protected readonly todoCards = [
    ...cardsIn(BOARD.cards, this.todo.id),
    boardCard('FLT-532', {
      title: 'Trigger button stuck on handheld H-09',
      lastChange: {
        kind: 'transitioned',
        field: 'status',
        newDisplay: 'Waiting for parts from the supplier in Rotterdam',
        actor: PEOPLE.jan,
        via: 'web',
        clientName: null,
        at: '2026-11-23T06:45:00.000Z',
      },
      ticks: ['2026-11-23'],
    }),
  ];
  protected readonly movesOf = (card: BoardCard): CardMove[] =>
    cardMoves(FLEET, 'sprint', card, cardsIn(BOARD.cards, card.status.id), true);

  protected pick(card: BoardCard, move: CardMove): void {
    this.said.set(`${card.key}: ${move.kind === 'status' ? move.status.name : move.kind}`);
  }
}
