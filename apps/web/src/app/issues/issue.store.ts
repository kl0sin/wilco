import { Injectable, PendingTasks, inject, signal } from '@angular/core';
import {
  activityPageSchema,
  commentSchema,
  deletedIssueSchema,
  issueLinkSchema,
  issueLinksSchema,
  issueSchema,
  linkAsSchema,
  orderPlacedSchema,
  placedIssuesSchema,
  projectDetailSchema,
  projectListSchema,
  projectPeopleSchema,
  sprintListSchema,
  undoneSchema,
  type ActivityItem,
  type ActivityPage,
  type ActivityShow,
  type ChildCounts,
  type Comment,
  type CreateIssue,
  type Deletion,
  type Follow,
  type FollowBody,
  type EpicRef,
  type Issue,
  type IssueLink,
  type LinkAs,
  type PersonRef,
  type ProjectDetail,
  type ProjectListItem,
  type SprintList,
  type UpdateIssue,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';
import { DeletedIssues, type DeletedOutcome } from '../api/deleted-issues';
import { trackPending } from '../api/pending';
import { FilterChoices } from './filter-choices';
import { LINK_ORDER } from './link-order';
import { orderRefusal, sprintsOffSaid, undoReason, type UndoReason } from './placement';
import { ForYouClient } from '../session/for-you.client';
import { mayWork } from '../session/project-role';
import { SessionStore } from '../session/session.store';

/** `deleted`: the issue was deleted and the person is an Admin of its project, who reads it read-only (deleted issues design); never `ready`, so nothing keyed on `ready` (Recent, the command menu's verbs, the L key, a comment's landing, the editors) runs on it. */
type State = 'loading' | 'ready' | 'missing' | 'failed' | 'deleted';

/** Why a save was refused. `forbidden`: the caller's role in the project no longer lets them change issues (the project was read again). `archived`: the project was archived meanwhile, so it is read-only (the project was read again, plan M7 decision 17). `dropped`: never sent (queued behind a failure) or answered for an issue no longer shown; it has no sentence. */
export type SaveReason = 'conflict' | 'gone' | 'forbidden' | 'archived' | 'not_saved' | 'dropped';
/** `invalid`: the server refused custom values (plan M7 decisions 21, 22), by field id, each with its code word (`required`, `invalid_value`, or `unknown` when the field is no longer set here: the project and the issue were read again). `said`: the server's sentence for a project that turned sprints off meanwhile (`sprintsOffSaid`), shown in place of the page's own. */
export type SaveOutcome =
  | { ok: true }
  | { ok: false; reason: SaveReason; said?: string }
  | { ok: false; reason: 'invalid'; fields: Readonly<Record<string, string>> };

/** A parent change (epics design, "The web: the Parent row"): `move` is the request an Undo names, absent when the order wrote nothing; `epic`, the key of the epic picked when it was deleted or is no longer an epic. */
export type ParentOutcome =
  | { ok: true; move?: string }
  | Exclude<SaveOutcome, { ok: true }>
  | { ok: false; reason: 'gone'; epic: string };
/** An Undo of a parent change; `epic` is the server's sentence naming the epic that is gone. */
export type ParentUndoOutcome =
  { ok: true } | { ok: false; reason: UndoReason | 'dropped'; epic?: string };

const SAVED: SaveOutcome = { ok: true };
const UNDO_DROPPED: ParentUndoOutcome = { ok: false, reason: 'dropped' };
const DROPPED: SaveOutcome = { ok: false, reason: 'dropped' };
/** The refusals after which the issue is read again, so the page shows it as it is now, and what the page is told. */
const RELOAD_ON: Readonly<Record<string, SaveReason>> = {
  version_conflict: 'conflict',
  transition_not_allowed: 'gone',
};

/** Why a comment call was refused (comments plan Task 3.4). `deleted`: an edit met a comment deleted meanwhile. `id_conflict`: the add's id already holds another text. `gone`: the comment or its issue is no longer there for this person. `too_large`: the body was over the server's size limit (413, plan decision 23). `dropped`: answered for an issue no longer shown. */
export type CommentReason =
  | 'conflict'
  | 'deleted'
  | 'id_conflict'
  | 'gone'
  | 'forbidden'
  | 'archived'
  | 'too_large'
  | 'reply_mentions'
  | 'not_a_request'
  | 'not_saved'
  | 'dropped';
/** `comment`: the comment as the server answered it (null for a delete). */
export type CommentOutcome =
  { ok: true; comment: Comment | null } | { ok: false; reason: CommentReason };
/** Why a link was refused (links design, "Architecture in the web app"): `already_linked` with the pair's wording from this issue, `link_loop` with the chain of keys it would close, `not_found` for an issue missing or hidden alike, `failed` for a network failure or any other answer, `dropped` for an answer about an issue no longer shown (no sentence). */
export type LinkRefusal =
  | { ok: false; reason: 'already_linked'; as: LinkAs }
  | { ok: false; reason: 'link_loop'; path: string[] }
  | {
      ok: false;
      reason: 'link_loop_unchecked' | 'not_found' | 'forbidden' | 'archived' | 'failed' | 'dropped';
    };
export type LinkOutcome = { ok: true; link: IssueLink } | LinkRefusal;
/** `link_replaced`: the pair was linked again meanwhile, `link` the live link put in place of the row. */
export type UnlinkOutcome =
  | { ok: true }
  | { ok: false; reason: 'link_replaced'; link: IssueLink }
  | { ok: false; reason: 'link_not_found' | 'forbidden' | 'archived' | 'failed' | 'dropped' };

const LINK_DROPPED = { ok: false, reason: 'dropped' } as const;
/** Runs a change of the links list: at once, or inside the page's reorder motion, so a row that leaves or returns does it as a restored deleted issue's row does (deleted issues design, open question 9). */
export type Slide = (change: () => void) => Promise<void>;
const AT_ONCE: Slide = (change) => {
  change();
  return Promise.resolve();
};
/** A key's project part: "DSP" of "DSP-212". */
const projectOf = (key: string) => key.slice(0, key.lastIndexOf('-'));
/** Where a link stands in the page's order: its group, then open before done (links design, "The groups"). */
const rankOf = (link: IssueLink) =>
  LINK_ORDER.indexOf(link.as) * 2 + (link.issue.status.category === 'done' ? 1 : 0);
/** The links with `link` put where a new link goes (last among the open, or the done, rows of its group), in place of any row of the same other end: one link per pair, so a repeat, a double press or an Undo's answer never makes a second row. A link already shown (a 200 repeat) keeps its place. */
function placed(links: readonly IssueLink[], link: IssueLink): IssueLink[] {
  if (links.some((each) => each.id === link.id))
    return links.map((each) => (each.id === link.id ? link : each));
  const rest = links.filter((each) => each.issue.id !== link.issue.id);
  const at = rest.findIndex((each) => rankOf(each) > rankOf(link));
  return at < 0 ? [...rest, link] : [...rest.slice(0, at), link, ...rest.slice(at)];
}
/** `path` of a `link_loop` refusal, or null when it is not a list of keys. */
const loopPath = (path: unknown): string[] | null =>
  Array.isArray(path) && path.every((key) => typeof key === 'string') ? path : null;

/** An entry of the stream as the store keeps it: `gone` marks a comment that is no longer there (its body already blanked) whose row an open edit still holds. */
export type StreamItem = ActivityItem & { gone?: true };
type CommentItem = Extract<StreamItem, { type: 'comment' }>;

const COMMENT_DROPPED: CommentOutcome = { ok: false, reason: 'dropped' };
const COMMENT_REASONS: Readonly<Record<string, CommentReason>> = {
  version_conflict: 'conflict',
  comment_deleted: 'deleted',
  id_conflict: 'id_conflict',
  comment_not_found: 'gone',
  issue_not_found: 'gone',
  forbidden: 'forbidden',
  project_archived: 'archived',
  // An edit of a reply to the customer that adds a mention (Customer Service design: a reply mentions nobody).
  reply_mentions: 'reply_mentions',
  // A reply to a request that no longer takes one (its Customer Service switched off, or its company's access taken, while it was written).
  not_a_request: 'not_a_request',
};
/** A deleted comment holds no text, whatever an answer sent (comments design "Rendering and safety"). */
const blanked = <T extends Comment>(comment: T): T =>
  comment.deleted && comment.body !== '' ? { ...comment, body: '' } : comment;
/** One comment as the store keeps it. */
const oneComment: Parser<Comment> = {
  safeParse(value) {
    const parsed = commentSchema.safeParse(value);
    return parsed.success ? { success: true, data: blanked(parsed.data) } : { success: false };
  },
};

/** Where an answer of the stream stands against the list: an entry is a comment by its id, a change by its request and time. */
const entryKey = (item: ActivityItem) =>
  item.type === 'comment' ? `comment ${item.id}` : `change ${item.requestId} ${item.occurredAt}`;

/** A page of the stream as the store keeps it: a deleted comment holds no text, whatever the answer sent (comments design "Rendering and safety"), so no body of one is ever in the page's state. */
const streamPage: Parser<ActivityPage> = {
  safeParse(value) {
    const parsed = activityPageSchema.safeParse(value);
    if (!parsed.success) return { success: false };
    const items = parsed.data.items.map((item) => (item.type === 'comment' ? blanked(item) : item));
    return { success: true, data: { ...parsed.data, items } };
  },
};

/** One issue with its project and its stream of comments and changes; provided by the page. Requests run as pending tasks, so `whenStable()` waits for them. */
@Injectable()
export class IssueStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly forYou = inject(ForYouClient);
  /** The last key this holder told For you it showed: a save, a quiet read or a Try again of the same issue is not a new open, a walk to another key is (For you plan call 2). */
  private stamped: string | null = null;
  readonly issue = signal<Issue | null>(null);
  readonly project = signal<ProjectDetail | null>(null);
  /** Counts the quiet reads its holder asked for after a change made elsewhere (a pane over the page, issue preview plan call 13): the parts that read for themselves, an epic's issues, read again with it. */
  readonly readsAgain = signal(0);
  /** The stream, newest first, under the filter `listShow` (comments and changes; plan Task 2.2). */
  readonly activity = signal<StreamItem[]>([]);
  readonly activityCursor = signal<string | null>(null);
  /** The filter the person chose; the page sets the remembered one before it loads. While a filter's first page is on its way this is already the new one and the list is still the old one. */
  readonly show = signal<ActivityShow>('everything');
  /** The filter the loaded list and its cursor belong to. */
  private listShow: ActivityShow = 'everything';
  /** Only the first page is loaded (no Show earlier, no link read through): a reload then takes the new first page and its cursor whole. */
  private firstPageOnly = true;
  /** Who an issue can be assigned to: the project's people, as the server answers them (people who can read it, none disabled). */
  readonly people = signal<PersonRef[]>([]);
  /** The project's open sprints, for the Details rail's Sprint row (plan Task 15): read after the page is shown, and only for a person who may plan; null until then, and for everyone else. */
  readonly sprints = signal<SprintList | null>(null);
  /** The project's epics, for the Parent row and the command menu's Parent… (epics design): read after the page, as the sprints are, for a person who may change a standard issue of a project with an epic-level type; empty for everyone else. */
  readonly epicChoices = new FilterChoices();
  readonly state = signal<State>('loading');
  /** Who deleted the issue shown and when, and whether it can be restored now: set only in the `deleted` state. */
  readonly deletion = signal<{ deleted: Deletion; restorable: boolean } | null>(null);
  private readonly deletedIssues = inject(DeletedIssues);
  private key = '';
  /** Counts loads: an answer that arrives after the next load began is for an issue no longer shown. */
  private run = 0;
  /** A page of earlier entries is on its way: one at a time, and the page says so. */
  readonly loadingMore = signal(false);
  /** Counts the reads that put a first page in place of the list (a reload, a filter change, a link read through): an answer asked before a later one began belongs to a list no longer shown. */
  private activityLoads = 0;
  /** The last issue the server sent: what a failure puts back, and whose version the next change sends. */
  private confirmed: Issue | null = null;
  /** Changes are sent one after another; a failure or a load raises the generation, which drops the ones still waiting. */
  private queue: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private waiting = 0;
  /** The comment an edit is open on: its row stays in the list, deleted or gone, until the edit closes (`holdComment(null)`). */
  private held: string | null = null;
  /** Counts the times a reload found that the comment being edited is no longer there (its row is kept, marked gone): the page says so. */
  readonly lostHeld = signal(0);
  /** The issue's live links in the page's order, read with the page (links design, "Loading and failures") and patched from the answers of the page's own link commands. */
  readonly links = signal<IssueLink[]>([]);
  /** The projects the person sees (plan decision 12: `ProjectsStore` is another feature's), for the picker's marks and each cross-project row's Remove; null until read, and after a failed read. */
  readonly projects = signal<ProjectListItem[] | null>(null);
  /** Whether the person follows the issue and why (For you design, "Following"), read with the page; null until read and after a failed read, which draws no follow line and never fails the issue. */
  readonly follow = signal<Follow | null>(null);
  /** The ids of rows an Undo showed back, inert until its answer. */
  readonly pending = signal<ReadonlySet<string>>(new Set());
  /** Every write on its way (a save, an order, an Undo, a link or a comment call, each with the reads that follow it), until it has its answer, failures included (issue preview design, call 29). */
  private readonly writes = new Set<Promise<unknown>>();
  /** Counts the writes begun: a live read during which one began and ended (a comment call patches Activity from its answer) paints nothing. */
  private begun = 0;
  /** The page's load on its way, which a live read waits for. */
  private loading: Promise<void> | null = null;
  /** Told every issue the server confirmed for a write (a save, an order, an Undo) or a read again after one, with the issue as answered, even when another key has been loaded since: a frame patches its view's row from it (issue preview plan, task 2a.1). Never told by a first load. */
  onConfirmed: ((issue: Issue) => void) | null = null;

  /** A write is on its way. */
  busy(): boolean {
    return this.writes.size > 0;
  }

  /** Resolves once every write started so far, and any started meanwhile, has its answer. No time limit of its own: a hung request ends at the API client's timeout, as not saved. */
  async drain(): Promise<void> {
    while (this.writes.size > 0) await Promise.allSettled([...this.writes]);
  }

  /** A write run as a pending task and kept until its answer. */
  private trackWrite<T>(write: () => Promise<T>): Promise<T> {
    return this.track(trackPending(this.tasks, write));
  }

  private track<T>(write: Promise<T>): Promise<T> {
    this.begun++;
    this.writes.add(write);
    const done = () => this.writes.delete(write);
    write.then(done, done);
    return write;
  }

  /** `quiet`: the page shown stays until the answers are in (a restore, and its Undo, turn a deleted page into the live one and back), instead of the skeleton. */
  load(key: string, quiet = false): Promise<void> {
    const run = ++this.run;
    // Counted from the start: a write begun during the issue's read may answer after the other reads left.
    const { begun } = this;
    // A quiet read of the issue shown keeps the save queue and what the server confirmed, so a save begun meanwhile is sent (review P1).
    const same = quiet && key === this.key;
    this.key = key;
    this.loadingMore.set(false);
    this.generation++;
    if (!same) {
      this.queue = Promise.resolve();
      this.confirmed = null;
    }
    this.waiting = 0;
    this.activityLoads++;
    this.pending.set(new Set());
    if (!quiet) {
      this.issue.set(null);
      this.project.set(null);
      this.deletion.set(null);
      this.activity.set([]);
      this.activityCursor.set(null);
      this.people.set([]);
      this.sprints.set(null);
      this.links.set([]);
      this.projects.set(null);
      this.follow.set(null);
    }
    this.held = null;
    if (!quiet) this.state.set('loading');
    const loading = trackPending(this.tasks, async () => {
      const path = `/issues/${encodeURIComponent(key)}`;
      const issue = await this.api.get(path, issueSchema);
      if (this.run !== run) return;
      if (!issue.ok) {
        if (issue.status === 404) await this.findProjectOf(key, run);
        if (this.run !== run) return;
        if (issue.status !== 404) this.state.set('failed');
        // Only an Admin of the project asks whether the issue was deleted; everyone else's page and requests are those of a key never used.
        else if (this.project()?.role === 'Admin') await this.readDeleted(path, run);
        else this.show404();
        return;
      }
      this.deletion.set(null);
      const projectPath = `/projects/${encodeURIComponent(issue.data.projectKey)}`;
      const show = this.show();
      const [project, activity, people, links, follow] = await Promise.all([
        this.api.get(projectPath, projectDetailSchema),
        this.api.get(this.activityPath(show), streamPage),
        this.api.get(`${projectPath}/people`, projectPeopleSchema),
        this.api.get(`${path}/links`, issueLinksSchema),
        this.forYou.readFollow(key),
      ]);
      // Another load began meanwhile: its answer wins.
      if (this.run !== run) return;
      if (!project.ok || !activity.ok || !links.ok) {
        this.state.set('failed');
        return;
      }
      // A write began while this read quietly (a save, a link, a comment): these answers left before its answer, which shows it already, and a link or a comment changes no version, so they would paint over it (review P1, P2).
      const fresh = !quiet || this.begun === begun;
      if (fresh) {
        this.confirmed = issue.data;
        this.issue.set(issue.data);
      }
      this.project.set(project.data);
      if (fresh) {
        this.placeActivity(show, activity.data, true);
        this.links.set(links.data.items);
      }
      // Without the people the page still works: the assignee menu offers "Unassigned" only.
      this.people.set(people.ok ? people.data : []);
      // Without its answer the page still works, with no follow line.
      this.follow.set(follow.ok ? follow.data : null);
      // A cross-project row's Remove waits for its project's role, so the list is read before the page is drawn (nothing comes in later), and only when a link needs it.
      if (this.reachesElsewhere(links.data.items.map((link) => link.issue.key))) {
        await this.readProjects(run);
        if (this.run !== run) return;
      }
      this.state.set('ready');
      // Opening is reading, once per key; a deleted issue's read-only view never gets here.
      if (this.stamped !== key) {
        this.stamped = key;
        this.forYou.seen(key);
      }
      // A Viewer sees the issue's sprint as text and needs no list; without the list the row stays text too.
      if (!mayWork(project.data)) return;
      const epics =
        issue.data.type.level === 'standard' &&
        project.data.types.some((type) => type.level === 'epic');
      if (epics) this.epicChoices.use(project.data.key);
      await Promise.all([this.readSprints(run), epics ? this.epicChoices.loadEpics() : null]);
    });
    this.loading = loading;
    return loading;
  }

  /** F and the follow line's toggle (For you design, "Following"): the new state shown once the server answered, with the choice that puts the old one back; `failed`, nothing changed; `dropped`, answered for an issue no longer shown. */
  toggleFollow(): Promise<
    { key: string; after: Follow; undo: FollowBody['state'] } | 'failed' | 'dropped'
  > {
    const { run, key } = this;
    const now = this.follow();
    if (now === null) return Promise.resolve('dropped');
    return this.trackWrite(async () => {
      const outcome = await this.forYou.toggleFollow(key, now);
      if (this.run !== run) return 'dropped';
      if (!outcome.ok) return 'failed';
      this.follow.set(outcome.after);
      return { key, after: outcome.after, undo: outcome.undo };
    });
  }

  /** The Undo of a toggle: the old choice put back. */
  putFollowBack(state: FollowBody['state']): Promise<'ok' | 'failed' | 'dropped'> {
    const { run, key } = this;
    return this.trackWrite(async () => {
      const result = await this.forYou.follow(key, state);
      if (this.run !== run) return 'dropped';
      if (!result.ok) return 'failed';
      this.follow.set(result.data);
      return 'ok';
    });
  }

  /** "Nothing to answer" (For you design, "Answered"): releases the mention that waits on the person here; answers the previous release for Undo and the waiting comment it took away; `failed`, nothing changed; `dropped`, nothing waits or the issue is no longer shown. */
  release(): Promise<
    | { key: string; previous: string | null; waiting: { commentId: string; since: string } }
    | 'failed'
    | 'dropped'
  > {
    const { run, key } = this;
    const waiting = this.follow()?.waiting;
    if (!waiting) return Promise.resolve('dropped');
    return this.trackWrite(async () => {
      const result = await this.forYou.release(key);
      if (this.run !== run) return 'dropped';
      if (!result.ok) {
        // The person already answered (an act the page did not tell the store of): nothing waits, and nothing failed.
        if (result.error.code === 'nothing_waits') {
          this.answered();
          return 'dropped';
        }
        return 'failed';
      }
      this.answered();
      return { key, previous: result.data.previous, waiting };
    });
  }

  /** The release's Undo: the previous release written back, and the comment waits again. */
  putReleaseBack(
    previous: string | null,
    waiting: { commentId: string; since: string },
  ): Promise<'ok' | 'failed' | 'dropped'> {
    const { run, key } = this;
    return this.trackWrite(async () => {
      const result = await this.forYou.undoRelease(key, previous);
      if (this.run !== run) return 'dropped';
      if (!result.ok) return 'failed';
      this.follow.update((follow) => follow && { ...follow, waiting });
      return 'ok';
    });
  }

  /** The person acted on the issue (a save, a comment, a release): no mention waits on them here any more (an act answers it, rule (c)). */
  answered(): void {
    this.follow.update((follow) => (follow?.waiting ? { ...follow, waiting: null } : follow));
  }

  /** The deleted issue, for an Admin (`GET /issues/:key/deleted`): its page read-only; a 404 is the missing page, any other failure the failed one (Try again reads both again). */
  private async readDeleted(path: string, run: number): Promise<void> {
    const deleted = await this.api.get(`${path}/deleted`, deletedIssueSchema);
    if (this.run !== run) return;
    if (!deleted.ok) {
      if (deleted.status === 404) this.show404();
      else this.state.set('failed');
      return;
    }
    const { deleted: deletion, restorable, ...issue } = deleted.data;
    this.issue.set(issue);
    this.deletion.set({ deleted: deletion, restorable });
    this.state.set('deleted');
  }

  private show404(): void {
    this.issue.set(null);
    this.deletion.set(null);
    this.state.set('missing');
  }

  /** Restores the deleted issue shown (its banner's Restore): restored, the live page is read in its place, the deleted one shown until then. Refused for the role or an archive, the project is read again, so the banner loses Restore; for a retired status or type the banner says it cannot be restored. `restored` runs once the restore answered, before that read. Never rejects. */
  restore(restored?: () => void): Promise<DeletedOutcome> {
    const { run, key } = this;
    return trackPending(this.tasks, async () => {
      const outcome = await this.deletedIssues.restore(key);
      if (this.run !== run) return outcome;
      if (outcome.ok) {
        restored?.();
        await this.load(key, true);
      } else if (outcome.reason === 'forbidden' || outcome.reason === 'archived')
        await this.reloadProject(run);
      else if (outcome.reason === 'retired')
        this.deletion.update((shown) => shown && { ...shown, restorable: false });
      else if (outcome.reason === 'gone') await this.load(key, true);
      return outcome;
    });
  }

  /** The Undo of a restore: the issue deleted again with no confirm, and its deleted page read in place of the live one. Never rejects. */
  deleteAgain(): Promise<DeletedOutcome> {
    const { run, key } = this;
    return trackPending(this.tasks, async () => {
      const outcome = await this.deletedIssues.deleteAgain(key);
      if (this.run !== run) return outcome;
      if (outcome.ok) await this.load(key, true);
      else if (outcome.reason === 'forbidden' || outcome.reason === 'archived')
        await this.reloadProject(run);
      return outcome;
    });
  }

  private async readSprints(run: number): Promise<void> {
    const key = this.project()?.key;
    // A project with sprints off has none to choose (sprints switch design): the Sprint row and its verb are not drawn.
    if (key === undefined || !this.project()?.sprints) return;
    const sprints = await this.api.get(
      `/projects/${encodeURIComponent(key)}/sprints`,
      sprintListSchema,
    );
    if (this.run === run && sprints.ok) this.sprints.set(sprints.data);
  }

  /** Reads the project list (the page asks the first time the picker opens, when the load did not); a failure leaves what was there. */
  loadProjects(): Promise<void> {
    const { run } = this;
    return trackPending(this.tasks, () => this.readProjects(run));
  }

  private async readProjects(run: number): Promise<void> {
    const projects = await this.api.get('/projects', projectListSchema);
    if (this.run === run && projects.ok) this.projects.set(projects.data);
  }

  /** Whether any of `keys` is in another project than this issue's. */
  private reachesElsewhere(keys: readonly string[]): boolean {
    const own = this.issue()?.projectKey;
    return keys.some((key) => projectOf(key) !== own);
  }

  /** The archived project's name for the refusal's sentence: the page's own when it is archived, or when `otherKey` is in it; else the other end's from the project list; null when the page does not hold it (the sentence then names none). */
  archivedName(otherKey: string): string | null {
    const own = this.project();
    if (own && (own.archivedAt !== null || projectOf(otherKey) === own.key)) return own.name;
    return this.projects()?.find((project) => project.key === projectOf(otherKey))?.name ?? null;
  }

  /** Creates an issue in this issue's project (the New issue dialog a request's "Link a new issue" opens); the page links it afterwards. */
  createIssue(body: CreateIssue & { id: string }): Promise<ApiResult<{ key: string }>> {
    const project = this.project()?.key ?? projectOf(this.key);
    return trackPending(this.tasks, () =>
      this.api.post(`/projects/${encodeURIComponent(project)}/issues`, body, issueSchema),
    );
  }

  /** Links this issue to `key` as `as`, said from this issue. On success the link is put where the order puts it (in place of a row of the same other end, so a 200 repeat leaves one row) and Activity is read again; the issue is not, a link changes no version. Never rejects. */
  addLink(as: LinkAs, key: string): Promise<LinkOutcome> {
    const { run } = this;
    return this.trackWrite(async (): Promise<LinkOutcome> => {
      const result = await this.api.post(
        `/issues/${encodeURIComponent(this.key)}/links`,
        { as, other: key },
        issueLinkSchema,
      );
      if (this.run !== run) return LINK_DROPPED;
      if (result.ok) {
        this.links.update((links) => placed(links, result.data));
        await this.reloadActivity(run);
        return { ok: true, link: result.data };
      }
      const { error } = result;
      switch (error.code) {
        case 'already_linked': {
          const wording = linkAsSchema.safeParse(error['as']);
          return wording.success
            ? { ok: false, reason: 'already_linked', as: wording.data }
            : { ok: false, reason: 'failed' };
        }
        case 'link_loop': {
          const path = loopPath(error['path']);
          return path ? { ok: false, reason: 'link_loop', path } : { ok: false, reason: 'failed' };
        }
        case 'link_loop_unchecked':
          return { ok: false, reason: 'link_loop_unchecked' };
        case 'issue_not_found':
          return { ok: false, reason: 'not_found' };
        case 'forbidden':
        case 'project_archived':
          await this.rightsChanged(run, key);
          if (this.run !== run) return LINK_DROPPED;
          return { ok: false, reason: error.code === 'forbidden' ? 'forbidden' : 'archived' };
        default:
          return { ok: false, reason: 'failed' };
      }
    });
  }

  /** Removes a link by its id. On success the row leaves and Activity is read again; `link_replaced` puts the live link in place of the row; `link_not_found` drops the row; this issue gone (404 `issue_not_found`) reads the page again, which then shows it missing, and answers `dropped`. Never rejects. */
  removeLink(link: IssueLink, slide: Slide = AT_ONCE): Promise<UnlinkOutcome> {
    const { run } = this;
    return this.trackWrite(async (): Promise<UnlinkOutcome> => {
      const result = await this.api.delete(
        `/issues/${encodeURIComponent(this.key)}/links/${encodeURIComponent(link.id)}`,
      );
      if (this.run !== run) return LINK_DROPPED;
      if (result.ok) {
        await slide(() =>
          this.links.update((links) => links.filter((each) => each.id !== link.id)),
        );
        await this.reloadActivity(run);
        return { ok: true };
      }
      const { error } = result;
      switch (error.code) {
        case 'link_replaced': {
          const live = issueLinkSchema.safeParse(error['link']);
          if (!live.success) return { ok: false, reason: 'failed' };
          this.links.update((links) => placed(links, live.data));
          return { ok: false, reason: 'link_replaced', link: live.data };
        }
        case 'link_not_found':
          await slide(() =>
            this.links.update((links) => links.filter((each) => each.id !== link.id)),
          );
          return { ok: false, reason: 'link_not_found' };
        case 'issue_not_found':
          await this.load(this.key);
          return LINK_DROPPED;
        case 'forbidden':
        case 'project_archived':
          await this.rightsChanged(run, link.issue.key);
          if (this.run !== run) return LINK_DROPPED;
          return { ok: false, reason: error.code === 'forbidden' ? 'forbidden' : 'archived' };
        default:
          return { ok: false, reason: 'failed' };
      }
    });
  }

  /** The toast's Undo of a remove: `link` (as removed, its old id) is shown back at once where a new link goes, inert in `pending`, then linked again with its wording. The answer's link takes its place; on any refusal, `failed` included, the row leaves (the page offers the same Undo again when it was not saved). Never rejects. */
  undoRemove(link: IssueLink, slide: Slide = AT_ONCE): Promise<LinkOutcome> {
    return this.track(this.putBack(link, slide));
  }

  private async putBack(link: IssueLink, slide: Slide): Promise<LinkOutcome> {
    const { run } = this;
    // The row is back before the request goes, so its answer always lands on it.
    await slide(() => {
      this.links.update((links) => placed(links, link));
      this.pending.update((ids) => new Set([...ids, link.id]));
    });
    const outcome = await this.addLink(link.as, link.issue.key);
    if (this.run !== run) return outcome;
    this.pending.update((ids) => new Set([...ids].filter((id) => id !== link.id)));
    if (!outcome.ok)
      await slide(() => this.links.update((links) => links.filter((each) => each.id !== link.id)));
    return outcome;
  }

  /** After a 403 or an archive: the page's project is read again, so `mayWork` follows, and the project list when the other end is in another project. */
  private async rightsChanged(run: number, otherKey: string): Promise<void> {
    await this.reloadProject(run);
    if (this.run === run && this.reachesElsewhere([otherKey])) await this.readProjects(run);
  }

  /** A missing issue whose key names a project the person sees: the page leads back to that project's issues (issue-c-states frame 04). Any refusal leaves `project` empty, and the page leads to all projects (frame 08). */
  private async findProjectOf(key: string, run: number): Promise<void> {
    const dash = key.lastIndexOf('-');
    if (dash <= 0) return;
    const project = await this.api.get(
      `/projects/${encodeURIComponent(key.slice(0, dash))}`,
      projectDetailSchema,
    );
    // A refusal clears what a quiet load kept: the project it read before (the person may since have lost it) must not decide the next read.
    if (this.run === run) this.project.set(project.ok ? project.data : null);
  }

  /** The stream's address (plan decision 21): `show` only when it is not Everything, then `cursor` or `through`, always in that order. */
  private activityPath(show: ActivityShow, at?: { cursor: string } | { through: string }): string {
    const query = [
      ...(show === 'everything' ? [] : [`show=${show}`]),
      ...(at && 'cursor' in at ? [`cursor=${encodeURIComponent(at.cursor)}`] : []),
      ...(at && 'through' in at ? [`through=${encodeURIComponent(at.through)}`] : []),
    ];
    return `/issues/${encodeURIComponent(this.key)}/activity${query.length ? `?${query.join('&')}` : ''}`;
  }

  /** Puts a first page (or a page read through a link) in place of the list, with its cursor. The row an open edit holds stays (plan decision 27), at its time among the new entries, `gone` when the stream no longer has it. */
  private placeActivity(
    show: ActivityShow,
    page: ActivityPage,
    firstPageOnly: boolean,
    gone = false,
  ): void {
    this.listShow = show;
    this.firstPageOnly = firstPageOnly;
    this.activity.set(this.keepHeld(page.items, gone));
    this.activityCursor.set(page.nextCursor);
  }

  /** The entries with the held row put back when they lack it, so an open edit is never unmounted by a list taking this one's place. */
  private keepHeld(items: StreamItem[], gone = false): StreamItem[] {
    const held = this.heldItem();
    if (!held || items.some((each) => each.type === 'comment' && each.id === held.id)) return items;
    const row: StreamItem = gone ? { ...held, body: '', gone: true } : held;
    const at = items.findIndex((each) => each.occurredAt < row.occurredAt);
    return at < 0 ? [...items, row] : [...items.slice(0, at), row, ...items.slice(at)];
  }

  private heldItem(): CommentItem | undefined {
    return this.activity().find(
      (each): each is CommentItem => each.type === 'comment' && each.id === this.held,
    );
  }

  /** The next page under the current filter; null when dropped (a reload or a filter change crossed it, or nothing was asked), false when it failed. Asks once while a page is on its way, so a second press does not repeat entries. */
  moreActivity(): Promise<boolean | null> {
    const cursor = this.activityCursor();
    if (cursor === null || this.loadingMore()) return Promise.resolve(null);
    const { run, activityLoads, listShow } = this;
    this.loadingMore.set(true);
    return trackPending(this.tasks, async () => {
      try {
        const page = await this.api.get(this.activityPath(listShow, { cursor }), streamPage);
        if (this.run !== run || this.activityLoads !== activityLoads) return null;
        if (!page.ok) return false;
        this.firstPageOnly = false;
        // A row an open edit kept in place arrives again with its page: listed once, where the page puts it.
        const arrived = new Set(page.data.items.map(entryKey));
        this.activity.update((items) => [
          ...items.filter((item) => !arrived.has(entryKey(item))),
          ...page.data.items,
        ]);
        this.activityCursor.set(page.data.nextCursor);
        return true;
      } finally {
        if (this.run === run) this.loadingMore.set(false);
      }
    });
  }

  /** The first page under `show`, the list kept in place until it arrives; false when it failed (the filter goes back), null when a later filter change or link took its place. The filter shows the new choice at once. */
  showActivity(show: ActivityShow): Promise<boolean | null> {
    const before = this.show();
    this.show.set(show);
    const { run } = this;
    const loads = ++this.activityLoads;
    return trackPending(this.tasks, async () => {
      const page = await this.api.get(this.activityPath(show), streamPage);
      if (this.run !== run) return null;
      if (this.activityLoads !== loads) {
        // A reload under this filter already put its first page in place: the choice took.
        return this.show() === show && this.listShow === show ? true : null;
      }
      if (!page.ok) {
        this.show.set(before);
        return false;
      }
      this.activityLoads++;
      this.placeActivity(show, page.data, true);
      return true;
    });
  }

  /** Reads `/activity?through=<id>` (Everything, decision 21) and puts it in place of the list, its cursor with it. `'missing'`: no such comment on this issue (404 `comment_not_found`). `'further'`: the answer (the newest 500) does not hold it. `'failed'`: any other answer; the list, its cursor and the filter stay. On `'loaded'` and `'further'` the filter shows Everything for this visit, not remembered (decision 11). `'dropped'`: a later read took its place, nothing changed. */
  activityThrough(id: string): Promise<'loaded' | 'missing' | 'further' | 'failed' | 'dropped'> {
    const { run } = this;
    const loads = ++this.activityLoads;
    return trackPending(this.tasks, async () => {
      const page = await this.api.get(this.activityPath('everything', { through: id }), streamPage);
      if (this.run !== run || this.activityLoads !== loads) return 'dropped';
      if (!page.ok) return page.error.code === 'comment_not_found' ? 'missing' : 'failed';
      this.activityLoads++;
      this.show.set('everything');
      this.placeActivity('everything', page.data, false);
      return page.data.items.some((item) => item.type === 'comment' && item.id === id)
        ? 'loaded'
        : 'further';
    });
  }

  /** Shows the change at once and saves it after the changes before it, and answers what happened to it. `basedOn`: the version the change was written against when that is older than the issue shown (a description draft kept across a reload), so a change made meanwhile answers as a conflict instead of being overwritten. `early`: a saved change answers when the save does, while the history is still read again (the title closes at once, so a second Enter is not lost). */
  update(
    change: Omit<UpdateIssue, 'version'>,
    basedOn?: number,
    early = false,
  ): Promise<SaveOutcome> {
    this.issue.update((issue) => issue && this.applied(issue, change));
    const path = `/issues/${encodeURIComponent(this.key)}`;
    return this.enqueue(
      (version) => this.api.patch(path, { version: basedOn ?? version, ...change }, issueSchema),
      early,
    );
  }

  /** A move goes only through the transition route, by the target status's id. */
  move(toStatusId: string, extra: { resolution?: string; note?: string }): Promise<SaveOutcome> {
    const target = this.project()?.statuses.find((status) => status.id === toStatusId);
    this.issue.update((issue) =>
      issue && target ? { ...issue, status: target, resolution: extra.resolution ?? null } : issue,
    );
    const path = `/issues/${encodeURIComponent(this.key)}/transition`;
    return this.enqueue((version) =>
      this.api.post(path, { version, toStatusId, ...extra }, issueSchema),
    );
  }

  /** Puts the issue into an open sprint, or the backlog (null), keeping its place in the order (plan decision 35): shown at once, sent after the changes before it, then its history is read again. A refusal the server explains (a sprint that ended, a done issue, a lost right, an archive) reads the issue and the sprints again. A move needs no version (decision 19). */
  plan(sprint: number | null): Promise<SaveOutcome> {
    const named = this.sprints()?.sprints.find((each) => each.number === sprint);
    const shown = sprint === null ? null : { number: sprint, name: named?.name ?? '' };
    this.issue.update((issue) => issue && { ...issue, sprint: shown });
    return this.order({ sprint }, placedIssuesSchema, (placed) => ({
      sprint: placed?.sprint ?? null,
    }));
  }

  /** An issue joined this epic or left it (the epic page's adder and its Undo, epics design): its share moves at once by the issue's status category, as the backlog's group heads move theirs; the next read of the issue corrects it. Nothing for a standard issue. */
  countChild(category: keyof ChildCounts, by: 1 | -1): void {
    const moved = (issue: Issue | null): Issue | null =>
      issue?.children
        ? {
            ...issue,
            children: { ...issue.children, [category]: Math.max(0, issue.children[category] + by) },
          }
        : issue;
    this.issue.update(moved);
    this.confirmed = moved(this.confirmed);
  }

  /** Puts the issue in an epic of its project, or takes it out (null), keeping its place and its sprint (epics design, "The web: the Parent row"): shown at once, sent through the order after the changes before it, then its history is read again; answers the move an Undo names. A refusal reads the issue again, as the Sprint row's does. */
  setParent(key: string | null): Promise<ParentOutcome> {
    const named = this.epicChoices.epics()?.find((epic) => epic.key === key);
    const shown: EpicRef | null | undefined =
      key === null ? null : named && { key: named.key, title: named.title, color: named.color };
    if (shown !== undefined) this.issue.update((issue) => issue && { ...issue, parent: shown });
    return this.order({ parent: key }, orderPlacedSchema, (placed) => ({
      parent: placed?.parent ?? null,
    }));
  }

  /** Undo of a parent change (undo design): `back`, the epic it had, shows at once, then `POST /undo` names the change's own request, read from `written` after it (the queue), so the server puts back exactly what it wrote, or refuses when anything changed since. A change that wrote nothing sends nothing (`unchanged`). A refusal reads the issue again. */
  undoParent(written: Promise<ParentOutcome>, back: EpicRef | null): Promise<ParentUndoOutcome> {
    this.issue.update((issue) => issue && { ...issue, parent: back });
    const { generation, run } = this;
    const step = this.queue.then(async (): Promise<ParentUndoOutcome> => {
      const done = await written;
      if (this.run !== run) return UNDO_DROPPED;
      if (generation !== this.generation || this.confirmed === null || !done.ok) {
        if (this.confirmed) this.issue.set(this.confirmed);
        return UNDO_DROPPED;
      }
      if (done.move === undefined) {
        this.issue.set(this.confirmed);
        return { ok: false, reason: 'unchanged' };
      }
      const result = await this.api.post(
        `/projects/${encodeURIComponent(this.confirmed.projectKey)}/undo`,
        { key: this.confirmed.key, move: done.move },
        undoneSchema,
      );
      if (this.run !== run) return UNDO_DROPPED;
      if (result.ok) {
        const parent = result.data.parent;
        this.confirmed = { ...this.confirmed, parent };
        this.onConfirmed?.(this.confirmed);
        this.issue.update((issue) => issue && { ...issue, parent });
        await this.reloadActivity(run);
        return { ok: true };
      }
      this.generation++;
      const why = undoReason(result);
      if (why.reason === 'forbidden' || why.reason === 'archived') await this.reloadProject(run);
      if (!(await this.refresh(run))) {
        if (this.run !== run) return UNDO_DROPPED;
        this.issue.set(this.confirmed);
      }
      return { ok: false, ...why };
    });
    this.queue = step;
    return this.track(trackPending(this.tasks, () => step));
  }

  /** One `POST /projects/:key/order` on this issue, queued after the changes before it (no version, decision 19): a refusal the server explains (a sprint that ended, an epic that is gone, a done issue, a lost right, an archive) reads the issue and the sprints again. */
  private order<
    A extends { issues: readonly { sprint: Issue['sprint']; parent: EpicRef | null }[] },
  >(
    body: { sprint?: number | null; parent?: string | null },
    parser: Parser<A>,
    keep: (placed: A['issues'][number] | undefined) => Partial<Issue>,
  ): Promise<ParentOutcome> {
    const { generation, run } = this;
    this.waiting++;
    const step = this.queue.then(async (): Promise<ParentOutcome> => {
      try {
        if (generation !== this.generation || this.confirmed === null) return DROPPED;
        const sent = this.confirmed;
        const result = await this.api.post(
          `/projects/${encodeURIComponent(sent.projectKey)}/order`,
          { keys: [sent.key], ...body },
          parser,
        );
        if (result.ok) this.onConfirmed?.({ ...sent, ...keep(result.data.issues[0]) });
        if (this.run !== run) return DROPPED;
        if (result.ok) {
          const placed = keep(result.data.issues[0]);
          this.confirmed = { ...this.confirmed, ...placed };
          this.issue.update((issue) => issue && { ...issue, ...placed });
          await this.reloadActivity(run);
          const move = 'move' in result.data ? result.data.move : null;
          return typeof move === 'string' ? { ok: true, move } : SAVED;
        }
        this.generation++;
        const reason = orderRefusal(result);
        if (reason === 'not_saved') {
          this.issue.set(this.confirmed);
          return { ok: false, reason };
        }
        // Sprints turned off meanwhile: the project read again takes the Sprint row away.
        const said = sprintsOffSaid(result);
        if (reason !== 'gone' || said.said) await this.reloadProject(run);
        await this.readSprints(run);
        if (!(await this.refresh(run))) {
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
        }
        // The epic picked was deleted or is no longer one: said by its key, and the menu's list read again without it.
        const refusedParent = result.status === 422 ? result.error.fields?.['parent'] : undefined;
        if (body.parent && (refusedParent === 'unknown' || refusedParent === 'not_epic')) {
          await this.epicChoices.reloadEpics();
          return { ok: false, reason: 'gone', epic: body.parent };
        }
        return { ok: false, reason, ...said };
      } finally {
        if (this.run === run) this.waiting--;
      }
    });
    this.queue = step;
    return this.track(trackPending(this.tasks, () => step));
  }

  private applied(issue: Issue, change: Omit<UpdateIssue, 'version'>): Issue {
    const { typeId, assigneeId, customValues, ...fields } = change;
    // A key sent as undefined changes nothing, as JSON leaves it out.
    const sent = Object.entries(fields).filter(([, value]) => value !== undefined);
    const next: Issue = { ...issue, ...(Object.fromEntries(sent) as Partial<Issue>) };
    if (typeId !== undefined) {
      next.type = this.project()?.types.find((type) => type.id === typeId) ?? issue.type;
    }
    if (assigneeId !== undefined) {
      next.assignee = this.people().find((candidate) => candidate.id === assigneeId) ?? null;
    }
    if (customValues !== undefined) {
      // A patch of the fields it names: a value sets one, null clears it (decision 21).
      const values = { ...issue.customValues };
      for (const [id, value] of Object.entries(customValues)) {
        if (value === null) delete values[id];
        else values[id] = value;
      }
      next.customValues = values;
    }
    return next;
  }

  private enqueue(
    send: (version: number) => Promise<ApiResult<Issue>>,
    early = false,
  ): Promise<SaveOutcome> {
    const { generation, run } = this;
    this.waiting++;
    let answerSaved = (): void => undefined;
    const answered = new Promise<SaveOutcome>((resolve) => (answerSaved = () => resolve(SAVED)));
    const step = this.queue.then(async (): Promise<SaveOutcome> => {
      try {
        if (generation !== this.generation || this.confirmed === null) return DROPPED;
        const result = await send(this.confirmed.version);
        if (result.ok) this.onConfirmed?.(result.data);
        // The page moved to another issue meanwhile: nothing here is about it.
        if (this.run !== run) return DROPPED;
        if (result.ok) {
          this.confirmed = result.data;
          const answer = result.data;
          if (this.waiting === 1) this.issue.set(answer);
          else this.issue.update((issue) => issue && { ...issue, version: answer.version });
          answerSaved();
          await this.reloadActivity(run);
          return SAVED;
        }
        this.generation++;
        if (result.error.code === 'forbidden' || result.error.code === 'project_archived') {
          // The role was lowered, or the project archived, while the page was open: read the project again, so it takes the controls away.
          await this.reloadProject(run);
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
          return {
            ok: false,
            reason: result.error.code === 'forbidden' ? 'forbidden' : 'archived',
          };
        }
        const refusedValues = customRefusals(result.error);
        if (refusedValues !== null) {
          // A field switched off, retired or no longer for this type: read the project and the issue again, so the rail shows what is set here now.
          if (Object.values(refusedValues).includes('unknown')) {
            await this.reloadProject(run);
            if (await this.refresh(run))
              return { ok: false, reason: 'invalid', fields: refusedValues };
          }
          if (this.run !== run) return DROPPED;
          this.issue.set(this.confirmed);
          return { ok: false, reason: 'invalid', fields: refusedValues };
        }
        const reason = RELOAD_ON[result.error.code];
        if (reason !== undefined && (await this.refresh(run))) return { ok: false, reason };
        if (this.run !== run) return DROPPED;
        this.issue.set(this.confirmed);
        return { ok: false, reason: 'not_saved' };
      } finally {
        if (this.run === run) this.waiting--;
      }
    });
    this.queue = step;
    const done = this.track(trackPending(this.tasks, () => step));
    // `early`: whichever comes first, the saved answer or the whole step (a refusal, a drop).
    return early ? Promise.race([answered, done]) : done;
  }

  /** Adds a comment with the draft's id, so a second send of a lost answer makes no second comment (the server answers that repeat 200 with the stored one). Patches the list from the answer, never re-reads it: the comment replaces an entry with its id, else goes first where the list's filter shows comments (under Changes the page reads Everything, plan decision 12). Never rejects. */
  addComment(
    body: string,
    id: string,
    attachments: readonly string[] = [],
    visibility?: 'public',
  ): Promise<CommentOutcome> {
    const path = `/issues/${encodeURIComponent(this.key)}/comments`;
    // The files the comment carries as rows (attachments design); a picture in its text is bound by its link. A reply to the customer says so; a note says nothing (internal by default).
    const sent = {
      id,
      body,
      ...(attachments.length ? { attachments } : {}),
      ...(visibility ? { visibility } : {}),
    };
    return this.comment(
      () => this.api.post(path, sent, oneComment),
      (comment) => {
        const item: CommentItem = { ...comment, type: 'comment' };
        if (this.activity().some((each) => each.type === 'comment' && each.id === comment.id))
          this.putComment(comment);
        else if (this.listShow !== 'changes') this.activity.update((items) => [item, ...items]);
      },
    );
  }

  /** Saves an edit against the version it was written on. `deleted`: the comment's deleted form is read and put in place (if that read fails, the entry keeps no body and is marked gone); `gone`: the entry is marked gone. Never rejects. */
  editComment(id: string, body: string, version: number): Promise<CommentOutcome> {
    return this.comment(
      () => this.api.patch(`/comments/${encodeURIComponent(id)}`, { body, version }, oneComment),
      (comment) => this.putComment(comment),
      id,
    );
  }

  /** One comment as it is now, put in place of its entry: the comment, `'gone'` (not there for this person, its entry marked gone), or null when the read failed. */
  readComment(id: string): Promise<Comment | 'gone' | null> {
    const { run } = this;
    return trackPending(this.tasks, async () => {
      const result = await this.api.get(`/comments/${encodeURIComponent(id)}`, oneComment);
      if (this.run !== run) return null;
      if (result.ok) {
        this.putComment(result.data);
        return result.data;
      }
      if (COMMENT_REASONS[result.error.code] !== 'gone') return null;
      this.markGone(id);
      return 'gone';
    });
  }

  /** Deletes a comment: its entry becomes the deleted line (by this person, now, until the next read) or, under Comments, leaves the list (plan decision 13), so its text leaves the page at once. Never rejects. */
  deleteComment(id: string): Promise<CommentOutcome> {
    return this.comment(
      () => this.api.delete(`/comments/${encodeURIComponent(id)}`),
      () => {
        const by = this.session.person();
        const deleted = by && {
          at: new Date().toISOString(),
          by: { id: by.id, name: by.name, image: by.image },
          via: 'web' as const,
          clientName: null,
        };
        // Who deleted it is not known without a person: a line naming the wrong one is worse than none.
        if (!deleted) return this.markGone(id);
        const shown = this.activity().find(
          (each): each is CommentItem => each.type === 'comment' && each.id === id,
        );
        if (shown) this.putComment({ ...shown, body: '', deleted });
      },
      id,
    );
  }

  /** Deletes the issue (project Admins): answers as a comment call does, a 404 as `gone`, and after a 403 or an archive the project is read again, so the Delete verb goes. Never rejects. */
  deleteIssue(): Promise<CommentOutcome> {
    return this.comment(
      () => this.api.delete(`/issues/${encodeURIComponent(this.key)}`),
      () => undefined,
    );
  }

  /** The comment an edit is open on (null when it closed): while held, its entry never leaves the list; on release, a gone entry, or a deleted one under Comments, leaves. */
  holdComment(id: string | null): void {
    const released = this.held;
    this.held = id;
    if (released !== null && released !== id) this.settleComment(released);
  }

  /** Runs one comment call (or the issue's delete) outside the issue's save queue: answers dropped for an issue no longer shown, words a refusal, and after a 403 or an archive reads the project again, so `mayWork` follows. */
  private comment<T>(
    send: () => Promise<ApiResult<T>>,
    patch: (data: T) => void,
    id?: string,
  ): Promise<CommentOutcome> {
    const { run } = this;
    return this.trackWrite(async (): Promise<CommentOutcome> => {
      const result = await send();
      if (this.run !== run) return COMMENT_DROPPED;
      if (result.ok) {
        patch(result.data);
        const comment = result.data as Comment | null;
        return { ok: true, comment: comment ?? null };
      }
      const reason: CommentReason =
        result.status === 413 ? 'too_large' : (COMMENT_REASONS[result.error.code] ?? 'not_saved');
      if (reason === 'forbidden' || reason === 'archived') await this.reloadProject(run);
      else if (id !== undefined && reason === 'deleted') {
        this.blankComment(id);
        const read = await this.readComment(id);
        if (read === null && this.run === run) this.markGone(id);
      } else if (id !== undefined && reason === 'gone') this.markGone(id);
      return this.run === run ? { ok: false, reason } : COMMENT_DROPPED;
    });
  }

  /** Puts a comment in place of the entry with its id, if the list holds one. */
  private putComment(comment: Comment): void {
    const kept = blanked(comment);
    this.activity.update((items) =>
      items.map((each) =>
        each.type === 'comment' && each.id === kept.id ? { ...kept, type: 'comment' } : each,
      ),
    );
    this.settleComment(kept.id);
  }

  private blankComment(id: string): void {
    this.activity.update((items) =>
      items.map((each) =>
        each.type === 'comment' && each.id === id ? { ...each, body: '' } : each,
      ),
    );
  }

  /** The comment is no longer there: its entry keeps no body and is marked gone, then leaves unless an edit holds it. */
  private markGone(id: string): void {
    this.activity.update((items) =>
      items.map((each) =>
        each.type === 'comment' && each.id === id ? { ...each, body: '', gone: true } : each,
      ),
    );
    this.settleComment(id);
  }

  /** A gone entry, a deleted one under Comments (whose rows hold no deleted lines), or a live one under Changes (kept there only while it was edited), leaves the list unless an open edit holds it. */
  private settleComment(id: string): void {
    if (this.held === id) return;
    this.activity.update((items) =>
      items.filter(
        (each) =>
          !(
            each.type === 'comment' &&
            each.id === id &&
            ('gone' in each ||
              (each.deleted !== null && this.listShow === 'comments') ||
              // A live comment kept under Changes for an edit (keepHeld): Changes holds none.
              (each.deleted === null && this.listShow === 'changes'))
          ),
      ),
    );
  }

  /** A live read (live updates design, decision 9): once every write here has its answer, the issue, its links and Activity's first page are read again quietly and drawn in one paint, and a read dropped once the issue answered ends then, without waiting for Activity; open editors keep what was typed and earlier entries stay (`reloadActivity`). An issue gone, deleted or out of reach shows what a reload would, and a deleted one that came back is shown again. Answers the issue as it was before and the entries the read brought, for the page's marks; null when nothing was read. `painting` runs just before the answer is drawn, for the page to see where its rows stand then (a FLIP's first look). */
  async live(painting?: () => void): Promise<{ before: Issue; fresh: StreamItem[] } | null> {
    // A nudge during the page's load is read once it answered: the load may have begun before the change.
    for (let first = this.loading; first && this.state() === 'loading'; first = this.loading) {
      await first;
      if (first === this.loading) break;
    }
    await this.drain();
    if (this.state() === 'deleted') {
      await this.load(this.key, true);
      return null;
    }
    const before = this.issue();
    if (this.state() !== 'ready' || !before) return null;
    const { run } = this;
    const seen = new Set(this.activity().map(entryKey));
    return trackPending(this.tasks, async () => {
      const path = `/issues/${encodeURIComponent(this.key)}`;
      // Activity's first page beside the issue, so a change shows in Details and Activity in one paint.
      const activity = this.readActivity();
      const { begun } = this;
      // A write began meanwhile, even one that has ended: these answers may have left before it, and its own read or answer shows it. One that ended meanwhile confirmed a newer version than this answer holds.
      const dropped = (answer: Issue) =>
        this.run !== run ||
        this.busy() ||
        this.begun !== begun ||
        (this.confirmed !== null && answer.version < this.confirmed.version);
      const [issue, links] = await Promise.all([
        this.api.get(path, issueSchema),
        this.api.get(`${path}/links`, issueLinksSchema),
      ]);
      if (this.run !== run) return null;
      if (!issue.ok) {
        if (issue.status === 404) await this.load(this.key, true);
        return null;
      }
      // A dropped read ends here: Activity's answer is left unread and nothing waits for it (minors line 184).
      if (dropped(issue.data)) return null;
      await activity.page;
      if (dropped(issue.data)) return null;
      painting?.();
      this.confirmed = issue.data;
      this.issue.set(issue.data);
      if (links.ok) this.links.set(links.data.items);
      await this.reloadActivity(run, activity);
      if (this.run !== run) return null;
      return { before, fresh: this.activity().filter((item) => !seen.has(entryKey(item))) };
    });
  }

  /** Reads the issue and its history again without leaving the page, so open editors keep what was typed. True when it did. */
  private async refresh(run: number): Promise<boolean> {
    const path = `/issues/${encodeURIComponent(this.key)}`;
    const issue = await this.api.get(path, issueSchema);
    if (this.run !== run || !issue.ok) return false;
    this.confirmed = issue.data;
    this.issue.set(issue.data);
    this.onConfirmed?.(issue.data);
    await this.reloadActivity(run);
    return this.run === run;
  }

  /** Keeps the project it had when the new answer does not come. */
  private async reloadProject(run: number): Promise<void> {
    const key = this.project()?.key;
    if (key === undefined) return;
    const project = await this.api.get(`/projects/${encodeURIComponent(key)}`, projectDetailSchema);
    if (this.run === run && project.ok) this.project.set(project.data);
  }

  /** Asks for Activity's first page under the current filter, with what `reloadActivity` checks its answer against. */
  private readActivity() {
    const show = this.show();
    return {
      show,
      loads: this.activityLoads,
      page: this.api.get(this.activityPath(show), streamPage),
    };
  }

  /** Reads the first page under the current filter again (plan Task 2.2, "States"), or takes `read`, asked for earlier. When the loaded list reaches the new page's oldest entry, the new page replaces the entries from the top down to it and the earlier entries and their cursor stay; when it does not, or only the first page was loaded, the new page and its cursor replace the list. Dropped when a filter change or a link read began meanwhile. */
  private async reloadActivity(run: number, read = this.readActivity()): Promise<void> {
    const { show, loads } = read;
    const page = await read.page;
    if (this.run !== run || this.activityLoads !== loads || !page.ok) return;
    this.activityLoads++;
    const oldest = page.data.items.at(-1);
    const loaded = this.activity();
    const reach =
      oldest && show === this.listShow && !this.firstPageOnly
        ? loaded.findIndex((item) => entryKey(item) === entryKey(oldest))
        : -1;
    if (reach >= 0) {
      this.activity.set(this.keepHeld([...page.data.items, ...loaded.slice(reach + 1)]));
      return;
    }
    const held = this.heldItem();
    if (!held || page.data.items.some((item) => entryKey(item) === entryKey(held))) {
      this.placeActivity(show, page.data, true);
      return;
    }
    // The new first page does not reach the comment being edited (plan Task 3.8): the stream is read down to it instead, so its row stays mounted with what was typed.
    const through = await this.api.get(this.activityPath(show, { through: held.id }), streamPage);
    if (this.run !== run || this.activityLoads !== loads + 1) return;
    if (through.ok) this.placeActivity(show, through.data, false);
    else if (COMMENT_REASONS[through.error.code] === 'gone') {
      this.placeActivity(show, page.data, true, true);
      this.lostHeld.update((lost) => lost + 1);
    }
    // Any other failure leaves the list as it was: the next read shows what arrived.
  }
}

/** The custom values a 422 refused, by field id (`fields` keys `customValues.<id>`), or null when it refused something else. */
function customRefusals(error: {
  code: string;
  fields?: Readonly<Record<string, string>> | undefined;
}): Record<string, string> | null {
  if (error.code !== 'validation_failed' || !error.fields) return null;
  const refused = Object.entries(error.fields).flatMap(([key, code]) =>
    key.startsWith('customValues.') ? [[key.slice('customValues.'.length), code] as const] : [],
  );
  return refused.length ? Object.fromEntries(refused) : null;
}
