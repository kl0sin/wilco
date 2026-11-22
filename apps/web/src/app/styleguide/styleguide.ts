import { Component, Injectable, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Priority, Size, SizeTally as TallyCounts } from '@wilco/contracts';
import { ThemeService, themeOptions } from '../theme/theme.service';
import { ToastService, type ToastTone } from '../toasts/toast.service';
import { Toasts } from '../toasts/toasts';
import { ButtonDirective, type ButtonSize, type ButtonVariant } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { InputDirective } from '../ui/atoms/input';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { PriorityGlyph } from '../ui/atoms/priority-glyph';
import { SizeChip } from '../ui/atoms/size-chip';
import { SizeTally } from '../ui/atoms/size-tally';
import { SprintMeter } from '../ui/atoms/sprint-meter';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { FormField } from '../ui/molecules/form-field';
import { ActivityStrip } from '../ui/atoms/activity-strip';
import { Chip } from '../ui/atoms/chip';
import { Icon, type IconName } from '../ui/atoms/icon';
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
import { PropertyControls } from './property-controls';
import { IssueParts } from './issue-parts';
import { ValueLabels } from './value-labels';
import { SharedControls } from './shared-controls';
import { SAMPLE_PAGES } from './styleguide-page';

/** The styleguide's clock: Friday 20 November 2026, 15:00 in the viewer's zone. */
const STYLEGUIDE_NOW = new Date(2026, 10, 20, 15, 0);

/** Stands in for ToastService, which shows nothing without a session: the styleguide has none. */
@Injectable()
class SampleToasts {
  readonly current = signal<{ text: string; tone: ToastTone } | null>(null);
  dismiss(): void {
    this.current.set(null);
  }
}

/** Every part in every state, light and dark, for development and the styleguide e2e checks. Invented data only. */
@Component({
  selector: 'app-styleguide',
  imports: [
    ButtonDirective,
    LinkDirective,
    InputDirective,
    FormField,
    Face,
    IssueKey,
    PriorityGlyph,
    SizeChip,
    SizeTally,
    SprintMeter,
    StatusGlyph,
    TypeIcon,
    Toasts,
    RouterLink,
    ActivityStrip,
    Chip,
    Icon,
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
    PropertyControls,
    IssueParts,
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
  protected readonly theme = inject(ThemeService);
  private readonly toasts = inject(SampleToasts);
  protected readonly sample = signal(false);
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
  /** Sprint 14 (16 to 26 Nov 2026) on its first day, mid-sprint, its last day and a Saturday; a sprint that begins on Mon 30 Nov; four weeks (sprint frame 01); Sprint 14 the day after it ended. */
  protected readonly meters = [
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-16' },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-23' },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-26' },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-21' },
    { start: '2026-11-30', end: '2026-12-11', today: '2026-11-23' },
    { start: '2026-11-16', end: '2026-12-11', today: '2026-11-23' },
    { start: '2026-11-16', end: '2026-11-26', today: '2026-11-27' },
  ];
  /** Sprint frame 02's tallies. */
  protected readonly tallies: readonly TallyCounts[] = [
    { XS: 1, S: 4, M: 3, L: 2, XL: 1, none: 2 },
    { XS: 0, S: 4, M: 0, L: 2, XL: 0, none: 0 },
    { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 7 },
    { XS: 0, S: 0, M: 0, L: 0, XL: 0, none: 0 },
  ];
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
