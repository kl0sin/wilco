import type {
  EpicRef,
  PersonRef,
  ProjectListItem,
  ProjectPerson,
  ProjectView,
  Status,
} from '@wilco/contracts';
import { VIEW_WORDS } from '../issues/views.store';
import {
  newIssueWords,
  type CommandOption,
  type CommandStep,
  type CommandVerb,
  type PageCommands,
  type VerbId,
} from '../commands/command-registry';
import { RECENT_SHOWN, type RecentIssue } from '../commands/recent-issues';
import { mayWork } from '../session/project-role';
import type { ClickChoiceValue } from '../session/click-choice';
import type { ThemeChoice } from '../theme/theme.service';
import type { IconName } from '../ui/atoms/icon';
import type { CommandRowView } from '../ui/molecules/command-panel';
import type { GroupId, RankRow } from './command-rank';
import { projectKeyOf } from './current-url';
import { projectViews, savedViews } from './project-views';
import { switchTarget, switcherRows } from './recent-projects';
import { organisationLinks } from './sidebar';

/** What a root row does on Enter. A row marked Current only closes. */
export type RowRun =
  | { kind: 'navigate'; url: string }
  | { kind: 'close' }
  | { kind: 'theme'; to: ThemeChoice }
  /** A click on an issue (issue preview design, "The click setting"). */
  | { kind: 'click'; to: ClickChoiceValue }
  /** `title`: New issue “…” on a miss passes the typed words. */
  | { kind: 'verb'; verb: CommandVerb; title?: string }
  /** The menu's own New issue: the Issues page of the project opens the dialog. */
  | { kind: 'new-issue'; projectKey: string; title?: string }
  /** Sign out's confirm step, which the menu builds itself. */
  | { kind: 'sign-out' }
  /** Issues assigned to…: the menu reads the project's people, then opens `assignedStep`. */
  | { kind: 'assigned'; projectKey: string; projectName: string }
  /** "Loading DSP-14…": Enter does nothing on it. */
  | { kind: 'inert' };
/** A row of the root level: how it ranks, how it is drawn, and what it does. */
export type RootRow = RankRow & { view: CommandRowView; run: RowRun };

export interface RootSources {
  /** The current address. */
  url: string;
  /** `projectKeyOf(url)` when `projectShown(key, projects, failed)`, else null. */
  projectKey: string | null;
  /** `ProjectsStore.projects()`: null until the first answer. */
  projects: readonly ProjectListItem[] | null;
  projectsFailed: boolean;
  /** `readRecent(person)`. */
  recentProjects: readonly string[];
  /** The registry's. */
  page: PageCommands | null;
  can: { defineFields: boolean; createProject: boolean };
  theme: { resolved: 'light' | 'dark'; choice: ThemeChoice };
  /** The person's "A click on an issue" (`ClickChoice`). */
  click: ClickChoiceValue;
  /** `readRecentIssues(person)`: newest first. */
  recentIssues: readonly RecentIssue[];
  /** The current project's saved views (`ViewsStore`), null until read. */
  views?: readonly ProjectView[] | null;
  /** The organisation's Ideas: its key and its saved views, null until read. */
  ideas?: { key: string; views: readonly ProjectView[] | null } | null;
  /** The current project's own live Ideas' key (Ideas per project design, "The project's row"): its Ideas page row, current on its addresses. */
  projectIdeas?: string | null;
  /** The keys of the projects with their own live Ideas the person reads: another project's Ideas row, by typing. */
  ownIdeas?: readonly string[];
}

/** An issue as a row draws it: a recent (no assignee; its project's name from the project list), a search hit (with both), or the lookup's answer. */
export interface IssueHit {
  key: string;
  title: string;
  status: Pick<Status, 'name' | 'color' | 'category'>;
  /** Undefined for a recent issue, which keeps no assignee: no face then. */
  assignee?: PersonRef | null;
  project?: { key: string; name: string };
  /** The issue's epic: its tag, name hidden, after the key (epics design, "Where the tag goes"). A recent keeps none. */
  parent?: EpicRef | null;
}
/** The exact key's lookup: on its way, answered, gone (a 404: no row), or failed (the network: "Open DPF-11"). */
export type Lookup =
  | { key: string; state: 'pending' | 'missing' | 'failed' }
  | { key: string; state: 'found'; hit: IssueHit };

/** The verbs in the one fixed order of the design ("What an empty query shows"), whatever order the page gives them in; the first ten belong to the issue on screen (Parent… after Sprint, or Colour… on an epic, epics design; Comment, from the comments design's "Later", after Edit; an idea's Post an update… after Comment; Link, from the links design's "The command menu", after Comment; Follow or Stop following, from the For you design, after Link, and Nothing to answer after it; Delete last and typed only), the rest to the current project. */
export const VERB_ORDER: readonly VerbId[] = [
  'move',
  'assign',
  'sprint',
  'add-to-release',
  'parent',
  'colour',
  'copy',
  'edit',
  'comment',
  'post-update',
  'link',
  'follow',
  'release',
  'delete',
  'new-issue',
  'new-idea',
  'plan-sprint',
  'end-sprint',
  'ship-release',
  'next-for-you',
];
const SUBJECT_VERBS: readonly VerbId[] = [
  'move',
  'assign',
  'sprint',
  'add-to-release',
  'parent',
  'colour',
  'copy',
  'edit',
  'comment',
  'post-update',
  'link',
  'follow',
  'release',
  'delete',
];
/** Other projects in the empty list; the rest are found by typing. */
const OTHER_PROJECTS = 4;

/** Every client row the root level offers, with its group and empty-list order, following "What an empty query shows". */
export function rootRows(sources: RootSources): RootRow[] {
  const rows: RootRow[] = [];
  const path = sources.url.split(/[?#]/)[0] ?? '';
  const key = sources.projectKey;
  const add = (
    id: string,
    group: GroupId,
    kind: RankRow['kind'],
    view: Omit<CommandRowView, 'id'>,
    run: RowRun,
    more: Partial<RankRow> = {},
  ) =>
    rows.push({
      id,
      group,
      kind,
      order: rows.length,
      text: view.sub ? `${view.label} ${view.sub}` : view.label,
      ofCurrentProject: false,
      ...more,
      view: { id, ...view },
      run: view.current ? { kind: 'close' } : run,
    });
  // The Ideas board is reached from Ideas among the workspace pages, never as a project (ideas design, "Where Ideas sits").
  const visible = (sources.projects ?? []).filter(
    (project) => project.archivedAt === null && project.kind !== 'ideas',
  );
  const projectRow = (project: ProjectListItem, own: boolean, typedOnly: boolean) =>
    add(
      `project-${project.key}`,
      'projects',
      'project',
      {
        kind: 'project',
        start: { kind: 'project', project: { id: project.id, key: project.key } },
        label: project.name,
        meta: project.key,
        ...(own ? { checked: true } : {}),
      },
      { kind: 'navigate', url: switchTarget(sources.url, project.key) },
      {
        altText: project.key,
        ...(typedOnly ? { typedOnly } : {}),
        ...(own ? { ownProjectRow: true } : {}),
      },
    );
  const pageRow = (
    project: { key: string; name: string } | null,
    view: { id: string; label: string; icon: IconName; link: string; current: boolean },
    group: GroupId,
    more: Partial<RankRow>,
  ) =>
    add(
      project ? `page-${project.key}-${view.id}` : `page-${view.id}`,
      group,
      'page',
      {
        kind: 'page',
        start: { kind: 'icon', name: view.icon },
        label: view.label,
        ...(project ? { sub: $localize`in ${project.name}:project:` } : {}),
        ...(view.current ? { current: true } : {}),
      },
      { kind: 'navigate', url: view.link },
      more,
    );
  // As the sidebar shows them (`project-nav.ts`): Releases for a delivery project, Customer requests with Customer Service on, the own Ideas where the project has them (flow fixes 2026-12-18).
  const projectPages = (projectKey: string, current: boolean) => {
    const item = sources.projects?.find((project) => project.key === projectKey);
    const releases = item?.kind === 'delivery';
    return projectViews(
      projectKey,
      projectKey === key ? !!sources.projectIdeas : (sources.ownIdeas ?? []).includes(projectKey),
      releases,
      releases && item?.customerService === true,
    ).map((view) => {
      const link = view.link.join('/');
      // The Ideas' own key's addresses (its settings, its ideas' pages) are its row's, not Issues' or Settings'.
      const inIdeas = !!sources.projectIdeas && projectKeyOf(path) === sources.projectIdeas;
      const shown =
        view.id === 'ideas'
          ? path === link || inIdeas
          : !inIdeas &&
            (view.paths === 'subset'
              ? path === link || path.startsWith(`${link}/`)
              : path === link);
      // The project's Ideas row has an id of its own: the workspace's Ideas is `page-ideas`.
      const id = view.id === 'ideas' ? 'project-ideas' : view.id;
      return { id, label: view.label, icon: view.icon, link, current: current && shown };
    });
  };

  if (key !== null) {
    // The issue page before its issue arrived: one row, selected as row 1 and inert, so ⌘K ↵ while it loads never leaves the page; Move takes its place once the issue is there. It has no text, so typing never finds it.
    const subject = sources.page?.subject;
    if (sources.page?.loading && subject)
      add(
        'loading',
        'subject',
        'action',
        {
          kind: 'loading',
          start: { kind: 'icon', name: 'search' },
          label: $localize`Loading ${subject.key}:key:…`,
        },
        { kind: 'inert' },
        { ofCurrentProject: true, text: '' },
      );
    const verbs = [...(sources.page?.verbs ?? [])]
      .filter((verb) => VERB_ORDER.includes(verb.id))
      .sort((a, b) => VERB_ORDER.indexOf(a.id) - VERB_ORDER.indexOf(b.id));
    for (const verb of verbs)
      add(
        `verb-${verb.id}`,
        SUBJECT_VERBS.includes(verb.id) ? 'subject' : 'project',
        'action',
        {
          kind: 'action',
          start: { kind: 'icon', name: verb.icon as IconName },
          label: verb.label,
          ...(verb.value ? { value: valueView(verb.value) } : {}),
          ...(verb.daysLeft !== undefined
            ? { daysLeft: verb.daysLeft }
            : verb.meta
              ? { meta: verb.meta }
              : {}),
          ...(verb.keys ? { keyCap: verb.keys, hidden: onThisPage(verb.keys) } : {}),
          ...(verb.step ? { chevron: true } : {}),
        },
        { kind: 'verb', verb },
        {
          ofCurrentProject: true,
          synonyms: verb.synonyms,
          ...(verb.id === 'new-issue' ? { newIssue: true } : {}),
          ...(verb.typedOnly ? { typedOnly: true, phrases: verb.typedOnly.phrases } : {}),
        },
      );
    // The menu's own New issue (decision 12): on the issue page, Members and Settings, which have no New issue button, it asks the project's Issues page for the dialog. On Issues, Backlog and Board the row is the page's own, so a page still loading never sends you away from the button it is about to show.
    const item = sources.projectsFailed
      ? undefined
      : sources.projects?.find((project) => project.key === key);
    const elsewhere =
      path.startsWith('/issues/') ||
      path === `/projects/${key}/members` ||
      path === `/projects/${key}/settings` ||
      path.startsWith(`/projects/${key}/settings/`);
    if (elsewhere && mayWork(item) && !verbs.some((verb) => verb.id === 'new-issue')) {
      const words = newIssueWords();
      add(
        'verb-new-issue',
        'project',
        'action',
        { kind: 'action', start: { kind: 'icon', name: 'plus' }, label: words.label },
        { kind: 'new-issue', projectKey: key },
        { ofCurrentProject: true, synonyms: words.synonyms, newIssue: true },
      );
    }
    // The project's saved views, after its pages (views design, "Command menu"): the page's glyph, the name, "Board view in Dispatch", current while open, and then its page is not.
    const open = new URLSearchParams(sources.url.split('?')[1] ?? '').get('view');
    const viewOpen = (sources.views ?? []).some((view) => view.id === open);
    for (const view of projectPages(key, !viewOpen))
      pageRow(null, view, 'project', { ofCurrentProject: true });
    for (const row of savedViews(key, sources.views ?? [])) {
      const query = new URLSearchParams(row.view.query);
      query.append('view', row.view.id);
      add(
        `page-${key}-${row.id}`,
        'project',
        'page',
        {
          kind: 'page',
          start: { kind: 'icon', name: row.icon },
          label: row.label,
          sub: VIEW_WORDS.sub(row.view.page, item?.name ?? key),
          ...(open === row.view.id ? { current: true } : {}),
        },
        { kind: 'navigate', url: `${row.link.join('/')}?${query.toString()}` },
        { ofCurrentProject: true },
      );
    }
    // The settings' sections (command menu design, "Later"), by typing, for everyone who reads the project, Deleted issues for its Admins only; General is the Settings row.
    for (const section of settingsSections(key, item?.role === 'Admin'))
      add(
        `page-project-settings-${section.id}`,
        'project',
        'page',
        {
          kind: 'page',
          start: { kind: 'icon', name: 'settings' },
          label: section.label,
          sub: $localize`in Settings`,
          ...(path === section.link ? { current: true } : {}),
        },
        { kind: 'navigate', url: section.link },
        { ofCurrentProject: true, typedOnly: true },
      );
    // Issues assigned to a person, in this project (command menu design, "Later"): a step through the issue list's assignee filter.
    const projectName = item?.name ?? key;
    add(
      'assigned-to',
      'project',
      'action',
      {
        kind: 'action',
        start: { kind: 'icon', name: 'person' },
        label: $localize`Issues assigned to…`,
        chevron: true,
      },
      { kind: 'assigned', projectKey: key, projectName },
      {
        ofCurrentProject: true,
        typedOnly: true,
        synonyms: localList($localize`assignee, my issues, mine, person`),
      },
    );
  }

  // Recent issues: after the current project's rows, or first without a project; never the issue on screen.
  const onScreen = sources.page?.subject?.key ?? /^\/issues\/([^/?#]+)/.exec(path)?.[1] ?? null;
  sources.recentIssues
    .filter((recent) => recent.key !== onScreen)
    .forEach((recent, at) => {
      // A recent keeps no project name: the project list gives it, so another project's tile and name show as in a search.
      const item = sources.projects?.find((project) => project.key === projectOfKey(recent.key));
      rows.push(
        issueRow(item ? { ...recent, project: { key: item.key, name: item.name } } : recent, key, {
          group: 'recent',
          order: rows.length,
          recent: true,
          ...(at < RECENT_SHOWN ? {} : { typedOnly: true }),
        }),
      );
    });

  const others = visible.filter((project) => project.key !== key);
  const first = switcherRows(visible, sources.recentProjects, '')
    .filter((project) => project.key !== key)
    .slice(0, OTHER_PROJECTS);
  for (const project of first) projectRow(project, false, false);
  for (const project of others) if (!first.includes(project)) projectRow(project, false, true);
  const own =
    key === null ? undefined : (sources.projects ?? []).find((project) => project.key === key);
  if (own) projectRow(own, true, true);

  // The Ideas list has no project: its verbs, New idea (C) and Next for you (N), lead the workspace rows (ideas design, "Command menu"; For you design, "N, Next for you").
  const ideaVerbs =
    key === null
      ? (sources.page?.verbs ?? []).filter(
          (verb) => verb.id === 'new-idea' || verb.id === 'next-for-you',
        )
      : [];
  for (const idea of ideaVerbs)
    add(
      `verb-${idea.id}`,
      'workspace',
      'action',
      {
        kind: 'action',
        start: { kind: 'icon', name: idea.icon as IconName },
        label: idea.label,
        ...(idea.keys ? { keyCap: idea.keys, hidden: onThisPage(idea.keys) } : {}),
      },
      { kind: 'verb', verb: idea },
      { synonyms: idea.synonyms },
    );
  // For you, the person's own page, named as every page row is (For you design, "The mark on the sidebar's row"); found by typing, so no list a person knows changes.
  pageRow(
    null,
    {
      id: 'for-you',
      label: $localize`For you`,
      icon: 'for-you',
      link: '/for-you',
      current: path === '/for-you',
    },
    'workspace',
    {
      typedOnly: true,
      synonyms: localList($localize`notifications, inbox, needs me, what needs me`),
    },
  );
  // Help (help prototype, recommendation 3): found by typing, by its name and the words people use for a guide.
  pageRow(
    null,
    { id: 'help', label: $localize`Help`, icon: 'help', link: '/help', current: path === '/help' },
    'workspace',
    {
      typedOnly: true,
      synonyms: localList($localize`guide, docs, documentation, manual, how to`),
    },
  );
  const workspace = organisationLinks(path, sources.ideas?.key ?? null);
  // An organisation's Ideas view open is the current row; Ideas then is not. Its list is `/ideas` or its own key's (Ideas per project design, "Workspace › Ideas").
  const onIdeas = path === '/ideas' || path === `/projects/${sources.ideas?.key}/ideas`;
  const ideasOpen = new URLSearchParams(sources.url.split('?')[1] ?? '').get('view');
  const ideasViewOpen =
    onIdeas && (sources.ideas?.views ?? []).some((view) => view.id === ideasOpen);
  for (const link of workspace) {
    const connect = link.path === '/connect';
    // With a project, the workspace pages are found by typing, and Connect your assistant sits in General.
    if (key !== null && connect) continue;
    pageRow(
      null,
      {
        ...link,
        // The organisation's settings are not the current project's Settings (`page-settings`).
        id: link.path === '/settings' ? 'organisation' : link.path.slice(1) || 'projects',
        link: link.path,
        current: link.current === 'page' && !(link.path === '/ideas' && ideasViewOpen),
      },
      'workspace',
      key === null ? {} : { typedOnly: true },
    );
    // The organisation's Ideas' saved views after Ideas (views design, delivery B): "Ideas view", current while open.
    if (link.path === '/ideas' && sources.ideas)
      for (const row of savedViews(sources.ideas.key, sources.ideas.views ?? [])) {
        const query = new URLSearchParams(row.view.query);
        query.append('view', row.view.id);
        const open = onIdeas && ideasOpen === row.view.id;
        add(
          `page-ideas-${row.id}`,
          'workspace',
          'page',
          {
            kind: 'page',
            start: { kind: 'icon', name: row.icon },
            label: row.label,
            sub: VIEW_WORDS.sub('ideas', ''),
            ...(open ? { current: true } : {}),
          },
          { kind: 'navigate', url: `/ideas?${query.toString()}` },
          key === null ? {} : { typedOnly: true },
        );
      }
  }
  // Custom fields is a section of the organisation's settings; those who define fields still find it by typing.
  if (sources.can.defineFields)
    pageRow(
      null,
      {
        id: 'settings-fields',
        label: $localize`Custom fields`,
        icon: 'fields',
        link: '/settings/fields',
        current: path === '/settings/fields',
      },
      'workspace',
      { typedOnly: true },
    );
  if (sources.can.createProject)
    pageRow(
      null,
      {
        id: 'new-project',
        label: $localize`New project`,
        icon: 'plus',
        link: '/projects/new',
        current: path === '/projects/new',
      },
      'workspace',
      { typedOnly: true },
    );

  for (const project of others)
    for (const view of projectPages(project.key, false))
      pageRow(project, view, 'pages', { typedOnly: true });

  const dark = sources.theme.resolved === 'dark';
  add(
    'theme',
    'general',
    'general',
    {
      kind: 'action',
      start: { kind: 'icon', name: dark ? 'sun' : 'moon' },
      label: dark ? $localize`Switch to the light theme` : $localize`Switch to the dark theme`,
    },
    { kind: 'theme', to: dark ? 'light' : 'dark' },
    { synonyms: localList($localize`theme, dark, light, appearance`) },
  );
  if (key !== null) {
    const connect = workspace.find((link) => link.path === '/connect');
    if (connect)
      pageRow(
        null,
        { ...connect, id: 'connect', link: connect.path, current: false },
        'general',
        {},
      );
  }
  // The wilco CLI's steps on Connect (the tile chosen through `?use=cli`), found by typing, for those who look for the terminal rather than for "Connect your assistant".
  pageRow(
    null,
    {
      id: 'terminal',
      label: $localize`Use wilco from the terminal`,
      icon: 'prompt',
      link: '/connect?use=cli',
      current: false,
    },
    'general',
    {
      typedOnly: true,
      synonyms: localList($localize`terminal, CLI, command line, wilco command`),
    },
  );
  if (sources.theme.choice !== 'system') {
    const label = $localize`Use the Auto theme`;
    add(
      'theme-auto',
      'general',
      'general',
      {
        kind: 'action',
        start: { kind: 'icon', name: 'auto' },
        label,
        sub: $localize`Auto follows your system`,
      },
      { kind: 'theme', to: 'system' },
      { typedOnly: true, phrases: [label, ...localList($localize`auto theme, system theme`)] },
    );
  }
  // A click on an issue (issue preview design, "The click setting"): the one value not in force, found by typing only.
  const toPage = sources.click === 'preview';
  const clickLabel = toPage
    ? $localize`A click on an issue opens its page`
    : $localize`A click on an issue shows a preview`;
  add(
    'click-setting',
    'general',
    'general',
    { kind: 'action', start: { kind: 'icon', name: 'more' }, label: clickLabel },
    { kind: 'click', to: toPage ? 'page' : 'preview' },
    { typedOnly: true, synonyms: localList($localize`click, preview, page, open`) },
  );
  // Sign out drops unsaved drafts, so it is typed only and asks first, in a step of its own.
  const signOut = $localize`Sign out`;
  add(
    'sign-out',
    'general',
    'general',
    { kind: 'action', start: { kind: 'icon', name: 'sign-out' }, label: signOut, chevron: true },
    { kind: 'sign-out' },
    { typedOnly: true, phrases: [signOut, ...localList($localize`sign out, log out, logout`)] },
  );
  return rows;
}

/** The project's settings sections after General, with the settings nav's labels (settings-page.ts); Deleted issues last, for the project's Admins only (deleted issues design). */
function settingsSections(
  key: string,
  admin: boolean,
): { id: string; label: string; link: string }[] {
  const base = `/projects/${key}/settings`;
  return [
    { id: 'types', label: $localize`Issue types`, link: `${base}/types` },
    { id: 'statuses', label: $localize`Statuses`, link: `${base}/statuses` },
    { id: 'workflow', label: $localize`Workflow`, link: `${base}/workflow` },
    { id: 'fields', label: $localize`Fields`, link: `${base}/fields` },
    { id: 'changes', label: $localize`Changes`, link: `${base}/changes` },
    ...(admin
      ? [{ id: 'deleted', label: $localize`Deleted issues`, link: `${base}/deleted` }]
      : []),
  ];
}

/** Issues assigned to…'s step, with Assign's words: you first, then Unassigned, then the others as the server lists them; each opens the project's issue list with that one assignee filter (`me`, `none` or the person's id), and no other. You are preselected. */
export function assignedStep(
  project: { key: string; name: string },
  people: readonly ProjectPerson[],
  me: string | null,
): CommandStep {
  const list = (value: string) =>
    `/projects/${project.key}/issues?assignee=${encodeURIComponent(value)}`;
  const you = people.find((person) => person.id === me);
  const options: CommandOption[] = [
    ...(you
      ? [
          {
            id: 'me',
            label: $localize`${you.name}:name: (you)`,
            glyph: { kind: 'person', person: you },
            link: list('me'),
          } satisfies CommandOption,
        ]
      : []),
    {
      id: 'none',
      label: $localize`Unassigned`,
      glyph: { kind: 'person', person: null },
      link: list('none'),
    },
    ...people
      .filter((person) => person.id !== me)
      .map((person): CommandOption => ({
        id: person.id,
        // Disabled, still holding issues here: marked as the Assignee filter marks them.
        label: person.disabled ? $localize`${person.name}:name: (disabled)` : person.name,
        glyph: { kind: 'person', person },
        link: list(person.id),
      })),
  ];
  return {
    crumb: $localize`Issues assigned to`,
    placeholder: $localize`Find a person`,
    scope: $localize`In ${project.name}:project:`,
    // "People", never "who can read": a disabled holder is listed and reads nothing; the footer says where.
    groups: [{ label: $localize`People`, options }],
    preselect: you ? 'me' : null,
    nothingSelected: $localize`Pick a person.`,
  };
}

/** One issue's row: the status glyph, the key and the title; the assignee's face at the end for an issue of the current project, that project's tile and name for another's (a recent included), no face for a recent. Enter opens the issue. */
export function issueRow(
  hit: IssueHit,
  projectKey: string | null,
  more: Pick<RankRow, 'group' | 'order'> & { recent?: boolean; typedOnly?: boolean },
): RootRow {
  const id = issueRowId(hit.key);
  const project = projectOfKey(hit.key);
  // The tile is drawn from the key alone, so the key stands in for the project's id.
  const other =
    hit.project && project !== projectKey
      ? { id: project, key: project, name: hit.project.name }
      : null;
  return {
    id,
    kind: 'issue',
    group: more.group,
    order: more.order,
    text: hit.title,
    ofCurrentProject: false,
    ...(more.typedOnly ? { typedOnly: true } : {}),
    issue: {
      key: hit.key,
      title: hit.title,
      open: hit.status.category !== 'done',
      recent: more.recent ?? false,
      inCurrentProject: project === projectKey,
    },
    view: {
      id,
      kind: 'issue',
      start: { kind: 'status', name: hit.status.name, color: hit.status.color },
      issueKey: hit.key,
      ...(hit.parent ? { epic: hit.parent } : {}),
      label: hit.title,
      ...(other
        ? { otherProject: other }
        : hit.assignee !== undefined
          ? { value: { glyph: { kind: 'person', person: hit.assignee, size: 16 }, text: '' } }
          : {}),
    },
    run: { kind: 'navigate', url: `/issues/${hit.key}` },
  };
}

/** The exact key's row while its lookup is on its way ("DPF-11 Looking up this key…") or after it failed ("Open DPF-11"), with the issue's row id, so the answer turns it into the issue's row in place. None once the key is known missing. */
export function lookupRow(
  lookup: Lookup,
  projectKey: string | null,
  order: number,
): RootRow | null {
  if (lookup.state === 'missing') return null;
  if (lookup.state === 'found')
    return {
      ...issueRow(lookup.hit, projectKey, { group: 'issues', order, typedOnly: true }),
      lookup: true,
    };
  const id = issueRowId(lookup.key);
  const pending = lookup.state === 'pending';
  return {
    id,
    kind: 'issue',
    group: 'issues',
    order,
    text: '',
    ofCurrentProject: false,
    typedOnly: true,
    lookup: true,
    issue: {
      key: lookup.key,
      title: '',
      open: true,
      recent: false,
      inCurrentProject: projectOfKey(lookup.key) === projectKey,
    },
    view: {
      id,
      kind: pending ? 'lookup' : 'issue',
      start: { kind: 'icon', name: 'search' },
      ...(pending
        ? { issueKey: lookup.key, label: $localize`Looking up this key…` }
        : { label: $localize`Open ${lookup.key}:key:` }),
    },
    run: { kind: 'navigate', url: `/issues/${lookup.key}` },
  };
}

/** Adds issue rows to `rows`, one row per key: a row whose key is already there takes that row's place (its order and group) and keeps its recent mark, so a recent found by the search or the lookup is still one row. */
export function withIssues(rows: readonly RootRow[], issues: readonly RootRow[]): RootRow[] {
  const merged = [...rows];
  for (const each of issues) {
    const at = merged.findIndex((row) => row.id === each.id);
    const known = merged[at];
    if (!known) merged.push(each);
    else
      merged[at] = {
        ...each,
        group: known.group,
        order: known.order,
        ...(known.typedOnly ? { typedOnly: true } : {}),
        ...(each.issue && known.issue?.recent ? { issue: { ...each.issue, recent: true } } : {}),
      };
  }
  return merged;
}

export const issueRowId = (key: string) => `issue-${key}`;
const projectOfKey = (key: string) => key.slice(0, key.lastIndexOf('-'));

/** A localised list, one comma-separated message, so translators can add words. */
function localList(words: string): string[] {
  return words
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);
}

function onThisPage(key: 'C' | 'E' | 'L' | 'F' | 'X' | 'N'): string {
  switch (key) {
    case 'C':
      return $localize`(C on this page)`;
    case 'E':
      return $localize`(E on this page)`;
    case 'L':
      return $localize`(L on this page)`;
    case 'F':
      return $localize`(F on this page)`;
    case 'X':
      return $localize`(X on this page)`;
    case 'N':
      return $localize`(N on this page)`;
  }
}

function valueView(value: NonNullable<CommandVerb['value']>): NonNullable<CommandRowView['value']> {
  switch (value.kind) {
    case 'status':
      return { glyph: { kind: 'status', name: value.name, color: value.color }, text: value.name };
    case 'person':
      return {
        glyph: { kind: 'person', person: value.person, size: 16 },
        text: value.person?.name ?? $localize`Unassigned`,
      };
    case 'epic':
      return { glyph: { kind: 'epic', epic: value.epic }, text: value.epic.title };
    case 'text':
      return { text: value.text };
  }
}
