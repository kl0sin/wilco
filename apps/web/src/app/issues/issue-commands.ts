import type {
  CodeIssueEnvironments,
  EpicColor,
  EpicRef,
  Issue,
  PersonRef,
  ProjectDetail,
  SprintList,
  Status,
  UpdateIssue,
} from '@wilco/contracts';
import type {
  CommandOption,
  CommandStep,
  CommandVerb,
  PageCommands,
} from '../commands/command-registry';
import { releaseWords } from '../session/for-you-words';
import { daysLeft, formatDay } from '../ui/atoms/sprint-meter';
import { COLOUR_NAMES, COLOURS, colourSwatch } from './epic-words';
import { orderTargets } from './move-order';
import { sprintPlace } from './property-options';

/** What the issue page shows, as its commands read it. */
export interface IssueCommandSources {
  /** The key in the address. */
  key: string;
  state: 'loading' | 'ready' | 'missing' | 'failed' | 'deleted';
  issue: Issue | null;
  project: ProjectDetail | null;
  people: readonly PersonRef[];
  /** Null until read, and for a person who may not plan: then there is no Add to a sprint. */
  sprints: SprintList | null;
  /** Where the issue is and the planned releases (`GET /issues/:key/environments`), null until read or outside a delivery project: then there is no Add to a release. */
  where?: CodeIssueEnvironments | null;
  /** The project's epics, null until read, and for a person who may not change the issue or an epic: then there is no Parent…. */
  epics: readonly EpicRef[] | null;
  /** The person signed in. */
  me: string | null;
  /** `mayWork(project)`. */
  canUpdate: boolean;
  /** The description editor is open: no Edit the description. */
  editing: boolean;
  /** The page's own move panel is open: no Move, since a move from the menu would close it and lose its note. */
  moving: boolean;
  /** The comment composer is open (writing, or stopped read-only): no Comment. */
  commenting: boolean;
  /** The link picker is open: no Link. */
  linking: boolean;
  /** Whether the person follows the issue (For you design, "Following"); null while unknown (not read, or its read failed): no Follow. */
  following?: boolean | null;
  /** A mention of the person waits for their answer here (the follow read's `waiting`): Nothing to answer. */
  waiting?: boolean;
  /** An idea's page (ideas design, "The issue page's own parts on an idea"): no sprint, no parent and no colour, whatever has been read. */
  idea?: boolean;
  /** An idea's "Post an update…" (ideas design): the caret in its composer; absent where the person may not post one. */
  postUpdate?: (() => void) | null;
}

/** The page's own handlers. Each commit answers whether it saved; refusals are said by the page. */
export interface IssueCommandHandlers {
  move(target: Status, extra: { resolution?: string }): Promise<boolean>;
  pick(change: Omit<UpdateIssue, 'version'>): Promise<boolean>;
  plan(sprint: number | null): Promise<boolean>;
  /** A planned release by name, or null for none (release planning design, "The command menu"); it says the change in a toast with Undo. */
  setRelease?(name: string | null): Promise<boolean>;
  /** An epic's key, or null for none. */
  parent(key: string | null): Promise<boolean>;
  copy(): void;
  edit(): void;
  comment(): void;
  /** Opens the link picker and brings the section into view. */
  link(): void;
  /** Follow or Stop following, with its toast and Undo. */
  follow?(): void;
  /** Nothing to answer, with its toast and Undo. */
  release?(): void;
  remove(): void;
}

const words = (list: string) =>
  list
    .split(',')
    .map((word) => word.trim())
    .filter(Boolean);

/** The issue page's verbs for the command menu (design 2026-11-24, the actions table): Move, Assign and Add to a sprint as steps that end in the page's own handlers, Copy the line, Edit the description, Comment (comments design, "Later") and Link (links design, "The command menu") as `open`. While the issue loads, the subject alone with `loading`; a person who may not change the issue gets no verb. */
export function issueCommands(
  sources: IssueCommandSources,
  handlers: IssueCommandHandlers,
): PageCommands {
  const { issue, project } = sources;
  if (sources.state !== 'ready' || !issue)
    return {
      subject: { key: sources.key, title: null },
      ...(sources.state === 'loading' ? { loading: true as const } : {}),
      verbs: [],
    };
  const key = issue.key;
  const verbs: CommandVerb[] = [];
  if (sources.canUpdate && project && issue.transitions.length > 0 && !sources.moving)
    verbs.push({
      id: 'move',
      label: $localize`Move ${key}:key: to…`,
      synonyms: words($localize`status, transition, workflow, done, close, resolve`),
      icon: 'arrow-right',
      value: { kind: 'status', name: issue.status.name, color: issue.status.color },
      step: () => moveStep(project, issue, handlers),
    });
  if (sources.canUpdate)
    verbs.push({
      id: 'assign',
      label: $localize`Assign ${key}:key: to…`,
      synonyms: words($localize`assignee, owner, person, take, me, unassigned`),
      icon: 'person',
      value: { kind: 'person', person: issue.assignee },
      step: () => assignStep(sources, issue, handlers),
    });
  // As the rail's Sprint row: a choice for an open issue, once the sprints are read; not when its step would offer nothing (an issue in the backlog of a project with no open sprint), nor in a project with sprints off (sprints switch design).
  const sprints = sources.sprints;
  if (
    sources.canUpdate &&
    !sources.idea &&
    sources.project?.sprints !== false &&
    sprints &&
    issue.resolvedAt === null &&
    (issue.sprint !== null || sprints.sprints.length > 0)
  )
    verbs.push({
      id: 'sprint',
      label: $localize`Add ${key}:key: to a sprint…`,
      synonyms: words($localize`sprint, plan, backlog`),
      icon: 'sprint',
      value: { kind: 'text', text: issue.sprint?.name ?? $localize`Backlog` },
      step: () => sprintStep(sources, issue, sprints, handlers),
    });
  // As the rail's Release row (release planning design, "The command menu"): an issue in a planned release or in none, once the planned releases are read; the verb id is not `release`, which is Nothing to answer.
  const where = sources.where;
  if (
    sources.canUpdate &&
    !sources.idea &&
    where &&
    handlers.setRelease &&
    issue.type.level !== 'epic' &&
    (where.release === null || where.release.state === 'planned') &&
    where.planned.some((one) => one.name !== where.release?.name || where.release.byFact)
  )
    verbs.push({
      id: 'add-to-release',
      label: $localize`Add ${key}:key: to a release…`,
      synonyms: words($localize`release, version, ship, plan`),
      icon: 'release',
      value: { kind: 'text', text: where.release?.name ?? $localize`None` },
      step: () => releaseStep(sources, issue, where, handlers),
    });
  // As the rail's Parent row (epics design): a standard issue, once the epics are read; the page's toast says the change, with its Undo.
  const epics = sources.epics;
  if (sources.canUpdate && !sources.idea && epics && issue.type.level === 'standard')
    verbs.push({
      id: 'parent',
      label: $localize`Parent…`,
      synonyms: words($localize`epic, parent`),
      icon: 'issues',
      value: issue.parent
        ? { kind: 'epic', epic: issue.parent }
        : { kind: 'text', text: $localize`None` },
      step: () => parentStep(sources, issue, epics, handlers),
    });
  // As the rail's Colour row (epics design): an epic, for whoever administers the project.
  const color = issue.type.level === 'epic' ? issue.epicColor : null;
  if (sources.canUpdate && !sources.idea && project?.role === 'Admin' && color)
    verbs.push({
      id: 'colour',
      label: $localize`Colour…`,
      synonyms: words($localize`colour, color, epic, tag`),
      icon: 'issues',
      value: { kind: 'epic', epic: colourSwatch(key, color) },
      step: () => colourStep(issue, color, handlers),
    });
  // As the header's copy button: for an open issue. Not on an idea, whose header has no such button: the line starts the issue as a card (start_issue and its brief), and an idea is not started from a card (ideas design, MCP).
  if (sources.canUpdate && !sources.idea && issue.status.category !== 'done')
    verbs.push({
      id: 'copy',
      label: $localize`Copy the line for your assistant`,
      synonyms: words($localize`clipboard, link, share, assistant`),
      icon: 'copy',
      open: () => handlers.copy(),
    });
  // A customer's request keeps the words they wrote (Customer Service design).
  if (sources.canUpdate && !sources.editing && !issue.request)
    verbs.push({
      id: 'edit',
      label: $localize`Edit the description`,
      synonyms: words($localize`write, text, description`),
      icon: 'pen',
      keys: 'E',
      open: () => handlers.edit(),
    });
  // As the Activity's "Write a comment": for a person who may comment (who may work), while the composer is closed.
  if (sources.canUpdate && !sources.commenting)
    verbs.push({
      id: 'comment',
      label: $localize`Comment on ${key}:key:`,
      synonyms: words($localize`comment, reply, note, discuss`),
      icon: 'pen',
      open: () => handlers.comment(),
    });
  const postUpdate = sources.postUpdate;
  if (postUpdate)
    verbs.push({
      id: 'post-update',
      label: $localize`Post an update…`,
      synonyms: words($localize`status, health, on track, at risk, off track`),
      icon: 'pen',
      open: () => postUpdate(),
    });
  // As the section's "Link an issue" and L: for a person who may link (who may work), while the picker is closed.
  if (sources.canUpdate && !sources.linking)
    verbs.push({
      id: 'link',
      label: $localize`Link ${key}:key: to an issue…`,
      synonyms: words($localize`blocks, blocked, duplicate, relates, dependency`),
      icon: 'link',
      keys: 'L',
      open: () => handlers.link(),
    });
  // Follow or Stop following (For you design, "Following"), for anyone who reads the issue, once its follow line is drawn.
  const follow = handlers.follow;
  if (sources.state === 'ready' && typeof sources.following === 'boolean' && follow)
    verbs.push({
      id: 'follow',
      label: sources.following
        ? $localize`Stop following ${key}:key:`
        : $localize`Follow ${key}:key:`,
      synonyms: words($localize`follow, watch, unfollow, mute, notifications`),
      icon: 'eye',
      keys: 'F',
      open: () => follow(),
    });
  // Nothing to answer (For you design, "Keyboard"), only where a mention of the person waits.
  const release = handlers.release;
  if (sources.state === 'ready' && sources.waiting && release)
    verbs.push({
      id: 'release',
      label: releaseWords.command(key),
      synonyms: words($localize`release, mention, answered, done, nothing`),
      icon: 'check',
      keys: 'X',
      open: () => release(),
    });
  // Delete, for whoever administers the project (spec section 9): typed only, as a destructive row never shows in the empty list; it opens the app's confirm dialog. The menu is its only place until a visible one is approved.
  if (sources.canUpdate && project?.role === 'Admin')
    verbs.push({
      id: 'delete',
      label: $localize`Delete ${key}:key:…`,
      synonyms: [],
      icon: 'close',
      typedOnly: {
        phrases: [
          $localize`Delete ${key}:key:`,
          ...words($localize`delete issue, delete the issue, remove issue`),
        ],
      },
      open: () => handlers.remove(),
    });
  return { subject: { key, title: issue.title }, verbs };
}

/** Move: the allowed targets in `orderTargets`' order, named by their status with the transition's name as the sub when it differs; the rest locked, so the person sees why they are missing. A target with resolutions asks for one in a step of its own, with nothing preselected (as the move panel asks). */
function moveStep(
  project: ProjectDetail,
  issue: Issue,
  handlers: IssueCommandHandlers,
): CommandStep {
  const key = issue.key;
  const from = issue.status.name;
  const targets = orderTargets(project, issue);
  const glyph = (status: Status) =>
    ({ kind: 'status', name: status.name, color: status.color }) as const;
  const allowed = targets.allowed.map(({ status, transition, direction }): CommandOption => {
    const sub = transition.name !== status.name ? { sub: transition.name } : {};
    const base = { id: status.id, label: status.name, ...sub, glyph: glyph(status) };
    if (status.resolutions.length > 0)
      return {
        ...base,
        meta: $localize`Asks for a resolution`,
        next: () => resolutionStep(key, status, handlers),
      };
    return {
      ...base,
      ...(direction === 'back' ? { meta: $localize`Back a step` } : {}),
      commit: () => handlers.move(status, {}),
      said: $localize`Moved ${key}:key: to ${status.name}:status:.`,
    };
  });
  const locked = targets.locked.map((status): CommandOption => ({
    id: status.id,
    label: status.name,
    glyph: glyph(status),
    locked: $localize`not allowed from ${from}:status:`,
  }));
  return {
    crumb: $localize`Move ${key}:key: to`,
    placeholder: $localize`Pick a status`,
    scope: $localize`Now ${from}:status:`,
    groups: [
      { label: $localize`From ${from}:status:, the workflow allows`, options: allowed },
      ...(locked.length ? [{ label: $localize`Not from ${from}:status:`, options: locked }] : []),
    ],
    preselect: targets.preselect,
    nothingSelected: $localize`Pick a status.`,
  };
}

/** The resolution of a move to a status that asks for one: its resolutions in their configured order, nothing preselected. Its crumb is the status alone; the menu joins the crumbs. */
function resolutionStep(key: string, status: Status, handlers: IssueCommandHandlers): CommandStep {
  return {
    crumb: status.name,
    placeholder: $localize`Pick a resolution`,
    scope: $localize`${status.name}:status: asks how it ended`,
    groups: [
      {
        label: $localize`Resolutions of ${status.name}:status:`,
        options: status.resolutions.map((resolution, at) => ({
          id: `${status.id}-${at}`,
          label: resolution,
          commit: () => handlers.move(status, { resolution }),
          said: $localize`Moved ${key}:key: to ${status.name}:status:, ${resolution}:resolution:.`,
        })),
      },
    ],
    preselect: null,
    nothingSelected: $localize`Choose a resolution.`,
  };
}

/** Assign, with the rail's words: Unassigned first when someone is assigned, then you, then the others as the server lists them; the assignee left out and named in the scope. You are preselected when you are not the assignee (the menu clears it when Assign was row 1 of an empty query). */
function assignStep(
  sources: IssueCommandSources,
  issue: Issue,
  handlers: IssueCommandHandlers,
): CommandStep {
  const key = issue.key;
  const assignee = issue.assignee;
  const me = sources.people.find((person) => person.id === sources.me);
  const others = sources.people.filter(
    (person) => person.id !== sources.me && person.id !== assignee?.id,
  );
  const person = (each: PersonRef, label: string, said: string): CommandOption => ({
    id: each.id,
    label,
    glyph: { kind: 'person', person: each },
    commit: () => handlers.pick({ assigneeId: each.id }),
    said,
  });
  const options: CommandOption[] = [
    ...(assignee
      ? [
          {
            id: 'unassigned',
            label: $localize`Unassigned`,
            glyph: { kind: 'person', person: null },
            commit: () => handlers.pick({ assigneeId: null }),
            said: $localize`${key}:key: is unassigned.`,
          } satisfies CommandOption,
        ]
      : []),
    ...(me && me.id !== assignee?.id
      ? [person(me, $localize`${me.name}:name: (you)`, $localize`Assigned ${key}:key: to you.`)]
      : []),
    ...others.map((each) =>
      person(
        each,
        each.name,
        $localize`Assigned ${key}:key: to ${each.name.replace(/\.$/, '')}:name:.`,
      ),
    ),
  ];
  const project = sources.project?.name ?? '';
  return {
    crumb: $localize`Assign ${key}:key: to`,
    placeholder: $localize`Find a person`,
    scope: assignee ? $localize`Now ${assignee.name}:name:` : $localize`Now unassigned`,
    groups: [{ label: $localize`People who can read ${project}:project:`, options }],
    preselect: me && me.id !== assignee?.id ? me.id : null,
    nothingSelected: $localize`Pick a person.`,
  };
}

/** Add to a sprint, in the rail's order: Backlog first when the issue is in a sprint, then the open sprints but its own, the running one with "· active"; each with its number and its days as the sprint card says them. Nothing preselected: by position it would put the issue in whichever sprint came first. */
function sprintStep(
  sources: IssueCommandSources,
  issue: Issue,
  list: SprintList,
  handlers: IssueCommandHandlers,
): CommandStep {
  const key = issue.key;
  const own = issue.sprint?.number ?? null;
  const options: CommandOption[] = [
    ...(own !== null
      ? [
          {
            id: 'backlog',
            label: $localize`Backlog`,
            glyph: { kind: 'icon', name: 'backlog' },
            commit: () => handlers.plan(null),
            said: $localize`Moved ${key}:key: to the backlog.`,
          } satisfies CommandOption,
        ]
      : []),
    ...list.sprints
      .filter((sprint) => sprint.number !== own)
      .map((sprint): CommandOption => {
        const active = sprint.state === 'active';
        const days: Pick<CommandOption, 'meta' | 'daysLeft'> = !active
          ? { meta: $localize`Begins on ${formatDay(sprint.startDate)}:day:` }
          : list.today === sprint.endDate
            ? { meta: $localize`Last day` }
            : { daysLeft: daysLeft(list.today, sprint.endDate) };
        // "Sprint 3" as the sub of a sprint named "Sprint 3" says it twice, so the sub is for a sprint with a name of its own.
        const number = $localize`Sprint ${sprint.number}:number:`;
        return {
          id: `sprint-${sprint.number}`,
          label: sprintPlace(sprint.name, active),
          ...(sprint.name !== number ? { sub: number } : {}),
          glyph: { kind: 'icon', name: 'sprint' },
          ...days,
          commit: () => handlers.plan(sprint.number),
          said: $localize`Added ${key}:key: to ${sprint.name}:sprint:.`,
        };
      }),
  ];
  const project = sources.project?.name ?? '';
  return {
    crumb: $localize`Add ${key}:key: to a sprint`,
    placeholder: $localize`Pick a sprint`,
    scope: issue.sprint
      ? $localize`Now in ${issue.sprint.name}:sprint:`
      : $localize`Now in the backlog`,
    groups: [{ label: $localize`Sprints in ${project}:project:`, options }],
    preselect: null,
    nothingSelected: $localize`Pick a sprint.`,
  };
}

/** Add to a release: the other planned releases (the next one too while the issue is in it only by fact), the next one first ("next · target Fri 11 Dec", "no target yet"), then No release while it is in one ("stays out until someone plans it"). Nothing preselected. */
function releaseStep(
  sources: IssueCommandSources,
  issue: Issue,
  where: CodeIssueEnvironments,
  handlers: IssueCommandHandlers,
): CommandStep {
  const key = issue.key;
  const own = where.release?.name ?? null;
  // In the next release by fact, that release is offered too: planning it there is a change (release planning design).
  const pinned = where.release?.byFact ? null : own;
  const target = (iso: string | null) =>
    iso === null ? $localize`no target yet` : $localize`target ${formatDay(iso)}:day:`;
  const options: CommandOption[] = where.planned
    .filter((one) => one.name !== pinned)
    .map((one) => ({
      id: `release-${one.name}`,
      label: one.name,
      glyph: { kind: 'icon', name: 'release' },
      meta: one.next ? $localize`next · ${target(one.target)}:target:` : target(one.target),
      commit: () => handlers.setRelease!(one.name),
      said: $localize`Added ${key}:key: to ${one.name}:release:.`,
    }));
  if (own !== null)
    options.push({
      id: 'release-none',
      label: $localize`No release`,
      glyph: { kind: 'icon', name: 'close' },
      meta: $localize`stays out until someone plans it`,
      commit: () => handlers.setRelease!(null),
      said: $localize`${key}:key: is in no release now.`,
    });
  const project = sources.project?.name ?? '';
  return {
    crumb: $localize`Add ${key}:key: to a release`,
    placeholder: $localize`Pick a release`,
    scope: own ? $localize`Now in ${own}:release:` : $localize`Now in no release`,
    groups: [{ label: $localize`Releases in ${project}:project:`, options }],
    preselect: null,
    nothingSelected: $localize`Pick a release.`,
  };
}

/** Parent…, with the Parent row's choices: No epic first when the issue has one, then the project's epics but its own, each its tag and its key; nothing preselected. */
function parentStep(
  sources: IssueCommandSources,
  issue: Issue,
  epics: readonly EpicRef[],
  handlers: IssueCommandHandlers,
): CommandStep {
  const own = issue.parent;
  const options: CommandOption[] = [
    ...(own
      ? [
          {
            id: 'no-epic',
            label: $localize`No epic`,
            glyph: { kind: 'icon', name: 'close' },
            commit: () => handlers.parent(null),
          } satisfies CommandOption,
        ]
      : []),
    ...epics
      .filter((epic) => epic.key !== own?.key)
      .map((epic): CommandOption => ({
        id: `epic-${epic.key}`,
        label: epic.title,
        meta: epic.key,
        glyph: { kind: 'epic', epic: { key: epic.key, title: epic.title, color: epic.color } },
        commit: () => handlers.parent(epic.key),
      })),
  ];
  const project = sources.project?.name ?? '';
  return {
    crumb: $localize`Parent of ${issue.key}:key:`,
    placeholder: $localize`Find an epic`,
    scope: own ? $localize`Now in ${own.title}:epic:` : $localize`Now in no epic`,
    groups: [{ label: $localize`Only epics of ${project}:project: can be parents.`, options }],
    preselect: null,
    nothingSelected: $localize`Pick an epic.`,
  };
}

/** Colour…, with the Colour row's choices: the five but the epic's own, each its glyph on its tint and its name, in their order; nothing preselected. Saved by the rail's save, with the version. */
function colourStep(issue: Issue, own: EpicColor, handlers: IssueCommandHandlers): CommandStep {
  const key = issue.key;
  return {
    crumb: $localize`Colour of ${key}:key:`,
    placeholder: $localize`Pick a colour`,
    scope: $localize`Now ${COLOUR_NAMES[own]}:colour:`,
    groups: [
      {
        label: $localize`Colours`,
        options: COLOURS.filter((color) => color !== own).map((color): CommandOption => ({
          id: `colour-${color}`,
          label: COLOUR_NAMES[color],
          glyph: { kind: 'epic', epic: colourSwatch(key, color) },
          commit: () => handlers.pick({ epicColor: color }),
          said: $localize`Changed the colour of ${key}:key: to ${COLOUR_NAMES[color]}:colour:.`,
        })),
      },
    ],
    preselect: null,
    nothingSelected: $localize`Pick a colour.`,
  };
}
