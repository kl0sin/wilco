import { Injectable, inject } from '@angular/core';
import type {
  CodeReleaseIssues,
  CodeReleaseIssuesAnswer,
  CodeReleaseSuggestion,
} from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { CodeStore, type CodeOutcome } from './code.store';

const UNDO = $localize`Undo`;
const UNDONE = $localize`Put back as it was.`;
const NOT_UNDONE = $localize`It changed meanwhile, so it was not put back.`;
const NOT_SAVED = $localize`The release was not changed. Try again.`;
const FORBIDDEN = $localize`You can no longer do this. Your role may have changed.`;

const failure = (outcome: Exclude<CodeOutcome, { ok: true }>): string =>
  outcome.reason === 'forbidden' ? FORBIDDEN : NOT_SAVED;

/**
 * Every membership change of the web (release planning design, "Undo"): the release page's adder, row menu and epic menu, the issue's Release picker, the command menu, and a suggestion's Move or Keep. Each says what it did in a toast with Undo; Undo goes through `POST /undo` once per issue the toast names (Keep's through the suggestion's answer route). The reads shown are fresh before the toast (`CodeStore`'s writes).
 */
@Injectable({ providedIn: 'root' })
export class ReleaseMoves {
  private readonly code = inject(CodeStore);
  private readonly toasts = inject(ToastService);

  /** Sets the issues' release; `said` words the answer (null: nothing changed, no toast). True when it was saved. */
  async set(
    project: string,
    body: CodeReleaseIssues,
    said: (answer: CodeReleaseIssuesAnswer) => string | null,
  ): Promise<boolean> {
    const outcome = await this.code.setIssues(project, body);
    if (!outcome.ok) {
      this.toasts.show(failure(outcome));
      return false;
    }
    const answer = outcome.value;
    const text = said(answer);
    if (text !== null)
      this.toasts.show(
        text,
        'done',
        undefined,
        answer.moved.length
          ? { label: UNDO, run: () => void this.undo(project, answer.moved, answer.move) }
          : undefined,
      );
    return true;
  }

  /** A suggestion's Move ("Moved DSP-247 to 2.5.") or Keep ("DSP-247 stays in 2.6. This code will not ask again."), each with Undo. */
  async answer(
    project: string,
    suggestion: CodeReleaseSuggestion,
    answer: 'move' | 'keep',
  ): Promise<boolean> {
    const outcome = await this.code.answer(project, suggestion.id, answer);
    if (!outcome.ok) {
      this.toasts.show(failure(outcome));
      return false;
    }
    const { key } = suggestion.issue;
    const move = outcome.value.move;
    if (answer === 'move')
      this.toasts.show(
        suggestion.toState === 'shipped'
          ? $localize`Moved ${key}:key: to ${suggestion.to}:release:, which has shipped.`
          : $localize`Moved ${key}:key: to ${suggestion.to}:release:.`,
        'done',
        undefined,
        { label: UNDO, run: () => void this.undo(project, [key], move) },
      );
    else
      this.toasts.show(
        $localize`${key}:key: stays in ${suggestion.from}:release:. This code will not ask again.`,
        'done',
        undefined,
        { label: UNDO, run: () => void this.unkeep(project, suggestion.id) },
      );
    return true;
  }

  private async undo(project: string, keys: readonly string[], move: string): Promise<void> {
    let all = true;
    for (const key of keys) all = (await this.code.undo(project, key, move)).ok && all;
    this.toasts.show(all ? UNDONE : NOT_UNDONE, all ? 'done' : 'failure');
  }

  private async unkeep(project: string, id: string): Promise<void> {
    const outcome = await this.code.unanswer(project, id);
    this.toasts.show(outcome.ok ? UNDONE : NOT_UNDONE, outcome.ok ? 'done' : 'failure');
  }
}
