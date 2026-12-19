import { Injectable, computed, inject, signal } from '@angular/core';
import type { Comment, Issue, Status, UpdateIssue } from '@wilco/contracts';
import { newId } from '../api/new-id';
import { dropDraft, keepDraft, readDraft, wasClosed } from '../session/drafts';
import type { Who } from '../live/live-tags';
import { SessionStore } from '../session/session.store';
import { IssueStore, type CommentOutcome, type SaveOutcome } from './issue.store';

/** What a save answers: the store's outcome, or `closed` when there was nothing to save and the editor just closed. */
export type EditResult = SaveOutcome | { ok: true; closed: true };
/** A move's outcome, and whether this move closed its own panel (saved, or its status no longer reachable). */
export interface MoveResult {
  outcome: SaveOutcome;
  closed: boolean;
}

const CLOSED: EditResult = { ok: true, closed: true };
const DROPPED: SaveOutcome = { ok: false, reason: 'dropped' };
const LABELS_TOO_MANY = $localize`Up to 20 labels, each at most 50 characters.`;
/** A description draft as it is kept: the Markdown, and the description and version it was written against. `closed`: Escape closed its editor, so it waits for Edit (issue preview design, "Drafts"). */
interface DescriptionDraft {
  markdown: string;
  baseline: string;
  version: number;
  closed?: true;
}
/** `closed: true` for a draft Escape closed, nothing for one left open. */
const closedMark = (closed: boolean) => (closed ? { closed: true as const } : {});

/** A kept draft; one kept by an older version of the page is its plain text, taken as written against the issue as it is. */
export function parseDraft(kept: string, description: string, version: number): DescriptionDraft {
  try {
    const draft = JSON.parse(kept) as Partial<DescriptionDraft> | null;
    if (
      draft &&
      typeof draft.markdown === 'string' &&
      typeof draft.baseline === 'string' &&
      typeof draft.version === 'number'
    )
      return { markdown: draft.markdown, baseline: draft.baseline, version: draft.version };
  } catch {
    // Plain text: below.
  }
  return { markdown: kept, baseline: description, version };
}

/** The composer's kept draft, under the issue name `<key>#comment`: the Markdown and the id the comment is sent with, so a send whose answer was lost and a send after a reload make one comment. */
interface ComposerDraft {
  markdown: string;
  id: string;
  closed?: true;
}
/** The open edit's kept draft, under `<key>#comment-edit` (one edit at a time): the comment, the Markdown and the version it was written against. */
export interface EditDraft {
  id: string;
  markdown: string;
  version: number;
}
/** The edit drafts Escape closed, under `<key>#comment-kept`, by comment: each waits for its own comment's Edit, so opening another comment's edit never takes one away (review 1 of the issue preview, finding 1). */
type KeptEdits = Record<string, { markdown: string; version: number }>;
const COMMENT_DROPPED: CommentOutcome = { ok: false, reason: 'dropped' };
const UNCHANGED: CommentOutcome = { ok: true, comment: null };

/** A kept JSON draft with these fields of these types, or null. */
function parseKept<T>(
  kept: string | null,
  fields: Readonly<Partial<Record<keyof T, string>>>,
): T | null {
  if (kept === null) return null;
  try {
    const draft = JSON.parse(kept) as Record<string, unknown> | null;
    if (draft && Object.entries(fields).every(([field, type]) => typeof draft[field] === type))
      return draft as T;
  } catch {
    // Not one of ours.
  }
  return null;
}

/** A comment with something in it. */
const WRITTEN = /\S/;
/** PostgreSQL text cannot hold U+0000, and the API refuses it. */
const clean = (text: string) => text.replaceAll('\u0000', '');

/** The editing state of the issue page (wave C decision 8): the drafts, the in-flight guards and the visit, and the saves. Provided by the page beside `IssueStore`; no DOM, no toasts, no router. */
@Injectable()
export class IssueEditor {
  private readonly store = inject(IssueStore);
  private readonly session = inject(SessionStore);
  readonly editingTitle = signal(false);
  readonly titleDraft = signal('');
  private savingTitle = false;
  /** The title and version the open field was written against (live updates design, "Conflicts"): a live read moves the issue on, so Save sends this version and a change nobody saw answers as a conflict instead of being overwritten. */
  private titleBase: { baseline: string; version: number } | null = null;
  /** Who changed the title, or the description, while this person was writing it: the note under the field. Its version is then the one the field stands on. */
  readonly titleNote = signal<Who | null>(null);
  readonly descriptionNote = signal<Who | null>(null);
  /** The Labels field is open (Edit labels, wave C decision 10). Kept apart from the draft, so a field nobody typed in shows the issue's labels as they are now and saves nothing. */
  readonly editingLabels = signal(false);
  /** The labels and version the open Labels field stands on: a live read moves the issue on, so a Save over labels someone changed meanwhile sends this version and meets the conflict instead of replacing theirs (review 2026-12-11). */
  private labelsBase: { labels: readonly string[]; version: number } | null = null;
  /** What was typed into Labels and is not saved yet; null shows the issue's labels. */
  readonly labelsDraft = signal<string | null>(null);
  readonly labelsError = signal('');
  private savingLabels = false;
  readonly editingDescription = signal(false);
  readonly descriptionDraft = signal('');
  /** The description and the version the draft was written against: what the editor loaded. */
  private descriptionBase: { baseline: string; version: number } = { baseline: '', version: 0 };
  /** The description editor holds a draft that came back from storage, until it closes or is opened afresh (issue-c frame 16). */
  readonly restoredDescription = signal(false);
  /** Escape closed the description with a draft, which waits for Edit: "Draft kept" (issue preview design, "Drafts"). */
  readonly descriptionKept = signal(false);
  /** The description's save is on its way: one at a time, and Save shows it (busy). */
  readonly savingDescription = signal(false);
  /** The status being moved to, while the move panel is open; a list of one, so another status gets a fresh panel. */
  readonly moving = signal<Status | null>(null);
  readonly panels = computed(() => {
    const target = this.moving();
    return target ? [target] : [];
  });
  /** The status whose move is on its way. */
  private savingMove: Status | null = null;
  /** A refused draft (title, labels, description or move) is still open: a failed save's toast stays. */
  readonly draftOpen = computed(
    () =>
      this.editingTitle() ||
      this.labelsDraft() !== null ||
      this.editingDescription() ||
      this.moving() !== null,
  );
  /** The composer (comments plan Task 3.3): open, its text, whether it came back from storage, and its send on its way (one at a time). */
  readonly composerOpen = signal(false);
  readonly composerDraft = signal('');
  readonly composerRestored = signal(false);
  readonly sending = signal(false);
  /** Escape closed the composer with a draft, which waits for Write a comment. */
  readonly composerKept = signal(false);
  /** On a customer's request, what the composer writes (Customer Service design, "Words"): an internal note by default, or a reply the customer sees, on purpose. Each has its own draft, never carried across; back on the note after a send, a Cancel and on every visit. */
  readonly composerMode = signal<'note' | 'reply'>('note');
  /** The id the composer's comment is sent with: made when it first opens, kept with the draft. */
  private composerId = '';
  /** Raised by every open and close of the composer and of an edit: an answer to a form that closed meanwhile writes nothing to the one opened since. */
  private composerTurn = 0;
  private editTurn = 0;
  /** The comment being edited in place and the version its draft is written against; one at a time. */
  readonly editing = signal<{ id: string; version: number } | null>(null);
  readonly editDraft = signal('');
  readonly editRestored = signal(false);
  /** The comments whose edit Escape closed with a draft, each waiting for its Edit. */
  readonly editKept = signal<readonly string[]>([]);
  /** The edit's save is on its way: one at a time. */
  readonly savingComment = signal(false);
  /** A conflict whose read of the comment failed: the next Save reads first, so it never repeats a known conflict. */
  readonly editNeedsRead = signal(false);
  private key = '';
  /** Counts the issues shown: a save that answers after the page moved on changes nothing here. */
  private visit = 0;

  /** Shows the issue with this key, from a clean page: nothing being edited, the last visit's saves ignored. `mayUpdate` says whether a stored description draft may reopen. */
  open(key: string, mayUpdate: () => boolean): Promise<void> {
    this.visit++;
    this.key = key;
    this.composerMode.set('note');
    this.stopEditing();
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
    this.descriptionNote.set(null);
    this.savingTitle = false;
    this.savingLabels = false;
    this.savingDescription.set(false);
    this.savingMove = null;
    this.composerOpen.set(false);
    this.composerDraft.set('');
    this.composerRestored.set(false);
    this.sending.set(false);
    this.editing.set(null);
    this.editDraft.set('');
    this.editRestored.set(false);
    this.savingComment.set(false);
    this.editNeedsRead.set(false);
    this.descriptionKept.set(false);
    this.composerKept.set(false);
    this.editKept.set([]);
    const visit = this.visit;
    return this.store.load(key).then(() => {
      this.reopenDraft(key, visit, mayUpdate);
      this.reopenComposer(visit);
      if (visit !== this.visit || this.store.state() !== 'ready') return;
      this.editKept.set(Object.keys(this.keptEdits()));
    });
  }

  /** Closes the title, labels and move editors: after a refusal that took the right to change the issue away. The description stays open, read-only without Save, so what was typed can still be read and copied (`hideDescription` closes it); its kept draft stays for when the right comes back. */
  stopEditing(): void {
    this.closeTitle();
    this.closeLabels();
    this.moving.set(null);
  }

  editTitle(title: string): void {
    const issue = this.store.issue();
    this.titleBase = issue && { baseline: issue.title, version: issue.version };
    this.titleNote.set(null);
    this.titleDraft.set(title);
    this.editingTitle.set(true);
  }

  /** A live read brought someone's change to the title or the description while this person writes it (live updates design, "Conflicts"): what was typed stays, the note says who, and the field now stands on that version, so a Save made knowingly puts theirs in its place. Nothing for a field that is not open. */
  heard(field: 'title' | 'description', issue: Issue, who: Who): void {
    if (field === 'title' && this.editingTitle()) {
      this.titleBase = { baseline: issue.title, version: issue.version };
      this.titleNote.set(who);
    }
    if (field === 'description' && this.editingDescription()) {
      this.descriptionBase = { baseline: issue.description, version: issue.version };
      this.descriptionNote.set(who);
      this.storeDescription();
    }
  }

  /** Enter and leaving the field both land here; only the first saves (null for the second). The field stays open with what was typed until the save worked, and closes as soon as it did, not after the history is read again (a second Enter then is not lost). */
  async saveTitle(typed: string): Promise<EditResult | null> {
    if (!this.editingTitle() || this.savingTitle) return null;
    const title = clean(typed).trim();
    if (title === '' || title === this.store.issue()?.title) {
      this.closeTitle();
      return CLOSED;
    }
    const visit = this.visit;
    this.savingTitle = true;
    try {
      // Written against a title that has changed since and was never shown in a note: sent with its own version, so the server answers a conflict.
      const base = this.titleBase;
      const stale = base !== null && base.baseline !== this.store.issue()?.title;
      const outcome = await this.settle(
        this.store.update({ title }, stale ? base.version : undefined, true),
        visit,
      );
      if (outcome.ok) this.closeTitle();
      else if (outcome.reason === 'conflict') {
        const issue = this.store.issue();
        if (issue) this.titleBase = { baseline: issue.title, version: issue.version };
      }
      return outcome;
    } finally {
      if (visit === this.visit) this.savingTitle = false;
    }
  }

  closeTitle(): void {
    this.editingTitle.set(false);
    this.titleNote.set(null);
    this.titleBase = null;
  }

  /** The panel stays open until the move is saved, so a refused move keeps the note and the resolution. `settle`: what the page reads again after a saved move before the panel closes (an idea's page: the idea's state, so the panel's close and the done form are one change). */
  async move(
    target: Status,
    extra: { resolution?: string; note?: string },
    settle?: (issue: Issue) => Promise<void>,
  ): Promise<MoveResult | null> {
    if (this.savingMove === target) return null;
    const visit = this.visit;
    this.savingMove = target;
    try {
      const outcome = await this.settle(this.store.move(target.id, extra), visit);
      const moved = this.store.issue();
      if (outcome.ok && moved && settle) await settle(moved);
      // Only this move's own panel closes: one for another status may have opened meanwhile.
      const reachable = this.store
        .issue()
        ?.transitions.some((transition) => transition.toStatusId === target.id);
      const closed = visit === this.visit && this.moving() === target && (outcome.ok || !reachable);
      if (closed) this.closeMove();
      return { outcome, closed };
    } finally {
      if (this.savingMove === target) this.savingMove = null;
    }
  }

  startMove(target: Status): void {
    this.moving.set(target);
  }

  closeMove(): void {
    this.moving.set(null);
  }

  /** The rail's pickers: nothing is sent when the value is the one the issue has. */
  pick({
    version,
    ...change
  }: Omit<UpdateIssue, 'version'> & { version?: number }): Promise<EditResult> {
    const issue = this.store.issue();
    const current: Partial<Record<string, unknown>> = {
      assigneeId: issue?.assignee?.id ?? null,
      typeId: issue?.type.id,
      priority: issue?.priority,
      size: issue?.size,
      epicColor: issue?.epicColor,
    };
    if (Object.entries(change).every(([field, value]) => current[field] === value)) {
      return Promise.resolve(CLOSED);
    }
    return this.settle(this.store.update(change, version), this.visit);
  }

  /** The rail's Sprint row: nothing is sent for the sprint the issue is in. */
  plan(sprint: number | null): Promise<EditResult> {
    if (sprint === (this.store.issue()?.sprint?.number ?? null)) return Promise.resolve(CLOSED);
    return this.settle(this.store.plan(sprint), this.visit);
  }

  /** Opens the Labels field untouched: until something is typed it shows the issue's labels and saves nothing. */
  editLabels(): void {
    this.editingLabels.set(true);
  }

  typeLabels(typed: string): void {
    // The first keystroke pins the labels it was typed over: until then the field shows them as they are now.
    if (this.labelsDraft() === null) this.labelsBase = this.labelsNow();
    this.editingLabels.set(true);
    this.labelsDraft.set(typed);
    this.labelsError.set('');
  }

  /** Split on commas, trimmed, blanks and repeats dropped; saved only when the list differs. What was typed stays until it is saved. A field nobody typed in just closes. `invalid`: too many or too long, nothing sent. */
  async saveLabels(): Promise<EditResult | 'invalid' | null> {
    const typed = this.labelsDraft();
    if (!this.editingLabels() || this.savingLabels) return null;
    if (typed === null) {
      this.closeLabels();
      return CLOSED;
    }
    const labels = [
      ...new Set(
        clean(typed)
          .split(',')
          .map((label) => label.trim())
          .filter((label) => label !== ''),
      ),
    ];
    if (labels.length > 20 || labels.some((label) => label.length > 50)) {
      this.labelsError.set(LABELS_TOO_MANY);
      return 'invalid';
    }
    const current = this.store.issue()?.labels ?? [];
    if (labels.length === current.length && labels.every((label, i) => label === current[i])) {
      this.closeLabels();
      return CLOSED;
    }
    const visit = this.visit;
    this.savingLabels = true;
    const base = this.labelsBase;
    const stale = base !== null && JSON.stringify(base.labels) !== JSON.stringify(current);
    try {
      const outcome = await this.settle(
        this.store.update({ labels }, stale ? base.version : undefined),
        visit,
      );
      if (outcome.ok) this.closeLabels();
      else if (outcome.reason === 'conflict') this.labelsBase = this.labelsNow();
      return outcome;
    } finally {
      if (visit === this.visit) this.savingLabels = false;
    }
  }

  cancelLabels(): void {
    this.closeLabels();
  }

  private labelsNow(): { labels: readonly string[]; version: number } | null {
    const issue = this.store.issue();
    return issue && { labels: issue.labels, version: issue.version };
  }

  private closeLabels(): void {
    this.labelsBase = null;
    this.editingLabels.set(false);
    this.labelsDraft.set(null);
    this.labelsError.set('');
  }

  /** Edit: with the draft Escape closed, said restored and from then on left open, else with the description as it is. */
  editDescription(description: string): void {
    const kept = this.closedDescription();
    if (kept) {
      this.descriptionBase = { baseline: kept.baseline, version: kept.version };
      this.descriptionDraft.set(kept.markdown);
      this.storeDescription();
    } else {
      this.descriptionBase = { baseline: description, version: this.store.issue()?.version ?? 0 };
      this.descriptionDraft.set(description);
    }
    this.restoredDescription.set(kept !== null);
    this.descriptionKept.set(false);
    this.descriptionNote.set(null);
    this.editingDescription.set(true);
  }

  /** Escape: the editor closes and what was typed is kept, marked closed, so it waits for Edit and never reopens by itself. True when a draft was kept; nothing is kept when the text is the description as it is, or storage refuses it. */
  keepDescription(): boolean {
    if (!this.editingDescription()) return false;
    const person = this.session.person()?.id;
    const changed = this.descriptionDraft() !== (this.store.issue()?.description ?? '');
    const kept = changed && this.storeDescription(true);
    if (!kept && person) dropDraft(person, this.key);
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
    this.descriptionKept.set(kept);
    return kept;
  }

  /** The description draft Escape closed on this issue, or null. */
  private closedDescription(): DescriptionDraft | null {
    const person = this.session.person()?.id;
    const issue = this.store.issue();
    const kept = person ? readDraft(person, this.key) : null;
    if (!issue || !kept || !wasClosed(kept)) return null;
    return parseDraft(kept, issue.description, issue.version);
  }

  /** What is typed is also kept for this person and issue, with the description and version it was written against, so it survives an ended session and comes back with the page. */
  typeDescription(text: string): void {
    // The editor writes what it holds once more as it closes (after a save or a cancel): that must not keep the draft again.
    if (!this.editingDescription()) return;
    this.descriptionDraft.set(text);
    this.storeDescription();
  }

  private storeDescription(closed = false): boolean {
    const person = this.session.person()?.id;
    const draft: DescriptionDraft = {
      markdown: this.descriptionDraft(),
      ...this.descriptionBase,
      ...closedMark(closed),
    };
    return !!person && keepDraft(person, this.key, JSON.stringify(draft));
  }

  /** The editor stays open until the text is saved, so a refused save loses nothing. */
  async saveDescription(): Promise<EditResult | null> {
    if (this.savingDescription()) return null;
    const description = clean(this.descriptionDraft());
    if (description === this.store.issue()?.description) {
      this.closeDescription();
      return CLOSED;
    }
    const visit = this.visit;
    this.savingDescription.set(true);
    // Written against a description that has changed since (a draft kept across a reload): sent with its own version, so the server answers a conflict instead of the change being overwritten.
    const { baseline, version } = this.descriptionBase;
    const stale = baseline !== this.store.issue()?.description;
    try {
      const outcome = await this.settle(
        this.store.update({ description }, stale ? version : undefined),
        visit,
      );
      if (outcome.ok) this.closeDescription();
      else if (outcome.reason === 'conflict') {
        // The issue was read again: the draft now stands against what is there, and the next Save is the person's choice.
        const issue = this.store.issue();
        if (issue) this.descriptionBase = { baseline: issue.description, version: issue.version };
        // Escape may have closed it while the save was on its way: it stays closed.
        this.storeDescription(this.descriptionKept());
      }
      return outcome;
    } finally {
      if (visit === this.visit) this.savingDescription.set(false);
    }
  }

  /** After a save or a cancel: the kept draft goes too. */
  closeDescription(): void {
    const person = this.session.person()?.id;
    if (person) dropDraft(person, this.key);
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
    this.descriptionKept.set(false);
    this.descriptionNote.set(null);
  }

  /** Closes the description without forgetting its kept draft: for a person who may no longer save it. */
  hideDescription(): void {
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
  }

  /** Opens the editor with a draft this person left open on this issue; one Escape closed only says it is kept. */
  private reopenDraft(key: string, visit: number, mayUpdate: () => boolean): void {
    const person = this.session.person()?.id;
    if (!person || visit !== this.visit || this.store.state() !== 'ready') return;
    const kept = readDraft(person, key);
    const issue = this.store.issue();
    if (kept === null || !issue) return;
    if (wasClosed(kept)) {
      this.descriptionKept.set(true);
      return;
    }
    if (!mayUpdate()) return;
    const draft = parseDraft(kept, issue.description, issue.version);
    this.descriptionBase = { baseline: draft.baseline, version: draft.version };
    this.descriptionDraft.set(draft.markdown);
    this.editingDescription.set(true);
    this.restoredDescription.set(true);
  }

  /** Opens the composer: with the draft this person left on this issue (said restored, and from then on left open), else empty with a new comment id. */
  openComposer(): void {
    if (this.composerOpen()) return;
    const kept = this.keptComposer();
    this.composerTurn++;
    this.composerId = kept?.id ?? newId();
    this.composerDraft.set(kept?.markdown ?? '');
    this.composerRestored.set(kept !== null);
    this.composerKept.set(false);
    this.composerOpen.set(true);
    if (kept?.closed) this.storeComposer();
  }

  /** What is typed is kept with its id, so it survives a reload and an ended session. */
  typeComment(text: string): void {
    // The editor writes what it holds once more as it closes: that must not keep the draft again.
    if (!this.composerOpen()) return;
    this.composerDraft.set(text);
    this.storeComposer();
  }

  /** Cancel: the text and its draft go. `keep`: Close for a person who may no longer comment keeps the draft for when the right comes back, as the description's does. */
  closeComposer(keep = false): void {
    const person = this.session.person()?.id;
    if (person && !keep) dropDraft(person, this.composerKey());
    this.shutComposer();
    this.composerKept.set(false);
    this.composerMode.set('note');
    // The note's own draft, Escape-closed, still waits for Write a comment.
    this.composerKept.set(!!this.keptComposer()?.closed);
  }

  /** Internal note or Reply to customer: what is written in one mode is kept as that mode's draft, and the other mode's own draft (or nothing) takes its place. */
  setComposerMode(mode: 'note' | 'reply'): void {
    if (mode === this.composerMode()) return;
    const person = this.session.person()?.id;
    if (this.composerOpen()) {
      if (WRITTEN.test(this.composerDraft())) this.storeComposer();
      else if (person) dropDraft(person, this.composerKey());
    }
    this.composerMode.set(mode);
    const kept = this.keptComposer();
    if (this.composerOpen()) {
      const written = WRITTEN.test(kept?.markdown ?? '');
      this.composerTurn++;
      this.composerId = written ? kept!.id : newId();
      this.composerDraft.set(written ? kept!.markdown : '');
      this.composerRestored.set(written);
      if (written && kept?.closed) this.storeComposer();
    } else this.composerKept.set(!!kept?.closed && WRITTEN.test(kept.markdown));
  }

  /** Escape: the composer closes and its draft is kept, marked closed, so it waits for Write a comment. True when a draft was kept; a blank one is dropped. */
  keepComposer(): boolean {
    if (!this.composerOpen()) return false;
    const person = this.session.person()?.id;
    const kept = WRITTEN.test(this.composerDraft()) && this.storeComposer(true);
    if (!kept && person) dropDraft(person, this.composerKey());
    this.shutComposer();
    if (this.composerMode() === 'reply') {
      // A reply closed by Escape waits as the reply's draft; the composer is back on the internal note, its own kept draft said.
      this.composerMode.set('note');
      this.composerKept.set(
        WRITTEN.test(this.keptComposer()?.markdown ?? '') && !!this.keptComposer()?.closed,
      );
      return kept;
    }
    this.composerKept.set(kept);
    return kept;
  }

  private shutComposer(): void {
    this.composerTurn++;
    this.composerOpen.set(false);
    this.composerDraft.set('');
    this.composerRestored.set(false);
  }

  /** Sends the composer's text with the draft's id; only a sent comment closes it. `id_conflict` (the id already holds another text) keeps the text and gives the draft a new id, kept at once, so the next send adds it as a new comment. */
  async sendComment(attachments: readonly string[] = []): Promise<CommentOutcome> {
    if (this.sending() || !this.composerOpen()) return COMMENT_DROPPED;
    const visit = this.visit;
    const turn = this.composerTurn;
    this.sending.set(true);
    try {
      const outcome = await this.settleComment(
        this.store.addComment(
          clean(this.composerDraft()),
          this.composerId,
          attachments,
          this.composerMode() === 'reply' ? 'public' : undefined,
        ),
        visit,
      );
      // Cancelled meanwhile: its draft is already gone, and a composer opened since is not this one. Kept by Escape meanwhile and sent: it is no draft any more.
      if (turn !== this.composerTurn) {
        if (outcome.ok && this.composerKept()) this.closeComposer();
        return outcome;
      }
      if (outcome.ok) this.closeComposer();
      else if (outcome.reason === 'id_conflict') {
        this.composerId = newId();
        this.storeComposer();
      }
      return outcome;
    } finally {
      if (visit === this.visit) this.sending.set(false);
    }
  }

  /** Opens the in-place edit of a comment, with a draft kept across a reload when there is one (sent with the version it was written against), or the one Escape closed on this comment (said restored, and from then on left open). The store holds the comment's row until the edit closes. */
  openEdit(comment: Comment, kept?: EditDraft): void {
    if (this.editing()) return;
    const closed = kept ? undefined : this.keptEdits()[comment.id];
    if (closed) kept = { id: comment.id, ...closed };
    this.editTurn++;
    this.editing.set({ id: comment.id, version: kept?.version ?? comment.version });
    this.editDraft.set(kept?.markdown ?? comment.body);
    this.editRestored.set(kept !== undefined);
    this.editNeedsRead.set(false);
    this.store.holdComment(comment.id);
    if (closed) {
      this.storeEdit();
      this.dropKeptEdit(comment.id);
    }
  }

  typeEdit(text: string): void {
    if (!this.editing()) return;
    this.editDraft.set(text);
    this.storeEdit();
  }

  /** Saves the edit against its version; only a saved edit (or an unchanged text) closes it. After a conflict the comment is read again, so the draft stands against what is there and the next Save is the person's choice. */
  async saveEdit(): Promise<CommentOutcome> {
    const editing = this.editing();
    if (!editing || this.savingComment()) return COMMENT_DROPPED;
    const body = clean(this.editDraft());
    const stored = this.store
      .activity()
      .find((item) => item.type === 'comment' && item.id === editing.id);
    if (
      stored?.type === 'comment' &&
      !stored.deleted &&
      !('gone' in stored) &&
      stored.body === body
    ) {
      this.closeEdit();
      return UNCHANGED;
    }
    const visit = this.visit;
    const turn = this.editTurn;
    this.savingComment.set(true);
    try {
      if (this.editNeedsRead()) {
        const read = await this.readBack(editing.id, visit, turn);
        if (read !== null) return read;
      }
      const version = this.editing()?.version ?? editing.version;
      const outcome = await this.settleComment(
        this.store.editComment(editing.id, body, version),
        visit,
      );
      // Closed meanwhile: its draft is already gone, and an edit opened since is not this one. Kept by Escape meanwhile and saved: it is no draft any more.
      if (turn !== this.editTurn) {
        if (outcome.ok) this.dropKeptEdit(editing.id);
        return outcome;
      }
      if (outcome.ok) this.closeEdit();
      else if (outcome.reason === 'conflict') {
        const read = await this.readBack(editing.id, visit, turn);
        if (read !== null && read.ok === false && read.reason !== 'not_saved') return read;
      }
      return outcome;
    } finally {
      if (visit === this.visit) this.savingComment.set(false);
    }
  }

  /** Reads the edited comment and stands the draft against its version: null when that worked; otherwise what the Save answers (`not_saved` when the read failed, which the next Save reads again first). */
  private async readBack(id: string, visit: number, turn: number): Promise<CommentOutcome | null> {
    const read = await this.store.readComment(id);
    if (visit !== this.visit || turn !== this.editTurn) return COMMENT_DROPPED;
    this.editNeedsRead.set(read === null);
    if (read === null) return { ok: false, reason: 'not_saved' };
    if (read === 'gone') return { ok: false, reason: 'gone' };
    if (read.deleted) return { ok: false, reason: 'deleted' };
    this.editing.set({ id, version: read.version });
    this.storeEdit();
    return null;
  }

  /** Save, Cancel and Close: the edit and its draft go, and the store lets the row go (a deleted or gone comment's row leaves then). `keep`: Close after a lost role keeps the draft for when the right comes back. */
  closeEdit(keep = false): void {
    const person = this.session.person()?.id;
    if (person && !keep) dropDraft(person, this.editKey());
    this.shutEdit();
  }

  /** Escape: the edit closes and its draft is kept, marked closed, so it waits for the comment's Edit. True when a draft was kept; one that is the comment's text as it is is dropped. */
  keepEdit(): boolean {
    const editing = this.editing();
    if (!editing) return false;
    const person = this.session.person()?.id;
    const stored = this.store
      .activity()
      .find((item) => item.type === 'comment' && item.id === editing.id);
    const unchanged =
      stored?.type === 'comment' &&
      !stored.deleted &&
      !('gone' in stored) &&
      stored.body === this.editDraft();
    const kept =
      !unchanged &&
      this.writeKeptEdits({
        ...this.keptEdits(),
        [editing.id]: { markdown: this.editDraft(), version: editing.version },
      });
    if (person) dropDraft(person, this.editKey());
    if (kept) this.editKept.update((ids) => [...ids.filter((id) => id !== editing.id), editing.id]);
    this.shutEdit();
    return kept;
  }

  private shutEdit(): void {
    this.editTurn++;
    this.editing.set(null);
    this.editDraft.set('');
    this.editRestored.set(false);
    this.editNeedsRead.set(false);
    this.store.holdComment(null);
  }

  /** The kept edit draft of this issue, for the page to reopen after a reload. */
  keptEdit(): EditDraft | null {
    const person = this.session.person()?.id;
    return person
      ? parseKept<EditDraft>(readDraft(person, this.editKey()), {
          id: 'string',
          markdown: 'string',
          version: 'number',
        })
      : null;
  }

  /** The edit drafts Escape closed on this issue, by comment. */
  private keptEdits(): KeptEdits {
    const person = this.session.person()?.id;
    const kept = person ? readDraft(person, this.keptKey()) : null;
    try {
      const drafts = JSON.parse(kept ?? '{}') as unknown;
      return drafts && typeof drafts === 'object' ? (drafts as KeptEdits) : {};
    } catch {
      return {};
    }
  }

  /** True when stored; none left drops the key. */
  private writeKeptEdits(drafts: KeptEdits): boolean {
    const person = this.session.person()?.id;
    if (!person) return false;
    if (Object.keys(drafts).length > 0)
      return keepDraft(person, this.keptKey(), JSON.stringify(drafts));
    dropDraft(person, this.keptKey());
    return true;
  }

  /** This comment's closed draft and its line go: it came back to its edit, or its save worked. */
  private dropKeptEdit(id: string): void {
    this.writeKeptEdits(
      Object.fromEntries(Object.entries(this.keptEdits()).filter(([kept]) => kept !== id)),
    );
    this.editKept.update((ids) => ids.filter((kept) => kept !== id));
  }

  private keptKey(): string {
    return `${this.key}#comment-kept`;
  }

  private composerKey(): string {
    return this.composerMode() === 'reply' ? `${this.key}#reply` : `${this.key}#comment`;
  }

  private editKey(): string {
    return `${this.key}#comment-edit`;
  }

  private storeComposer(closed = false): boolean {
    const person = this.session.person()?.id;
    const draft: ComposerDraft = {
      markdown: this.composerDraft(),
      id: this.composerId,
      ...closedMark(closed),
    };
    return !!person && keepDraft(person, this.composerKey(), JSON.stringify(draft));
  }

  private storeEdit(): void {
    const person = this.session.person()?.id;
    const editing = this.editing();
    if (!person || !editing) return;
    const draft: EditDraft = {
      id: editing.id,
      markdown: this.editDraft(),
      version: editing.version,
    };
    keepDraft(person, this.editKey(), JSON.stringify(draft));
  }

  /** A kept composer draft left open opens the composer again with the page, whatever the role: the page shows it read-only with Close only when the person may not comment (plan decision 27). One Escape closed only says it is kept. */
  private reopenComposer(visit: number): void {
    const person = this.session.person()?.id;
    if (!person || visit !== this.visit || this.store.state() !== 'ready') return;
    const kept = this.keptComposer();
    // A blank draft has nothing to give back, and an open composer loads the editor.
    if (!WRITTEN.test(kept?.markdown ?? '')) return;
    if (kept?.closed) this.composerKept.set(true);
    else this.openComposer();
  }

  private keptComposer(): ComposerDraft | null {
    const person = this.session.person()?.id;
    return person
      ? parseKept<ComposerDraft>(readDraft(person, this.composerKey()), {
          markdown: 'string',
          id: 'string',
        })
      : null;
  }

  private async settleComment(
    saving: Promise<CommentOutcome>,
    visit: number,
  ): Promise<CommentOutcome> {
    const outcome = await saving;
    return visit === this.visit ? outcome : COMMENT_DROPPED;
  }

  /** The store's outcome, or `dropped` when the page has moved on to another visit meanwhile. */
  private async settle(saving: Promise<SaveOutcome>, visit: number): Promise<SaveOutcome> {
    const outcome = await saving;
    return visit === this.visit ? outcome : DROPPED;
  }
}
