import { Injectable, effect, inject } from '@angular/core';
import type { ChildCounts, EpicColor, EpicRef, PersonRef, Priority, Size } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';

interface Said {
  name: string;
  color: string;
  category: string;
}

/** What a row the person saw says of an issue before its read: its title, status and type, and where the view knows them its assignee, priority, size, epic colour, an epic's children by category (the issue list's rows: the share its header draws) and the epic it is under (null: none; the page's crumbs, the key line and Details' Parent row), whether the person may work on it (Send to and the copy line), Send to's status (null for none), how many of its project's fields Details shows for its type and whether its project has an epic-level type (Details' Parent row). What a view does not know is left out, and a row seen again keeps what an earlier view said of it. */
export interface IssueHint {
  title: string;
  status: Said;
  type: { name: string; icon: string };
  assignee?: PersonRef | null;
  priority?: Priority;
  size?: Size | null;
  epicColor?: EpicColor | null;
  children?: ChildCounts | null;
  epic?: EpicRef | null;
  may?: boolean;
  next?: { name: string; color: string } | null;
  fields?: number;
  /** The project has an epic-level type: a standard issue's Details has its Parent row. */
  epics?: boolean;
}

/** The hint is an epic's: its colour says so, or where no row said one (For you names only the type) its type's glyph, which a standard type may wear only when an Admin gave it. */
export const epicHint = ({ epicColor, type }: IssueHint): boolean =>
  epicColor === undefined ? type.icon === 'epic' : epicColor !== null;

/** What a view knows of a row beyond the row itself, from its project: the role, the workflow, the fields and the types. */
export type HintMore = Pick<IssueHint, 'may' | 'next' | 'fields' | 'epics'>;

type Row = Omit<IssueHint, keyof HintMore | 'epic' | 'children'> & {
  key: string;
  parent?: EpicRef | null;
  /** The issue list's rows say it for an epic; other views leave it out. */
  children?: ChildCounts | null | undefined;
};

/** About as many issues as a person opens in a long day; the oldest seen go first. */
const KEPT = 500;

const known = <T extends object>(said: T): Partial<T> =>
  Object.fromEntries(Object.entries(said).filter(([, value]) => value !== undefined)) as Partial<T>;

/** The rows the signed-in person's views drew (the issue list, the backlog, the board, For you), by key, the last 500: the issue's skeleton takes the title's lines, the status row's and the closed Details' words and Details' rows from them, so the page, the pane or the modal does not jump when the issue arrives (minors round 2). Only this sign-in's: signing out does not reload the app, so once the person signs out, or anyone signs in on the tab, every hint is forgotten; a key whose read answered missing drops its own. */
@Injectable({ providedIn: 'root' })
export class IssueHints {
  private readonly session = inject(SessionStore);
  private readonly hints = new Map<string, IssueHint>();
  /** Whose these are (the session's person's id when they were noted). */
  private owner: string | null = null;

  constructor() {
    // A sign-out forgets them at once, not only at the next read.
    effect(() => this.session.person() ?? this.hints.clear());
  }

  /** Keeps what these rows say, and what the view knows beyond them (`more`). */
  note<T extends Row>(rows: Iterable<T>, more?: (row: T) => HintMore): void {
    this.own();
    for (const row of rows) {
      const { key, title, status, type, assignee, priority, size, epicColor, children, parent } =
        row;
      const before = this.hints.get(key);
      const said = known({
        title,
        status,
        type,
        assignee,
        priority,
        size,
        epicColor,
        children,
        epic: parent,
        ...more?.(row),
      });
      const hint = { ...before, ...said } as IssueHint;
      // Send to's status belongs to the status it was worked out from: a view that moves the row on without saying it (For you) leaves none.
      if (before && before.status.name !== status.name && !('next' in said)) delete hint.next;
      this.hints.delete(key);
      this.hints.set(key, hint);
      if (this.hints.size > KEPT) this.hints.delete(this.hints.keys().next().value!);
    }
  }

  of(key: string): IssueHint | null {
    this.own();
    return this.hints.get(key) ?? null;
  }

  /** The issue is not there for the person (its read answered missing): its hint goes. */
  forget(key: string): void {
    this.hints.delete(key);
  }

  private own(): void {
    const person = this.session.person()?.id ?? null;
    if (person === this.owner) return;
    this.hints.clear();
    this.owner = person;
  }
}
