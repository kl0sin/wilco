import { Injectable, Injector, afterNextRender, inject } from '@angular/core';
import { Router } from '@angular/router';
import { deletedIssueListSchema, issueSchema, type DeletedIssueList } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ApiClient, type ApiResult } from './api-client';

/** Why a restore or a second delete was refused: `forbidden` the person is no longer an Admin of the project, `archived` the project was archived, `retired` the issue's status or type was retired after the delete (a restore only), `gone` the issue is not there for this person, `failed` nothing is known. */
export type DeletedReason = 'forbidden' | 'archived' | 'retired' | 'gone' | 'failed';
export type DeletedOutcome = { ok: true } | { ok: false; reason: DeletedReason };
/** A page of a project's deleted issues; `gone` when the project answers 404 for this person (not an Admin of it, or no longer there). */
export type DeletedPage =
  { ok: true; page: DeletedIssueList } | { ok: false; reason: 'gone' | 'failed' };

const reasonOf = (answer: ApiResult<unknown>): DeletedReason => {
  if (answer.ok) return 'failed';
  const { status, error } = answer;
  if (status === 403) return 'forbidden';
  if (status === 404) return 'gone';
  if (status === 409 && error.code === 'project_archived') return 'archived';
  if (status === 409 && error.code === 'restore_retired') return 'retired';
  return 'failed';
};

/** The calls and sentences a restore and a delete share between the issue page and Settings, Deleted issues (deleted issues design, "Undo after a delete"): an app service, so neither feature imports the other. Its reads and writes show nothing: the caller says the outcome; only the delete toast's Undo (`undoDelete`), which outlives the issue page, says and navigates itself. */
@Injectable({ providedIn: 'root' })
export class DeletedIssues {
  private readonly api = inject(ApiClient);
  /** The toast and the router are asked for by `undoDelete` alone, when it runs: the stores that read and write through this service say outcomes and never ask for the toast service. */
  private readonly injector = inject(Injector);
  /** The keys whose Undo is on its way. */
  private readonly undoing = new Set<string>();

  /** One page of a project's deleted issues, newest first, from the cursor the last page gave. */
  async list(projectKey: string, cursor?: string): Promise<DeletedPage> {
    const query = cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`;
    const answer = await this.api.get(
      `/projects/${encodeURIComponent(projectKey)}/deleted-issues${query}`,
      deletedIssueListSchema,
    );
    if (answer.ok) return { ok: true, page: answer.data };
    return { ok: false, reason: answer.status === 404 ? 'gone' : 'failed' };
  }

  async restore(key: string): Promise<DeletedOutcome> {
    const answer = await this.api.post(
      `/issues/${encodeURIComponent(key)}/restore`,
      {},
      issueSchema,
    );
    return answer.ok ? { ok: true } : { ok: false, reason: reasonOf(answer) };
  }

  /** The Undo of a restore: the issue deleted again, with no confirm (it puts back what was there a moment ago). */
  async deleteAgain(key: string): Promise<DeletedOutcome> {
    const answer = await this.api.delete(`/issues/${encodeURIComponent(key)}`);
    return answer.ok ? { ok: true } : { ok: false, reason: reasonOf(answer) };
  }

  /** What a refused restore or second delete says. The role and archive sentences are the issue page's `SAVE_MESSAGES`, written with the same source so they share one message id (this area may not import the issues feature). */
  refusalText(key: string, reason: DeletedReason, kind: 'restore' | 'delete'): string {
    switch (reason) {
      case 'forbidden':
        return $localize`You can no longer change issues in this project.`;
      case 'archived':
        return $localize`This project is archived.`;
      case 'gone':
        return $localize`${key}:key: is no longer there.`;
      case 'retired':
        return $localize`${key}:key: cannot be restored: its status or type was retired after it was deleted.`;
      default:
        return kind === 'restore'
          ? $localize`${key}:key: was not restored. Try again from Settings, Deleted issues.`
          : $localize`${key}:key: was not deleted again. Open it to delete it.`;
    }
  }

  /** The Undo of "DSP-221 deleted." (deleted issues design, "Undo after a delete"): "Restoring DSP-221…" with no action, so a second press sends nothing; restored, the issue's page opens again when the person is still where the toast was shown (`shownOn`), or, for a delete made in a preview's frame, `reopen` opens the frame on it there (issue preview design, call 20), else they stay and the toast offers Open; refused, the toast says why and the page stays. There is no Undo of it. */
  async undoDelete(key: string, shownOn: string, reopen?: () => Promise<unknown>): Promise<void> {
    if (this.undoing.has(key)) return;
    this.undoing.add(key);
    const toasts = this.injector.get(ToastService);
    const router = this.injector.get(Router);
    toasts.show($localize`Restoring ${key}:key:…`, 'done');
    this.keepFocus();
    const outcome = await this.restore(key);
    this.undoing.delete(key);
    if (!outcome.ok) {
      toasts.show(this.refusalText(key, outcome.reason, 'restore'));
      return;
    }
    const restored = $localize`${key}:key: restored.`;
    // Said after the reopen's navigation, which would clear a toast shown before it.
    if (router.url === shownOn && reopen) {
      await reopen();
      toasts.show(restored, 'done');
    } else if (router.url === shownOn && (await router.navigate(['/issues', key])))
      toasts.show(restored, 'done');
    else toasts.show(restored, 'done', ['/issues', key]);
  }

  /** The pressed Undo went with the toast's action: focus goes to the page's heading, never the body (a page's own `focusHeading`, which this area may not import). */
  private keepFocus(): void {
    afterNextRender(
      () => {
        const now = document.activeElement;
        if (now !== null && now !== document.body && now.isConnected) return;
        const heading = document.querySelector<HTMLElement>('main h1');
        if (!heading) return;
        if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
        heading.focus();
      },
      { injector: this.injector },
    );
  }
}
