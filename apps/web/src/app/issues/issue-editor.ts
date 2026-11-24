import { Injectable, computed, inject, signal } from '@angular/core';
import type { Status, UpdateIssue } from '@wilco/contracts';
import { dropDraft, keepDraft, readDraft } from '../session/drafts';
import { SessionStore } from '../session/session.store';
import { IssueStore, type SaveOutcome } from './issue.store';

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
/** A description draft as it is kept: the Markdown, and the description and version it was written against. */
interface DescriptionDraft {
  markdown: string;
  baseline: string;
  version: number;
}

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
  /** The Labels field is open (Edit labels, wave C decision 10). Kept apart from the draft, so a field nobody typed in shows the issue's labels as they are now and saves nothing. */
  readonly editingLabels = signal(false);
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
  private key = '';
  /** Counts the issues shown: a save that answers after the page moved on changes nothing here. */
  private visit = 0;

  /** Shows the issue with this key, from a clean page: nothing being edited, the last visit's saves ignored. `mayUpdate` says whether a stored description draft may reopen. */
  open(key: string, mayUpdate: () => boolean): Promise<void> {
    this.visit++;
    this.key = key;
    this.stopEditing();
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
    this.savingTitle = false;
    this.savingLabels = false;
    this.savingDescription.set(false);
    this.savingMove = null;
    const visit = this.visit;
    return this.store.load(key).then(() => this.reopenDraft(key, visit, mayUpdate));
  }

  /** Closes the title, labels and move editors: after a refusal that took the right to change the issue away. The description stays open, read-only without Save, so what was typed can still be read and copied (`hideDescription` closes it); its kept draft stays for when the right comes back. */
  stopEditing(): void {
    this.editingTitle.set(false);
    this.closeLabels();
    this.moving.set(null);
  }

  editTitle(title: string): void {
    this.titleDraft.set(title);
    this.editingTitle.set(true);
  }

  /** Enter and leaving the field both land here; only the first saves (null for the second). The field stays open with what was typed until the save worked. */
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
      const outcome = await this.settle(this.store.update({ title }), visit);
      if (outcome.ok) this.closeTitle();
      return outcome;
    } finally {
      if (visit === this.visit) this.savingTitle = false;
    }
  }

  closeTitle(): void {
    this.editingTitle.set(false);
  }

  /** The panel stays open until the move is saved, so a refused move keeps the note and the resolution. */
  async move(
    target: Status,
    extra: { resolution?: string; note?: string },
  ): Promise<MoveResult | null> {
    if (this.savingMove === target) return null;
    const visit = this.visit;
    this.savingMove = target;
    try {
      const outcome = await this.settle(this.store.move(target.id, extra), visit);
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
  pick(change: Omit<UpdateIssue, 'version'>): Promise<EditResult> {
    const issue = this.store.issue();
    const current: Partial<Record<string, unknown>> = {
      assigneeId: issue?.assignee?.id ?? null,
      typeId: issue?.type.id,
      priority: issue?.priority,
      size: issue?.size,
    };
    if (Object.entries(change).every(([field, value]) => current[field] === value)) {
      return Promise.resolve(CLOSED);
    }
    return this.settle(this.store.update(change), this.visit);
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
    try {
      const outcome = await this.settle(this.store.update({ labels }), visit);
      if (outcome.ok) this.closeLabels();
      return outcome;
    } finally {
      if (visit === this.visit) this.savingLabels = false;
    }
  }

  cancelLabels(): void {
    this.closeLabels();
  }

  private closeLabels(): void {
    this.editingLabels.set(false);
    this.labelsDraft.set(null);
    this.labelsError.set('');
  }

  editDescription(description: string): void {
    this.restoredDescription.set(false);
    this.descriptionBase = { baseline: description, version: this.store.issue()?.version ?? 0 };
    this.descriptionDraft.set(description);
    this.editingDescription.set(true);
  }

  /** What is typed is also kept for this person and issue, with the description and version it was written against, so it survives an ended session and comes back with the page. */
  typeDescription(text: string): void {
    // The editor writes what it holds once more as it closes (after a save or a cancel): that must not keep the draft again.
    if (!this.editingDescription()) return;
    this.descriptionDraft.set(text);
    this.keepDescription();
  }

  private keepDescription(): void {
    const person = this.session.person()?.id;
    const draft: DescriptionDraft = { markdown: this.descriptionDraft(), ...this.descriptionBase };
    if (person) keepDraft(person, this.key, JSON.stringify(draft));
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
        this.keepDescription();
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
  }

  /** Closes the description without forgetting its kept draft: for a person who may no longer save it. */
  hideDescription(): void {
    this.editingDescription.set(false);
    this.restoredDescription.set(false);
  }

  /** Opens the editor with a draft this person left on this issue. */
  private reopenDraft(key: string, visit: number, mayUpdate: () => boolean): void {
    const person = this.session.person()?.id;
    if (!person || visit !== this.visit || this.store.state() !== 'ready' || !mayUpdate()) {
      return;
    }
    const kept = readDraft(person, key);
    const issue = this.store.issue();
    if (kept === null || !issue) return;
    const draft = parseDraft(kept, issue.description, issue.version);
    this.descriptionBase = { baseline: draft.baseline, version: draft.version };
    this.descriptionDraft.set(draft.markdown);
    this.editingDescription.set(true);
    this.restoredDescription.set(true);
  }

  /** The store's outcome, or `dropped` when the page has moved on to another visit meanwhile. */
  private async settle(saving: Promise<SaveOutcome>, visit: number): Promise<SaveOutcome> {
    const outcome = await saving;
    return visit === this.visit ? outcome : DROPPED;
  }
}
