import { Injectable, PendingTasks, computed, inject, signal } from '@angular/core';
import {
  ideasBoardSchema,
  issueSchema,
  projectSchema,
  type IdeasBoard,
  type Issue,
  type Project,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { SessionStore } from '../session/session.store';

/** The groups folded closed in this browser (ideas design, "Groups"): option ids or built-in keys. */
export const CLOSED_KEY = 'wilco:ideas:closed';
/** Shipped and Not doing start closed, until the person opens them. */
const CLOSED_AT_FIRST: readonly string[] = ['shipped', 'not_doing'];

function readClosed(): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? 'null');
    if (Array.isArray(stored)) return new Set(stored.filter((key) => typeof key === 'string'));
  } catch {
    // Blocked or unreadable storage: the defaults, for this visit.
  }
  return new Set(CLOSED_AT_FIRST);
}

/** Where the board stands: on its way, read, there is none (404 `ideas_board_not_found`), or the read failed. */
export type BoardState = 'loading' | 'ready' | 'none' | 'failed';

interface Answer {
  /** The person the board was read for: a sign-out hides it at once. */
  personId: string | null;
  board: IdeasBoard | null;
  state: BoardState;
}

/** A row the list was left from by `openIdea`, and the page's scroll then, for Back. */
interface Spot {
  key: string;
  scrollY: number;
}

/** The Ideas board as `GET /ideas` answers it (ideas design, "The board read"): one read per visit of the list, every filter, group and sort then done in the browser. It outlives the page, so Back draws the rows at once and can put the scroll and the focused row back (`focusedKey`). Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class IdeasStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly personId = computed(() => this.session.person()?.id ?? null);
  private readonly answer = signal<Answer>({ personId: null, board: null, state: 'loading' });
  private readonly mine = computed(() => {
    const answer = this.answer();
    return answer.personId === this.personId() ? answer : null;
  });
  readonly board = computed(() => this.mine()?.board ?? null);
  readonly state = computed<BoardState>(() => this.mine()?.state ?? 'loading');
  private readonly spot = signal<(Spot & { personId: string | null }) | null>(null);
  /** The row the list was left from, until Back takes it. */
  readonly focusedKey = computed(() => {
    const spot = this.spot();
    return spot && spot.personId === this.personId() ? spot.key : null;
  });
  private readonly closedKeys = signal(readClosed());
  /** The groups folded closed, kept per browser. */
  readonly closed = this.closedKeys.asReadonly();
  /** How many pages of twelve each group shows beyond its first ("Show more"): kept while Back can come to the list, dropped on any other way in. */
  readonly pages = signal<Readonly<Record<string, number>>>({});
  /** Only the answer to the latest read is kept. */
  private run = 0;

  load(): Promise<void> {
    return trackPending(this.tasks, async () => {
      const run = ++this.run;
      const personId = this.personId();
      const result = await this.api.get('/ideas', ideasBoardSchema);
      if (run !== this.run) return;
      const kept = this.answer().personId === personId ? this.answer().board : null;
      if (result.ok) this.answer.set({ personId, board: result.data, state: 'ready' });
      else if (result.error.code === 'ideas_board_not_found')
        this.answer.set({ personId, board: null, state: 'none' });
      else this.answer.set({ personId, board: kept, state: 'failed' });
    });
  }

  /** "Start the Ideas board": the project from the template, named Ideas with the key IDEA as the design proposes; then the session again (its `ideasBoard` marks the sidebar) and the board. */
  start(): Promise<ApiResult<Project>> {
    return trackPending(this.tasks, async () => {
      const result = await this.api.post(
        '/projects',
        { key: 'IDEA', name: 'Ideas', template: 'ideas' },
        projectSchema,
      );
      if (result.ok) {
        await this.session.refresh();
        await this.load();
      }
      return result;
    });
  }

  /** Opens or closes a group, and keeps it in this browser when it can. */
  fold(key: string, open: boolean): void {
    const closed = new Set(this.closedKeys());
    if (open) closed.delete(key);
    else closed.add(key);
    this.closedKeys.set(closed);
    try {
      localStorage.setItem(CLOSED_KEY, JSON.stringify([...closed]));
    } catch {
      // Not kept: the fold holds for this visit.
    }
  }

  /** Puts an idea in (`POST /projects/IDEA/issues`: the board's one type and first stage, no fields), then reads the board again, the rows kept meanwhile, so the new row is the server's. */
  add(idea: { title: string; description: string }): Promise<ApiResult<Issue>> {
    return trackPending(this.tasks, async () => {
      const key = this.board()?.project.key ?? this.session.ideasBoard()?.key ?? 'IDEA';
      const result = await this.api.post(`/projects/${key}/issues`, idea, issueSchema);
      if (result.ok) await this.load();
      return result;
    });
  }

  /** Notes the row `openIdea` opened from the list and the page's scroll then. */
  leaveFrom(key: string, scrollY: number): void {
    this.spot.set({ key, scrollY, personId: this.personId() });
  }

  /** The row and scroll the list was left from, once: Back puts them back; any other visit drops them. */
  takeSpot(): Spot | null {
    const spot = this.spot();
    this.spot.set(null);
    return spot && spot.personId === this.personId()
      ? { key: spot.key, scrollY: spot.scrollY }
      : null;
  }
}
