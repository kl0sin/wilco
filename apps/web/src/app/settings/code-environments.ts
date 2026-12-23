import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, Injector, computed, inject, input, signal } from '@angular/core';
import {
  codeBranchPatternSchema,
  type CodeEnvironment,
  type CodeEnvironmentCreate,
  type CodeProject,
} from '@wilco/contracts';
import { firstValueFrom } from 'rxjs';
import { CodeStore, type CodeOutcome } from '../code/code.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { ConfirmDialog, openDialogCard } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { ReorderList, ReorderRowEnd, ReorderRowTemplate } from '../ui/molecules/reorder-list';
import { Select, type SelectOption } from '../ui/molecules/select';
import { refusalText } from './refusals';
import { RowEditing } from './row-editing';
import { SecondEnvironmentDialog, type SecondEnvironmentAsk } from './second-environment-dialog';
import { SettingsStore } from './settings.store';

/** What an environment's form holds: Name, Repository, Branch or pattern, Address. */
interface Draft {
  name: string;
  repositoryId: string;
  branch: string;
  url: string;
}
const RULES: Readonly<Record<string, string>> = {
  environment_in_use: $localize`A release uses it.`,
};

/** A field's refusal in words (the contract's checks, or the server's 422 codes). */
export function environmentErrors(
  draft: Draft,
  fields: Readonly<Record<string, string>> = {},
): Partial<Record<keyof Draft, string>> {
  const errors: Partial<Record<keyof Draft, string>> = {};
  if (!draft.name.trim()) errors.name = $localize`Enter a name.`;
  else if (fields['name'] === 'taken') errors.name = $localize`An environment has this name.`;
  else if (fields['name']) errors.name = $localize`At most 30 characters.`;
  if (!draft.repositoryId || fields['repositoryId'])
    errors.repositoryId = $localize`Choose a repository the project uses.`;
  if (!codeBranchPatternSchema.safeParse(draft.branch).success || fields['branch'])
    errors.branch = $localize`A branch name, or a pattern with * (release/*).`;
  if (draft.url.trim() && (!URL.canParse(draft.url.trim()) || fields['url']))
    errors.url = $localize`A full address, https://…`;
  return errors;
}

/**
 * Settings › Code and environments' environments (code-and-releases design, "Settings › Code and environments", Environments; round 1's Settings): in the order code moves, each row its name, then its repository, branch or pattern and address; Move up and Move down (the app's reorderable list) and More with Edit and Remove, as the statuses list draws them; "Add an environment" under the card, which asks first when it would make the project's second environment ("Add production?", `second-environment-dialog.ts`), since releases then go by environments, not by Done. Project Admins change them; everyone else reads. Not connected: the reason first, the rows dimmed, no Add. No ticked repository: no Add either. No rows and nothing to add: one quiet line, "None yet." ("Tick a repository first." for an Admin with GitHub connected; code settings setup design).
 */
@Component({
  selector: 'app-code-environments',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    FormField,
    Icon,
    InputDirective,
    MenuHeld,
    MenuItem,
    MenuPanel,
    NgTemplateOutlet,
    ReorderList,
    ReorderRowEnd,
    ReorderRowTemplate,
    Select,
  ],
  templateUrl: './code-environments.html',
  styleUrls: ['./settings-list.css', './code-environments.css'],
})
export class CodeEnvironments {
  readonly project = input.required<string>();
  readonly projectName = input.required<string>();
  readonly code = input.required<CodeProject>();
  readonly editable = input(false);
  private readonly store = inject(CodeStore);
  private readonly settings = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly dialog = inject(Dialog);
  /** While "Add production?" is read or open: Add sends nothing more. */
  private asking = false;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly rows = new RowEditing(inject(Injector), this.host);
  protected readonly positions = MENU_POSITIONS;
  protected readonly connected = computed(() =>
    ['installed', 'suspended'].includes(this.code().connection.state),
  );
  protected readonly changing = computed(() => this.editable() && this.connected());
  /** An environment reads a ticked repository: with none, "Add an environment" is not offered (code settings setup design, "Fixes that hold in every state"). */
  protected readonly canAdd = computed(
    () => this.changing() && this.code().repositories.some((repo) => repo.used),
  );
  protected readonly busy = signal(false);
  protected readonly repositories = computed<readonly SelectOption<string>[]>(() =>
    this.code()
      .repositories.filter((repo) => repo.used)
      .map((repo) => ({ value: repo.id, label: short(repo.fullName) })),
  );
  /** The row being edited, its draft and refusals; `add` the add row's. */
  protected readonly editing = this.rows.renaming;
  protected readonly edit = signal<Draft>(empty());
  protected readonly editErrors = signal<Partial<Record<keyof Draft, string>>>({});
  protected readonly add = signal<Draft>(empty());
  protected readonly addErrors = signal<Partial<Record<keyof Draft, string>>>({});
  protected readonly nameOf = (env: CodeEnvironment) => env.name;
  protected readonly idOf = (env: CodeEnvironment) => env.id;
  protected readonly short = short;

  protected where(env: CodeEnvironment): string {
    return [short(env.repository), env.branch, env.url ? new URL(env.url).host : '']
      .filter(Boolean)
      .join(' · ');
  }

  protected moreLabel(env: CodeEnvironment): string {
    return $localize`More for ${env.name}:name:`;
  }

  protected typed(which: 'edit' | 'add', part: keyof Draft, value: string): void {
    const draft = which === 'edit' ? this.edit : this.add;
    draft.set({ ...draft(), [part]: value });
    (which === 'edit' ? this.editErrors : this.addErrors).set({});
  }

  protected startEditing(env: CodeEnvironment): void {
    this.edit.set({
      name: env.name,
      repositoryId: env.repositoryId,
      branch: env.branch,
      url: env.url ?? '',
    });
    this.editErrors.set({});
    this.rows.startRenaming(env);
  }

  protected stopEditing(id: string): void {
    this.rows.stopRenaming(id);
  }

  protected async save(env: CodeEnvironment): Promise<void> {
    const draft = this.edit();
    const errors = environmentErrors(draft);
    this.editErrors.set(errors);
    if (Object.keys(errors).length) return;
    const outcome = await this.run(() =>
      this.store.changeEnvironment(this.project(), env.id, body(draft)),
    );
    if (outcome.ok) this.stopEditing(env.id);
    else this.refused(outcome, this.editErrors, draft);
  }

  /** Adds the environment; the project's second one asks first (`askSecond`). It never blocks: "Add production" always adds. */
  protected async addOne(): Promise<void> {
    const draft = { ...this.add(), repositoryId: this.add().repositoryId || this.firstRepo() };
    const errors = environmentErrors(draft);
    this.addErrors.set(errors);
    if (Object.keys(errors).length || this.busy() || this.asking) return;
    const [only, ...more] = this.code().environments;
    const second = only !== undefined && !more.length;
    if (second) {
      this.asking = true;
      const yes = await this.askSecond(draft.name.trim(), only.name).finally(
        () => (this.asking = false),
      );
      if (!yes) return;
    }
    const outcome = await this.run(() => this.store.addEnvironment(this.project(), body(draft)));
    if (outcome.ok) {
      this.add.set(empty());
      if (second)
        this.toasts.show(
          $localize`Added ${draft.name.trim()}:name:. ${this.projectName()}:project: releases by environments now.`,
          'done',
        );
    } else this.refused(outcome, this.addErrors, draft);
  }

  /** "Add production?": one read of the next release (`GET …/releases/next`) for its Done issues not on the first environment (with one environment, `where` is that one or nothing); a failed read asks without them. True to add. */
  private async askSecond(name: string, cutFrom: string): Promise<boolean> {
    const project = this.project();
    await this.store.loadRelease(project, 'next');
    const release = this.store.release(project, 'next');
    const ref = openDialogCard<boolean, SecondEnvironmentAsk, SecondEnvironmentDialog>(
      this.dialog,
      SecondEnvironmentDialog,
      {
        project,
        projectName: this.projectName(),
        name,
        cutFrom,
        release: release?.name ?? null,
        issues: release?.issues.filter((one) => one.group === 'done' && one.where === null) ?? [],
      },
    );
    return (await firstValueFrom(ref.closed)) === true;
  }

  protected async remove(env: CodeEnvironment, index: number): Promise<void> {
    const yes = await this.confirm.confirm({
      heading: $localize`Remove ${env.name}:name:?`,
      body: $localize`Where issues reached ${env.name}:name: is forgotten. Issues and their code stay.`,
      action: $localize`Remove`,
      tone: 'danger',
      // The menu item that opened it is gone with its menu: focus goes back to the row's More.
      returnTo: this.host.querySelector<HTMLElement>(`li[data-id="${env.id}"] .more`) ?? undefined,
    });
    if (!yes) return;
    const outcome = await this.run(() => this.store.removeEnvironment(this.project(), env.id));
    if (outcome.ok) this.rows.refocusAfterRemove(index);
    else this.refused(outcome);
  }

  protected async move({ from, to }: { from: number; to: number }): Promise<void> {
    const ids = this.code().environments.map((env) => env.id);
    const [id] = ids.splice(from, 1);
    if (id === undefined) return;
    ids.splice(to, 0, id);
    const outcome = await this.run(() => this.store.reorderEnvironments(this.project(), ids));
    if (!outcome.ok)
      this.refused(outcome, undefined, undefined, $localize`The order did not change. Try again.`);
  }

  protected firstRepo(): string {
    return this.repositories()[0]?.value ?? '';
  }

  /** Sends one command; a saved one reads the project's settings again too, as both share the project's configuration version (as the repositories' ticks and the prefix do). */
  private async run(send: () => Promise<CodeOutcome>): Promise<CodeOutcome> {
    this.busy.set(true);
    const outcome = await send();
    this.busy.set(false);
    if (outcome.ok) void this.settings.load(this.project());
    return outcome;
  }

  private refused(
    outcome: Exclude<CodeOutcome, { ok: true }>,
    errors?: { set(value: Partial<Record<keyof Draft, string>>): void },
    draft?: Draft,
    failed = $localize`The environments were not saved. Try again.`,
  ): void {
    if (outcome.reason === 'invalid' && errors && draft) {
      errors.set(environmentErrors(draft, outcome.fields));
      return;
    }
    const words = refusalText(outcome, { failed, rules: RULES });
    if (words) this.toasts.show(words);
  }
}

const empty = (): Draft => ({ name: '', repositoryId: '', branch: '', url: '' });
const short = (fullName: string) => fullName.slice(fullName.indexOf('/') + 1);
const body = (draft: Draft): Omit<CodeEnvironmentCreate, 'version'> => ({
  name: draft.name.trim(),
  repositoryId: draft.repositoryId,
  branch: draft.branch.trim(),
  url: draft.url.trim() || null,
});
