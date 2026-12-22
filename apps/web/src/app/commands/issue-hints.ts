import { Injectable } from '@angular/core';

/** What a row the person saw says of an issue before its read: its title, whether it is done, and how many of its project's fields Details will show for its type (0 where the view does not know the project). */
export interface IssueHint {
  title: string;
  done: boolean;
  fields: number;
}

interface Row {
  key: string;
  title: string;
  status: { category: string };
}

/** The rows the person's views drew in this app session (the issue list, the backlog, the board, For you), by key: the issue's skeleton takes the title's lines, the status row's shape and Details' rows from them, so the page, the pane or the modal does not jump when the issue arrives (minors round 2, the issue page head). A row seen again replaces its hint. */
@Injectable({ providedIn: 'root' })
export class IssueHints {
  private readonly hints = new Map<string, IssueHint>();

  /** Keeps what these rows say; `fields` counts a row's project fields where the view knows its project. */
  note<T extends Row>(rows: Iterable<T>, fields: (row: T) => number = () => 0): void {
    for (const row of rows)
      this.hints.set(row.key, {
        title: row.title,
        done: row.status.category === 'done',
        fields: fields(row),
      });
  }

  of(key: string): IssueHint | null {
    return this.hints.get(key) ?? null;
  }
}
