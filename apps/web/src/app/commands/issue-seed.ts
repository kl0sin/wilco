import type { IssueListItem, ProjectDetail } from '@wilco/contracts';

/** The preview's types that its openers name (issue preview design, "Constraints", rule (a)): type-only, imported with `import type`, so nothing of the frame rides in a view's or the initial chunk. */

/** The frame a view opens: the board's modal, or the docked pane of every other view (issue preview design, "Two frames, one preview"). */
export type PreviewFrame = 'modal' | 'pane';

/** What the opener's row already knows, for the frame to draw the issue's header at once while the issue is read (issue preview design, "One renderer", the seed; call 34): a header-only view model, never a faked issue. The view's project brings the statuses, the workflow and the person's role there, so the header takes the shape it will have for this person. */
export type IssueSeed = Pick<
  IssueListItem,
  'key' | 'title' | 'status' | 'type' | 'assignee' | 'parent' | 'epicColor'
> & { project: ProjectDetail };
