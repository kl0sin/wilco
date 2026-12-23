import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import type { Priority, Size } from '@wilco/contracts';
import { themeOptions } from '../theme/theme-options';
import { ThemeService } from '../theme/theme.service';
import { ToastService, type ToastAction, type ToastTone } from '../toasts/toast.service';
import { Toasts } from '../toasts/toasts';
import { ButtonDirective, type ButtonSize, type ButtonVariant } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FormField } from '../ui/molecules/form-field';
import { ActivityStrip } from '../ui/atoms/activity-strip';
import { ChangedMark } from '../ui/atoms/changed-mark';
import { Chip } from '../ui/atoms/chip';
import { Icon, type IconName } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { Mark } from '../ui/atoms/mark';
import { ProjectTile } from '../ui/atoms/project-tile';
import { LastChangePipe } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { FaceStack } from '../ui/molecules/face-stack';
import { Split } from '../ui/layout/split';
import { ListRow } from '../ui/molecules/list-row';
import { RadioTile, RadioTiles } from '../ui/molecules/radio-tiles';
import { StatusFlow } from '../ui/molecules/status-flow';
import { PeopleControls } from './people-controls';
import { SettingsControls } from './settings-controls';
import { ConfigParts } from './config-parts';
import { IdeasPart } from '../settings/ideas-part';
import { DeletedParts } from './deleted-parts';
import { ViewsParts } from './views-parts';
import { PropertyControls } from './property-controls';
import { IssueParts } from './issue-parts';
import { LinkParts } from './link-parts';
import { PlanningParts } from './planning-parts';
import { BoardParts } from './board-parts';
import { CommandParts } from './command-parts';
import { CodeParts } from './code-parts';
import { ConnectParts } from './connect-parts';
import { HelpParts } from './help-parts';
import { SupportParts } from './support-parts';
import { AttachmentParts } from './attachment-parts';
import { EpicParts } from './epic-parts';
import { ForYouParts, ForYouStripParts } from './for-you-parts';
import { RequestAtoms } from './request-atoms';
import { RequestParts } from './request-parts';
import { ServiceSettingsParts } from './service-settings-parts';
import { PreviewParts } from './preview-parts';
import {
  IdeasComposerParts,
  IdeasFilterParts,
  IdeasParts,
  IdeasRowParts,
  IdeasViewParts,
} from './ideas-parts';
import { ValueLabels } from './value-labels';
import { SharedControls } from './shared-controls';
import { SAMPLE_PAGES } from './styleguide-page';
import { Enter, Leave } from '../ui/atoms/enter-leave';

/** The styleguide's clock: Friday 20 November 2026, 15:00 in the viewer's zone. */
const STYLEGUIDE_NOW = new Date(2026, 10, 20, 15, 0);

/** Stands in for ToastService, which shows nothing without a session: the styleguide has none. */
@Injectable()
class SampleToasts {
  readonly current = signal<{ text: string; tone: ToastTone; action?: ToastAction } | null>(null);
  dismiss(): void {
    this.current.set(null);
  }
}

/** The styleguide's categories, each a page of its own at /styleguide/<path> that draws only its parts, so a check of one part loads and scans one category, not every part. */
export const CATEGORIES = [
  {
    path: 'foundations',
    name: $localize`Foundations`,
    holds: $localize`Glyphs, value labels and face looks, project list atoms, a request's mark, time and face, motion and toasts`,
  },
  {
    path: 'buttons-and-fields',
    name: $localize`Buttons and fields`,
    holds: $localize`Buttons and links, fields, the new project's radio tiles and status flows`,
  },
  {
    path: 'layout-and-shell',
    name: $localize`Layout and shell`,
    holds: $localize`The page-level samples, list rows, the split, the skeleton, the sidebar`,
  },
  {
    path: 'controls',
    name: $localize`Menus, pickers and dialogs`,
    holds: $localize`Shared controls, people and filter controls, property selects, the command menu`,
  },
  {
    path: 'settings',
    name: $localize`Settings`,
    holds: $localize`Settings controls, configuration parts, a project's own Ideas, Customer Service, deleted issues`,
  },
  {
    path: 'issue',
    name: $localize`Issue`,
    holds: $localize`The issue page's parts, a customer's request, links between issues, files, the issue preview`,
  },
  { path: 'backlog', name: $localize`Backlog`, holds: $localize`Planning, saved views` },
  { path: 'board', name: $localize`Board`, holds: $localize`The board's parts, epics` },
  {
    path: 'ideas',
    name: $localize`Ideas`,
    holds: $localize`Health and scale, the row, the composer, filters, the view`,
  },
  { path: 'for-you', name: $localize`For you`, holds: $localize`The row` },
  { path: 'code', name: $localize`Code`, holds: $localize`Branches, pull requests, environments` },
  {
    path: 'connect',
    name: $localize`Connect`,
    holds: $localize`What do you use, the steps, your connections, Connected`,
  },
  {
    path: 'help',
    name: $localize`Help`,
    holds: $localize`The help home's results, a guide page's text`,
  },
  {
    path: 'support',
    name: $localize`Support portal`,
    holds: $localize`The customer's portal: its header, View as customer`,
  },
] as const;

export type StyleguideCategory = (typeof CATEGORIES)[number]['path'];

/** Every part in every state, light and dark, for development and the styleguide e2e checks, one category per page (the index at /styleguide lists them). Invented data only. */
@Component({
  selector: 'app-styleguide',
  imports: [
    Enter,
    Leave,
    ButtonDirective,
    LinkDirective,
    InputDirective,
    FormField,
    Face,
    IssueKey,
    PriorityGlyph,
    SizeChip,
    StatusGlyph,
    TypeIcon,
    Toasts,
    RouterLink,
    ActivityStrip,
    ChangedMark,
    Chip,
    Icon,
    KeyCap,
    Mark,
    ProjectTile,
    FaceStack,
    Split,
    LastChangePipe,
    ListRow,
    RadioTiles,
    RadioTile,
    StatusFlow,
    SharedControls,
    PeopleControls,
    SettingsControls,
    ConfigParts,
    DeletedParts,
    IdeasPart,
    ViewsParts,
    PropertyControls,
    IssueParts,
    LinkParts,
    PlanningParts,
    BoardParts,
    CommandParts,
    EpicParts,
    CodeParts,
    ConnectParts,
    HelpParts,
    SupportParts,
    AttachmentParts,
    ForYouParts,
    ForYouStripParts,
    RequestAtoms,
    RequestParts,
    ServiceSettingsParts,
    PreviewParts,
    IdeasParts,
    IdeasRowParts,
    IdeasComposerParts,
    IdeasFilterParts,
    IdeasViewParts,
    ValueLabels,
  ],
  providers: [
    SampleToasts,
    { provide: ToastService, useExisting: SampleToasts },
    { provide: NOW, useValue: () => STYLEGUIDE_NOW },
  ],
  templateUrl: './styleguide.html',
  // The production build is checked for this class: it must exist only in the styleguide's chunk.
  host: { class: 'wl-styleguide' },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-32);
      padding: var(--page-pad-top) var(--gutter) var(--page-pad-bottom);
    }
    .head {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-8);
    }
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--fs-display-page);
      line-height: var(--lh-display-page);
      font-weight: var(--fw-display);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lead);
      font-weight: var(--fw-semibold);
    }
    h3 {
      margin: var(--space-16) 0 var(--space-8);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .themes {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-16);
    }
    legend {
      margin-block-end: var(--space-8);
    }
    .fields {
      display: flex;
      flex-direction: column;
      gap: var(--space-16);
      max-inline-size: var(--auth-width);
    }
    label,
    li {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    /* The theme choice is a control: its label is the 24 px target (WCAG 2.5.8), not just the text's 20 px line. */
    label {
      min-block-size: var(--space-24);
    }
    .column {
      max-inline-size: var(--auth-width);
    }
    .sample-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: var(--auth-width);
    }
    .sample-form p {
      margin: 0;
    }
    .leave-rows {
      margin: var(--space-12) 0 0;
    }
    .sample {
      margin: var(--space-12) 0 0;
      padding: var(--space-16) var(--space-18);
      max-inline-size: var(--measure);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .stack {
      flex-direction: column;
      align-items: flex-start;
    }
    .list-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
      padding: var(--space-16) var(--space-24);
      overflow-wrap: anywhere;
    }
    /* The sidebar as the app draws it (shell.css), open and folded; folded, the sample is the rail's width, as the sheet covers the rest in the app. */
    .shell-samples {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--space-24);
    }
    .shell-sample-figure {
      margin: 0;
    }
    .shell-sample-figure figcaption {
      margin-block-start: var(--space-8);
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .shell-sample {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      box-sizing: border-box;
      inline-size: var(--sidebar-width);
      padding: var(--space-12) var(--sidebar-pad);
      overflow: hidden;
      border-radius: var(--radius-lane);
      background: var(--rail);
    }
    .shell-sample.wl-collapsed {
      inline-size: var(--sidebar-collapsed);
    }
    /* Under 900 px the sidebar never folds (it is the slide-over): no folded sample. */
    @media (width < 900px) {
      .shell-sample-figure:has(.wl-collapsed) {
        display: none;
      }
    }
    .split-box {
      margin: 0;
      padding: var(--space-16);
      border-radius: var(--radius-card);
      box-shadow: var(--ring-frame);
    }
    .skeletons {
      display: flex;
      align-items: center;
      gap: var(--space-20);
      max-inline-size: var(--measure);
    }
    .sk-tile {
      flex-shrink: 0;
      inline-size: var(--space-48);
      block-size: var(--space-48);
    }
    .sk-line {
      flex: 1;
      block-size: var(--space-16);
    }
    .tile {
      flex-direction: column;
      gap: var(--space-4);
    }
    .key-name {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-xs);
      color: var(--text3);
    }
    .card-sample {
      box-sizing: border-box;
      max-inline-size: var(--auth-width);
      padding: var(--space-24);
    }
    .provider {
      --button-height: var(--control-xxl);
      --button-font: var(--fs-emphasis);
      --button-gap: var(--space-12);
    }
    .provider img {
      display: block;
    }
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-12) var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
  `,
})
export class Styleguide {
  /** The category drawn, from the route's data; none is the index. */
  readonly category = toSignal(
    inject(ActivatedRoute).data.pipe(
      map((values) => values['category'] as StyleguideCategory | undefined),
    ),
    { requireSync: true },
  );
  protected readonly categories = CATEGORIES;
  protected readonly shown = computed(() =>
    CATEGORIES.find((each) => each.path === this.category()),
  );
  protected readonly theme = inject(ThemeService);
  private readonly toasts = inject(SampleToasts);
  protected readonly sample = signal(false);
  /** Rows of a list leaving together: each stays in its place, inert, while it fades (foundations.spec.ts). */
  protected readonly fewer = signal(false);
  protected readonly leaveRows = computed(() =>
    this.fewer() ? ['DSP-101', 'DSP-105'] : ['DSP-101', 'DSP-102', 'DSP-103', 'DSP-104', 'DSP-105'],
  );
  protected readonly busy = signal(false);
  /** How often the busy sample's form went out: Enter while busy must not count. */
  protected readonly sent = signal(0);
  protected readonly variants: readonly { value: ButtonVariant; name: string }[] = [
    { value: 'accent', name: $localize`Accent` },
    { value: 'ink', name: $localize`Ink` },
    { value: 'line', name: $localize`Line` },
    { value: 'ghost', name: $localize`Ghost` },
  ];
  protected readonly buttonSizes: readonly { value: ButtonSize; name: string }[] = [
    { value: 'md', name: $localize`Medium, 32 px: toolbars, nav, menus, the issue pages` },
    { value: 'lg', name: $localize`Large, 36 px, the default` },
    { value: 'xl', name: $localize`Extra large, 40 px` },
  ];
  /** A drop's confirmation with Undo, which says the move back as the board does. */
  protected toastUndo(): void {
    this.toasts.current.set({
      tone: 'done',
      text: $localize`Moved DSP-214 to Review.`,
      action: {
        label: $localize`Undo`,
        run: () =>
          this.toasts.current.set({
            tone: 'done',
            text: $localize`Moved DSP-214 back to In progress.`,
          }),
      },
    });
  }
  /** A backlog drag's confirmation with Undo: put back, it names the row above it again. */
  protected toastReorder(): void {
    this.toasts.current.set({
      tone: 'done',
      text: $localize`Moved DSP-214 above DSP-209.`,
      action: {
        label: $localize`Undo`,
        run: () =>
          this.toasts.current.set({
            tone: 'done',
            text: $localize`Moved DSP-214 back below DSP-211.`,
          }),
      },
    });
  }
  /** A drop the workflow has no way back from: the toast says so instead of offering Undo. */
  protected toastNoWayBack(): void {
    this.toasts.current.set({
      tone: 'done',
      text: $localize`Moved DSP-214 to Closed. The workflow does not lead back to Review.`,
    });
  }
  /** An Undo the server refused: an alert that names why, never "somebody". */
  protected toastRefusedUndo(): void {
    this.toasts.current.set({
      tone: 'failure',
      text: $localize`DSP-214 was not put back: it was edited meanwhile, and Undo never overwrites a change. The board was loaded again.`,
    });
  }
  protected toast(tone: ToastTone): void {
    this.toasts.current.set({
      tone,
      text:
        tone === 'done'
          ? $localize`FLT-449 moved to Done.`
          : $localize`Your change was not saved. Try again.`,
    });
  }
  protected readonly themes = themeOptions();
  protected readonly statuses = [
    { color: 'st-todo', name: $localize`To do` },
    { color: 'st-reopened', name: $localize`Reopened` },
    { color: 'st-progress', name: $localize`In progress` },
    { color: 'st-review', name: $localize`Code review` },
    { color: 'st-readyqa', name: $localize`Ready for QA` },
    { color: 'st-inqa', name: $localize`In QA` },
    { color: 'st-done', name: $localize`Done` },
    { color: 'st-closed', name: $localize`Closed` },
    { color: 'st-unknown', name: $localize`An unknown palette token` },
  ];
  protected readonly types = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
    { icon: 'idea', name: $localize`Idea` },
    { icon: 'story', name: $localize`Story` },
  ];
  protected readonly priorities: readonly { value: Priority; name: string }[] = [
    { value: 'highest', name: $localize`Highest` },
    { value: 'high', name: $localize`High` },
    { value: 'medium', name: $localize`Medium` },
    { value: 'low', name: $localize`Low` },
    { value: 'lowest', name: $localize`Lowest` },
  ];
  protected readonly sizes: readonly Size[] = ['XS', 'S', 'M', 'L', 'XL'];
  protected readonly keys = ['FLT-449', 'FLEETOPS10-1234'];
  /** Sample field values: data, not interface text. */
  protected readonly values = {
    name: 'Fleet',
    key: 'FLT',
    longKey: 'FLEETOPS10',
    markdown: '## Steps\n\n1. Open the **login** page\n2. Sign in with an expired session',
  };
  /** Ids chosen so that each picks one of the four drawings, in order. */
  protected readonly people = [
    { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Tom R.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000004', name: 'Piotr', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000001', name: 'Anna K.', image: null },
    { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Jan S.', image: null },
  ];
  protected readonly samplePages = SAMPLE_PAGES;
  /** The shell section's sidebars: open, folded, and folded with the beacon's box hovered (its unfold glyph shown). */
  protected readonly rails = [
    { id: 'open', name: $localize`Open`, folded: false, shown: false },
    { id: 'folded', name: $localize`Folded to icons`, folded: true, shown: false },
    { id: 'hovered', name: $localize`Folded, the beacon hovered`, folded: true, shown: true },
  ];
  protected readonly tile = signal('software');
  protected readonly resolution = signal('');
  /** The software template's statuses, Reopened included. */
  protected readonly flow = [
    { name: $localize`To do`, color: 'st-todo' },
    { name: $localize`Reopened`, color: 'st-reopened' },
    { name: $localize`In progress`, color: 'st-progress' },
    { name: $localize`Code review`, color: 'st-review' },
    { name: $localize`Ready for QA`, color: 'st-readyqa' },
    { name: $localize`In QA`, color: 'st-inqa' },
    { name: $localize`Done`, color: 'st-done' },
    { name: $localize`Closed`, color: 'st-closed' },
  ];
  /** A 50-character status name in one word: its chip wraps inside the flow at 390 px. */
  protected readonly longFlow = [
    { name: $localize`To do`, color: 'st-todo' },
    { name: $localize`Außendienstmitarbeiterverwaltungsübersichtsseitenx`, color: 'st-review' },
    { name: $localize`Done`, color: 'st-done' },
  ];
  protected readonly simpleFlow = this.flow.filter((status) =>
    ['st-todo', 'st-progress', 'st-done'].includes(status.color),
  );
  /** The last row has a long name with a long German word, to show it wraps inside the row. */
  protected readonly listRows = [
    'Fleet',
    'Desk',
    'Außendienstmitarbeiterverwaltungsübersicht for the crews of the northern depots and harbours',
  ];
  protected readonly icons: readonly IconName[] = [
    'chevron-down',
    'chevron-left',
    'plus',
    'search',
    'close',
    'more',
    'link',
    'chevron-up',
    'lock',
    'people',
    'warning',
    'arrow-up',
    'arrow-down',
    'arrow-right',
    'grip',
    'sliders',
    'archive',
    'fields',
    'organisation',
    'idea',
  ];
  protected readonly counts = [1, 3, 100];
  /** Two to ten characters; FLEETOPS10 is the longest key the API takes. */
  protected readonly tileKeys = [
    'FL',
    'FLT',
    'DSK',
    'PLT',
    'OPS',
    'CREW',
    'FLEET',
    'DESK42',
    'PLATFORM',
    'FLEETOPS10',
  ];
  protected readonly strips: readonly (readonly number[])[] = [
    [2, 4, 3, 0, 0, 3, 5, 2, 7, 5, 3, 0, 3, 9],
    Array<number>(14).fill(0),
    [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0],
    [1, 0, 2, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 400],
  ];
  /** A card's history strip (board-c frames 01 and 04): Sprint 14's nine working days on Mon 23 Nov (today the sixth, the days after it the track), the Kanban view's 14 days, and a quiet sprint. */
  protected readonly history = (() => {
    const sprint = ['16', '17', '18', '19', '20', '23', '24', '25', '26'].map(
      (d) => `2026-11-${d}`,
    );
    const fortnight = Array.from({ length: 14 }, (_, i) =>
      new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10),
    );
    return [
      { days: [1, 0, 1, 0, 1, 0, 0, 0, 0], dates: sprint, today: 5 },
      { days: [1, 0, 1, 1, 0, 1, 1, 0, 1], dates: sprint, today: 8 },
      { days: [0, 0, 0, 0, 0, 0, 0, 0, 0], dates: sprint, today: 5 },
      { days: [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1], dates: fortnight, today: 13 },
    ];
  })();
  protected readonly rule = {
    id: '019aa0c0-0000-7000-8000-0000000000aa',
    name: 'Automation',
    image: null,
  };
  /** Today, yesterday, four days ago, ten days ago, another year (local times). */
  protected readonly changes = [
    new Date(2026, 10, 20, 14, 35),
    new Date(2026, 10, 19, 18, 2),
    new Date(2026, 10, 16, 9, 12),
    new Date(2026, 10, 10, 11, 0),
    new Date(2025, 10, 16, 8, 30),
  ].map((date) => date.toISOString());
}
