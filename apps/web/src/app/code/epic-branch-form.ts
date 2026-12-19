import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import type { CodeEpicBranchChoices } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption } from '../ui/molecules/select';
import { CodeStore, type CodeOutcome } from './code.store';
import { shortRepository } from './epic-branch-words';

/** "Find it by the key": clears a branch set by hand. */
const BY_KEY = '';

/** Why a set was refused, in the settings' words. */
function refusal(outcome: Exclude<CodeOutcome, { ok: true }>): string {
  if (outcome.reason === 'invalid')
    return outcome.fields['branch'] === 'default_branch'
      ? $localize`That is the repository’s default branch. Choose the branch your team merges into.`
      : outcome.fields['repository']
        ? $localize`The project no longer uses this repository.`
        : $localize`That branch name cannot be used.`;
  if (outcome.reason === 'refused' && outcome.code === 'project_archived')
    return $localize`The project is archived. It is read-only.`;
  if (outcome.reason === 'forbidden') return $localize`You can no longer change this epic.`;
  if (outcome.reason === 'gone') return $localize`This epic is gone.`;
  return $localize`The branch was not set. Try again.`;
}

/**
 * "Set the epic's branch…" (epic branch design, "The epic page: one row"; prototype `setBranch`): a small form inline in the epic's Code card under its head. "The branch your team merges this epic's issues into.", Repository (the repositories the project uses), Branch (the base branches of their pull requests other than the default branch, newest first; with a branch set there, "Find it by the key" first, which clears it), Cancel and Set the branch in ink ("Saving…" while busy). With nothing to offer: "No branch to offer yet. A branch shows here once a pull request goes into it." and no Set. Saved: the toast "The epic's branch is feature/offline-sync in dispatch-web" and `closed(true)`; Cancel `closed(false)`. A refusal is said under the form. Focus goes to the Repository when it opens.
 */
@Component({
  selector: 'app-epic-branch-form',
  imports: [ButtonDirective, FormField, Select],
  template: `
    <form class="form" novalidate (submit)="$event.preventDefault(); save()">
      <p class="lead" i18n>The branch your team merges this epic’s issues into.</p>
      @if (choices(); as choices) {
        <div class="fields">
          <app-form-field label="Repository" i18n-label>
            <app-select [options]="repositories()" [(value)]="repository" />
          </app-form-field>
          @if (branches().length) {
            <app-form-field label="Branch" i18n-label>
              <app-select [options]="branches()" [(value)]="branch" />
            </app-form-field>
          } @else {
            <p class="none" i18n>
              No branch to offer yet. A branch shows here once a pull request goes into it.
            </p>
          }
        </div>
      } @else if (failed()) {
        <p class="none" i18n>The branches could not be read. Try again later.</p>
      } @else {
        <p class="none" i18n>Reading the branches…</p>
      }
      @if (error(); as error) {
        <p class="error" role="alert">{{ error }}</p>
      }
      <div class="actions">
        <button type="button" appButton="ghost" size="md" (click)="closed.emit(false)" i18n>
          Cancel
        </button>
        @if (branches().length) {
          <button type="submit" appButton="ink" size="md" [busy]="saving()">
            @if (saving()) {
              <ng-container i18n>Saving…</ng-container>
            } @else {
              <ng-container i18n>Set the branch</ng-container>
            }
          </button>
        }
      </div>
    </form>
  `,
  styles: `
    :host {
      display: block;
      box-shadow: var(--divider);
    }
    .form {
      display: grid;
      gap: var(--space-12);
      padding: var(--space-14) var(--space-24) var(--space-16);
    }
    p {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .fields {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
      gap: var(--space-12) var(--space-16);
      align-items: end;
    }
    /* Each select takes its column, so a long branch name stays on one line where it fits. */
    .fields app-select {
      --select-width: 100%;
    }
    .error {
      color: var(--danger-text);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-8);
    }
    @media (width < 640px) {
      .form {
        padding-inline: var(--space-16);
      }
      .fields {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class EpicBranchForm {
  /** The epic's key. */
  readonly epicKey = input.required<string>();
  /** Saved (true) or cancelled (false). */
  readonly closed = output<boolean>();
  private readonly code = inject(CodeStore);
  private readonly toasts = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly choices = signal<CodeEpicBranchChoices | null>(null);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly repositories = computed<SelectOption<string>[]>(() =>
    (this.choices()?.repositories ?? []).map((r) => ({
      value: r.repository,
      label: shortRepository(r.repository),
    })),
  );
  /** The first repository with no branch set, else the first. */
  protected readonly repository = linkedSignal(() => {
    const list = this.choices()?.repositories ?? [];
    return (list.find((r) => r.set === null) ?? list[0])?.repository ?? '';
  });
  private readonly chosen = computed(() =>
    this.choices()?.repositories.find((r) => r.repository === this.repository()),
  );
  protected readonly branches = computed<SelectOption<string>[]>(() => {
    const r = this.chosen();
    if (!r) return [];
    const offered = r.set && !r.offered.includes(r.set) ? [r.set, ...r.offered] : r.offered;
    return [
      ...(r.set ? [{ value: BY_KEY, label: $localize`Find it by the key` }] : []),
      ...offered.map((name) => ({ value: name, label: name })),
    ];
  });
  /** The set branch, else the newest offered. */
  protected readonly branch = linkedSignal(() => {
    const r = this.chosen();
    return r?.set ?? r?.offered[0] ?? BY_KEY;
  });

  constructor() {
    afterNextRender(() => void this.read());
  }

  private async read(): Promise<void> {
    const choices = await this.code.epicBranchChoices(this.epicKey());
    this.failed.set(!choices);
    this.choices.set(choices);
    if (choices)
      afterNextRender(() => this.host.querySelector<HTMLElement>('app-select button')?.focus(), {
        injector: this.injector,
      });
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.branches().length) return;
    const repository = this.repository();
    const branch = this.branch() || null;
    this.saving.set(true);
    this.error.set(null);
    const outcome = await this.code.setEpicBranch(this.epicKey(), { repository, branch });
    this.saving.set(false);
    if (!outcome.ok) {
      this.error.set(refusal(outcome));
      return;
    }
    const where = shortRepository(repository);
    this.toasts.show(
      branch
        ? $localize`The epic’s branch is ${branch}:branch: in ${where}:repository:`
        : $localize`The epic’s branch in ${where}:repository: is found by its key again`,
      'done',
    );
    this.closed.emit(true);
  }
}
