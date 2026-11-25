import { Component, computed, signal } from '@angular/core';
import {
  CommandPanel,
  type CommandGroupView,
  type CommandPanelView,
  type CommandRowView,
} from '../ui/molecules/command-panel';

const PIOTR = { id: '019aa0c0-0000-7000-8000-000000000002', name: 'Piotr', image: null };
const JAN = { id: '019aa0c0-0000-7000-8000-000000000003', name: 'Jan S.', image: null };
const DEPOT = { id: '019aa0c0-0000-7000-8000-0000000000d2', key: 'DPF', name: 'Depot floor' };
const TITLE = 'Arrival window shows in the wrong time zone';

const page = (
  id: string,
  label: string,
  icon: 'issues' | 'tray' | 'board' | 'members' | 'settings',
  extra: Partial<CommandRowView> = {},
): CommandRowView => ({
  id,
  kind: 'page',
  start: { kind: 'icon', name: icon },
  label,
  ...extra,
});
const PAGES = (current: string | null): CommandRowView[] => [
  page('issues', 'Issues', 'issues', { current: current === 'issues' }),
  page('backlog', 'Backlog', 'tray', { current: current === 'backlog' }),
  page('board', 'Board', 'board', { current: current === 'board' }),
  page('members', 'Members', 'members'),
  page('settings', 'Settings', 'settings'),
];
const NEW_ISSUE: CommandRowView = {
  id: 'new-issue',
  kind: 'action',
  start: { kind: 'icon', name: 'plus' },
  label: 'New issue',
};
const RECENT: CommandGroupView = {
  id: 'recent',
  label: 'Recent',
  rows: [
    {
      id: 'DPF-7',
      kind: 'issue',
      start: { kind: 'status', name: 'In progress', color: 'st-progress' },
      issueKey: 'DPF-7',
      label: 'Dock door sensors report the wrong bay',
      otherProject: DEPOT,
    },
    {
      id: 'DSP-22',
      kind: 'issue',
      start: { kind: 'status', name: 'To do', color: 'st-todo' },
      issueKey: 'DSP-22',
      label: 'Keep the day’s stops in the order the driver set',
    },
  ],
};
const OTHER_PROJECTS: CommandGroupView = {
  id: 'projects',
  label: 'Other projects',
  rows: [
    {
      id: 'DPF',
      kind: 'project',
      start: { kind: 'project', project: DEPOT },
      label: DEPOT.name,
      meta: DEPOT.key,
    },
  ],
};
const GENERAL: CommandGroupView = {
  id: 'general',
  label: 'General',
  rows: [
    {
      id: 'theme',
      kind: 'action',
      start: { kind: 'icon', name: 'moon' },
      label: 'Switch to the dark theme',
    },
    {
      id: 'connect',
      kind: 'page',
      start: { kind: 'icon', name: 'beacon' },
      label: 'Connect your assistant',
    },
  ],
};
const ROOT: Omit<CommandPanelView, 'groups' | 'selected'> = {
  crumbs: [],
  fieldLabel: 'Search or jump to',
  placeholder: 'Search Dispatch, or jump anywhere',
  query: '',
  message: null,
  scope: '',
  enterVerb: 'run',
  escapeVerb: 'close',
  listMin: 0,
  slide: null,
  busy: false,
};
const STEP: Omit<
  CommandPanelView,
  'crumbs' | 'fieldLabel' | 'placeholder' | 'groups' | 'selected' | 'scope'
> = {
  query: '',
  message: null,
  enterVerb: 'choose',
  escapeVerb: 'back',
  listMin: 0,
  slide: null,
  busy: false,
};

const BOARD: CommandPanelView = {
  ...ROOT,
  groups: [
    {
      id: 'project',
      label: 'Dispatch',
      rows: [{ ...NEW_ISSUE, keyCap: 'C', hidden: '(C on this page)' }, ...PAGES('board')],
    },
    RECENT,
    OTHER_PROJECTS,
    GENERAL,
  ],
  selected: 'new-issue',
};

const ISSUE: CommandPanelView = {
  ...ROOT,
  enterVerb: 'next step',
  groups: [
    {
      id: 'subject',
      label: TITLE,
      labelKey: 'DSP-14',
      rows: [
        {
          id: 'move',
          kind: 'action',
          start: { kind: 'icon', name: 'arrow-right' },
          label: 'Move DSP-14 to…',
          value: {
            glyph: { kind: 'status', name: 'Code review', color: 'st-review' },
            text: 'Code review',
          },
          chevron: true,
        },
        {
          id: 'assign',
          kind: 'action',
          start: { kind: 'icon', name: 'person' },
          label: 'Assign DSP-14 to…',
          value: { glyph: { kind: 'person', person: PIOTR, size: 16 }, text: 'Piotr' },
          chevron: true,
        },
        {
          id: 'sprint',
          kind: 'action',
          start: { kind: 'icon', name: 'sprint' },
          label: 'Add DSP-14 to a sprint…',
          value: { text: 'Route stability' },
          chevron: true,
        },
        {
          id: 'copy',
          kind: 'action',
          start: { kind: 'icon', name: 'copy' },
          label: 'Copy the line for your assistant',
        },
        {
          id: 'edit',
          kind: 'action',
          start: { kind: 'icon', name: 'pen' },
          label: 'Edit the description',
          keyCap: 'E',
          hidden: '(E on this page)',
        },
      ],
    },
    { id: 'project', label: 'Dispatch', rows: [NEW_ISSUE, ...PAGES(null)] },
    { ...RECENT, rows: RECENT.rows.slice(0, 1) },
    OTHER_PROJECTS,
    GENERAL,
  ],
  selected: 'move',
};

const TYPED: CommandPanelView = {
  ...ROOT,
  query: 'board',
  enterVerb: 'close',
  escapeVerb: 'clear',
  groups: [
    {
      id: 'project',
      label: 'Dispatch',
      rows: [page('board', 'Board', 'board', { current: true, marks: [[0, 5]] })],
    },
    {
      id: 'issues',
      label: 'Issues',
      rows: [
        {
          id: 'DSP-31',
          kind: 'issue',
          start: { kind: 'status', name: 'In review', color: 'st-review' },
          issueKey: 'DSP-31',
          label: 'Board columns lose their order after a reload',
          marks: [[0, 5]],
          value: { glyph: { kind: 'person', person: JAN, size: 16 }, text: '' },
        },
        {
          id: 'DSP-9',
          kind: 'issue',
          start: { kind: 'status', name: 'To do', color: 'st-todo' },
          issueKey: 'DSP-9',
          label: 'Print the loading board for the early shift',
          marks: [[22, 27]],
          value: { glyph: { kind: 'person', person: null, size: 16 }, text: '' },
        },
        {
          id: 'DPF-4',
          kind: 'issue',
          start: { kind: 'status', name: 'Done', color: 'st-done' },
          issueKey: 'DPF-4',
          label: 'Board view for the depot’s night crew',
          marks: [[0, 5]],
          otherProject: DEPOT,
        },
      ],
    },
    {
      id: 'pages',
      label: 'Pages',
      rows: [page('dpf-board', 'Board', 'board', { sub: 'in Depot floor', marks: [[0, 5]] })],
    },
  ],
  selected: 'board',
  scope: 'Issues in every project, Dispatch first',
};

const MOVE: CommandPanelView = {
  ...STEP,
  crumbs: ['Move DSP-14 to'],
  fieldLabel: 'Move DSP-14 to: Pick a status',
  placeholder: 'Pick a status',
  scope: 'Now Code review',
  slide: 'forward',
  groups: [
    {
      id: 'allowed',
      label: 'From Code review, the workflow allows',
      rows: [
        {
          id: 'readyqa',
          kind: 'option',
          start: { kind: 'status', name: 'Ready for QA', color: 'st-readyqa' },
          label: 'Ready for QA',
          sub: 'Send to QA',
        },
        {
          id: 'done',
          kind: 'option',
          start: { kind: 'status', name: 'Done', color: 'st-done' },
          label: 'Done',
          meta: 'Asks for a resolution',
          chevron: true,
        },
        {
          id: 'progress',
          kind: 'option',
          start: { kind: 'status', name: 'In progress', color: 'st-progress' },
          label: 'In progress',
          meta: 'Back a step',
        },
      ],
    },
    {
      id: 'locked',
      label: 'Not from Code review',
      rows: [
        {
          id: 'todo',
          kind: 'option',
          start: { kind: 'status', name: 'To do', color: 'st-todo' },
          label: 'To do',
          locked: true,
          hidden: 'not allowed from Code review',
        },
        {
          id: 'inqa',
          kind: 'option',
          start: { kind: 'status', name: 'In QA', color: 'st-inqa' },
          label: 'In QA',
          locked: true,
          hidden: 'not allowed from Code review',
        },
      ],
    },
  ],
  selected: 'readyqa',
};

const RESOLUTION: CommandPanelView = {
  ...STEP,
  crumbs: ['Move DSP-14 to', 'Done'],
  fieldLabel: 'Move DSP-14 to › Done: Pick a resolution',
  placeholder: 'Pick a resolution',
  scope: 'Done asks how it ended',
  groups: [
    {
      id: 'resolutions',
      label: 'Resolutions of Done',
      rows: ['Fixed', 'Won’t fix', 'Duplicate', 'Cannot reproduce'].map((label) => ({
        id: label.toLowerCase().replace(/\W+/g, '-'),
        kind: 'option' as const,
        start: { kind: 'icon' as const, name: 'check' as const },
        label,
      })),
    },
  ],
  selected: null,
};

const SPRINT: CommandPanelView = {
  ...STEP,
  crumbs: ['Add DSP-14 to a sprint'],
  fieldLabel: 'Add DSP-14 to a sprint: Pick a sprint',
  placeholder: 'Pick a sprint',
  scope: 'Now in the backlog',
  groups: [
    {
      id: 'sprints',
      label: 'Sprints in Dispatch',
      rows: [
        {
          id: 's8',
          kind: 'option',
          start: { kind: 'icon', name: 'sprint' },
          label: 'Route stability · active',
          sub: 'Sprint 8',
          daysLeft: 5,
        },
        {
          id: 's9',
          kind: 'option',
          start: { kind: 'icon', name: 'sprint' },
          label: 'Depot handover',
          sub: 'Sprint 9',
          meta: 'Begins on Mon 30 Nov',
        },
      ],
    },
  ],
  selected: null,
};

const END: CommandPanelView = {
  ...STEP,
  crumbs: ['End Route stability now?'],
  fieldLabel: 'End Route stability now?: Confirm',
  placeholder: 'Confirm',
  scope: 'Route stability ends on Fri 27 Nov',
  message: { text: 'Unfinished issues move to Depot handover, and Depot handover begins today.' },
  groups: [
    {
      id: 'confirm',
      label: '',
      rows: [
        {
          id: 'keep',
          kind: 'option',
          start: { kind: 'icon', name: 'chevron-left' },
          label: 'Keep it running',
        },
        {
          id: 'end',
          kind: 'option',
          start: { kind: 'icon', name: 'sprint' },
          label: 'End Route stability now',
        },
      ],
    },
  ],
  selected: 'keep',
};

const MISS = (selected: boolean): CommandPanelView => ({
  ...ROOT,
  query: 'zzqx',
  escapeVerb: 'clear',
  enterVerb: selected ? 'run' : null,
  scope: 'Issues in every project, Dispatch first',
  message: {
    text: 'Nothing matches “zzqx”',
    detail: 'Issue titles and keys are searched in every project you can see.',
  },
  groups: [
    {
      id: 'create',
      label: 'Dispatch',
      rows: [
        {
          id: 'create',
          kind: 'create',
          start: { kind: 'icon', name: 'plus' },
          label: 'New issue “zzqx”',
          ...(selected ? {} : { meta: 'Opens Issues in Dispatch' }),
        },
      ],
    },
  ],
  selected: selected ? 'create' : null,
});

const MISSING: CommandPanelView = {
  ...ROOT,
  query: 'DPF-99',
  escapeVerb: 'clear',
  enterVerb: null,
  scope: 'Issues in every project, Dispatch first',
  message: { text: 'No DPF-99', detail: 'It does not exist, or you cannot see it.' },
  groups: [],
  selected: null,
};

const LOOKUP: CommandPanelView = {
  ...ROOT,
  query: 'dpf-11',
  escapeVerb: 'clear',
  enterVerb: 'open',
  scope: 'Issues in every project, Dispatch first',
  groups: [
    {
      id: 'issues',
      label: 'Issues',
      rows: [
        {
          id: 'DPF-11',
          kind: 'lookup',
          start: { kind: 'icon', name: 'search' },
          issueKey: 'DPF-11',
          keyMarks: [[0, 6]],
          label: 'Looking up this key…',
        },
      ],
    },
  ],
  selected: 'DPF-11',
};

/** The command menu's panel (design 2026-11-24, the styleguide list of "Architecture in the Angular app") in its states, with invented data: the board's and the issue page's empty lists, a typed list with matched letters and late rows, the Move, resolution and sprint steps, the End sprint confirm, the no-match row selected and not, a missing key and the lookup row. The issue page's sample is live: the arrows and a real pointer move the highlight (wrapping, skipping locked rows), Enter on Move opens its step and Escape or Back comes back; nothing else changes. At 390 px each sample shows Close in place of the Esc cap. */
@Component({
  selector: 'app-command-parts',
  imports: [CommandPanel],
  template: `
    <h3 i18n>The issue page’s empty list, live: arrows, Enter on Move, Escape</h3>
    <app-command-panel
      [view]="live()"
      (keys)="key($event)"
      (point)="select($event)"
      (choose)="select($event)"
      (back)="level.set('returned')"
    />
    @for (sample of samples; track sample.name) {
      <h3>{{ sample.name }}</h3>
      <app-command-panel [view]="sample.view" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
    }
    h3 {
      margin: var(--space-16) 0 var(--space-4);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
  `,
})
export class CommandParts {
  protected readonly samples = [
    { name: 'The board’s empty list', view: BOARD },
    { name: 'A typed list: matched letters, late issue rows, another project’s page', view: TYPED },
    { name: 'The Move step, with locked statuses', view: MOVE },
    { name: 'The resolution step, nothing selected', view: RESOLUTION },
    { name: 'Add to a sprint, with days left', view: SPRINT },
    { name: 'End the sprint: Keep it running selected, with its note', view: END },
    { name: 'No match, New issue “zzqx” selected', view: MISS(true) },
    { name: 'No match, New issue “zzqx” not selected', view: MISS(false) },
    { name: 'A missing key', view: MISSING },
    { name: 'The lookup row', view: LOOKUP },
  ];
  /** Where the live sample is: its root, its Move step, or its root again (which slides back in). */
  protected readonly level = signal<'root' | 'step' | 'returned'>('root');
  private readonly selected = signal<{ root: string | null; step: string | null }>({
    root: ISSUE.selected,
    step: MOVE.selected,
  });
  protected readonly live = computed<CommandPanelView>(() => {
    const selected = this.selected();
    const level = this.level();
    if (level === 'step') return { ...MOVE, selected: selected.step };
    return { ...ISSUE, selected: selected.root, slide: level === 'returned' ? 'back' : null };
  });

  protected select(id: string): void {
    this.selected.update((now) =>
      this.level() === 'step' ? { ...now, step: id } : { ...now, root: id },
    );
  }

  protected key(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const rows = this.live()
        .groups.flatMap((group) => group.rows)
        .filter((row) => !row.locked);
      const at = rows.findIndex((row) => row.id === this.live().selected);
      const next = rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length];
      if (next) this.select(next.id);
    } else if (event.key === 'Enter' && !event.repeat) {
      if (this.level() !== 'step' && this.live().selected === 'move') this.level.set('step');
    } else if (event.key === 'Escape' && this.level() === 'step') this.level.set('returned');
  }
}
