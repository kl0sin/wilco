import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  codeBranchPatternSchema,
  type CodeProject,
  type CodeRule,
  type CodeRuleDirection,
  type CodeRuleDraft,
  type CodeRuleReason,
  type CodeRuleTrials,
  type CodeRuleTrigger,
} from '@wilco/contracts';
import { CodeStore, type CodeOutcome } from '../code/code.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { MENU_POSITIONS, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { RadioDirective } from '../ui/atoms/radio';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { Switch } from '../ui/atoms/switch';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { FormField } from '../ui/molecules/form-field';
import { Select, type SelectOption, SelectOptionTemplate } from '../ui/molecules/select';
import { refusalText } from './refusals';
import {
  BRANCH_DELETED_HINT,
  causeWhat,
  DIRECTION,
  DIRECTION_HINT,
  DIRECTIONS,
  eventWords,
  reasonWords,
  TRIGGERS,
  WHEN,
  workflowWarning,
} from './rule-words';
import { SettingsStore } from './settings.store';
import { ToastClear } from '../ui/atoms/toast-clear';

const REFUSED: Readonly<Record<string, string>> = {
  rule_exists: $localize`Another rule already does this.`,
  too_many_rules: $localize`A project has at most 20 rules.`,
};
const PULL: ReadonlySet<CodeRuleTrigger> = new Set([
  'pr_draft',
  'pr_ready',
  'pr_review',
  'pr_merged',
  'pr_closed',
]);
type Errors = Partial<
  Record<'basePattern' | 'environmentId' | 'toStatusId' | 'resolution', string>
>;

/**
 * Settings › Code and environments › Rules (code rules design, decisions 7 and 8; the owner's choice, list option A "Sentences"): under Environments. No rules: the suggested set built from the project's statuses and environments, each unticked, "Turn on the ticked rules" and "Add a rule". Rules: one row per rule, its sentence in full words (its branch in mono, its status with its glyph), its direction in the quiet ink (and "Off", or why a removal switched it off), the switch "On" and More (Edit, Move up, Move down, Remove…), and "Recent" folded with its last five lines. Add and Edit: one form ("When", "Into" or "Environment", "Move it to", "Resolution" where the status asks one, "Direction"), the workflow's warning when it leads to the status from only some statuses, and "On recent code", the dry run. Project Admins change them; everyone reads. Not connected: the reason, the rows dimmed, nothing to change.
 */
@Component({
  selector: 'app-code-rules',
  imports: [
    ButtonDirective,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CheckboxDirective,
    Disclosure,
    FormField,
    Icon,
    InputDirective,
    LinkDirective,
    MenuHeld,
    MenuItem,
    MenuPanel,
    NgTemplateOutlet,
    RadioDirective,
    RouterLink,
    Select,
    SelectOptionTemplate,
    StatusGlyph,
    Switch,
    ToastClear,
  ],
  templateUrl: './code-rules.html',
  styleUrl: './code-rules.css',
})
export class CodeRules {
  readonly project = input.required<string>();
  readonly projectName = input.required<string>();
  readonly code = input.required<CodeProject>();
  readonly editable = input(false);
  private readonly store = inject(CodeStore);
  private readonly settings = inject(SettingsStore);
  private readonly toasts = inject(ToastService);
  private readonly confirm = inject(ConfirmDialog);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly positions = MENU_POSITIONS;
  protected readonly direction = DIRECTION;
  protected readonly directionHint = DIRECTION_HINT;
  protected readonly directions = DIRECTIONS;
  protected readonly causeWhat = causeWhat;
  protected readonly event = eventWords;
  protected readonly pull = PULL;
  protected readonly branchDeletedHint = BRANCH_DELETED_HINT;
  protected readonly whenOptions: readonly SelectOption<CodeRuleTrigger>[] = TRIGGERS.map(
    (trigger) => ({ value: trigger, label: WHEN[trigger] }),
  );
  protected readonly addHeading = $localize`Add a rule`;

  protected readonly connected = computed(() =>
    ['installed', 'suspended'].includes(this.code().connection.state),
  );
  protected readonly changing = computed(() => this.editable() && this.connected());
  /** A ticked repository: only those link keys, so with none the suggested set is not offered, and rules that are on say they hear nothing (code settings setup design, "Fixes that hold in every state"). */
  private readonly ticks = computed(() => this.code().repositories.some((repo) => repo.used));
  protected readonly canSuggest = computed(() => this.changing() && this.ticks());
  protected readonly deaf = computed(
    () =>
      this.connected() &&
      !this.ticks() &&
      (this.rules()?.rules.some((rule) => rule.enabled) ?? false),
  );
  private readonly version = computed(() => this.code().version);
  protected readonly rules = computed(() => this.store.rules(this.project()));
  protected readonly busy = signal(false);
  protected readonly switching = signal<string | null>(null);
  /** The suggestions ticked, by their place in the list. */
  protected readonly ticked = signal<ReadonlySet<number>>(new Set());
  /** The form: open to add (`editing` null) or in place of a rule's row. */
  protected readonly forming = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly draftNow = signal<CodeRuleDraft>(blank(''));
  /** Whether the draft's direction is a person's: one they chose, or the edited rule's own. Until then it follows the trigger: "Forward or back" for "Branch deleted", whose rule moves an issue back, "Only forward" for the rest. */
  private directionChosen = false;
  protected readonly errors = signal<Errors>({});
  /** The dry run's answer for the draft shown; undefined while it is asked. */
  protected readonly trials = signal<CodeRuleTrials | null | undefined>(undefined);
  private asked = 0;

  private readonly statuses = computed(() => this.settings.project()?.statuses ?? []);
  protected readonly statusOptions = computed<readonly SelectOption<string>[]>(() =>
    this.statuses().map((status) => ({ value: status.id, label: status.name })),
  );
  protected readonly environmentOptions = computed<readonly SelectOption<string>[]>(() =>
    this.code().environments.map((env) => ({ value: env.id, label: env.name })),
  );
  protected readonly resolutionOptions = computed<readonly SelectOption<string>[]>(() =>
    (this.statuses().find((s) => s.id === this.draftNow().toStatusId)?.resolutions ?? []).map(
      (resolution) => ({ value: resolution, label: resolution }),
    ),
  );
  protected readonly warning = computed(() =>
    workflowWarning(
      this.statuses().find((s) => s.id === this.draftNow().toStatusId),
      this.statuses(),
      this.settings.project()?.transitions ?? [],
      this.locale,
    ),
  );

  constructor() {
    // Read on entering, and again when the project's configuration version moves (an environment saved, a status retired): the rules share it.
    effect(() => {
      const key = this.project();
      // Read here so a new version reads the rules again (it is never 0); a new answer of the same version reads nothing.
      if (this.version()) untracked(() => void this.store.loadRules(key));
    });
  }

  /** A status by id, for the sentence's glyph and name; a retired one by the name the rule keeps. */
  protected statusOf(id: string): { name: string; color: string } {
    const status = this.statuses().find((s) => s.id === id);
    if (status) return status;
    const kept = this.rules()?.rules.find((rule) => rule.toStatus.id === id)?.toStatus.name;
    return { name: kept ?? '', color: 'st-todo' };
  }

  protected environmentName(id: string | null): string {
    return (
      this.code().environments.find((env) => env.id === id)?.name ??
      $localize`a removed environment`
    );
  }

  protected draftOf(rule: CodeRule): CodeRuleDraft {
    return {
      trigger: rule.trigger,
      basePattern: rule.basePattern,
      environmentId: rule.environment?.id ?? null,
      toStatusId: rule.toStatus.id,
      resolution: rule.resolution,
      direction: rule.direction,
    };
  }

  /** "Off: Ready for QA was retired. Pick another status.", "Off: staging was removed." */
  protected offWords(rule: CodeRule): string | null {
    if (rule.offReason === 'status_retired')
      return $localize`Off: ${rule.toStatus.name}:status: was retired. Pick another status.`;
    if (rule.offReason === 'environment_removed')
      return $localize`Off: its environment was removed. Pick another.`;
    return null;
  }

  protected reason(reason: CodeRuleReason, from: string, to: string): string {
    return reasonWords(reason, from, to);
  }

  protected when(at: string): string {
    return relativeTime(new Date(at), this.now(), this.locale);
  }

  protected moreLabel(rule: CodeRule): string {
    return $localize`More for the rule ${rule.name}:name:`;
  }

  protected editHeading(rule: CodeRule): string {
    return $localize`Edit the rule ${rule.name}:name:`;
  }

  protected tick(index: number, on: boolean): void {
    const next = new Set(this.ticked());
    if (on) next.add(index);
    else next.delete(index);
    this.ticked.set(next);
  }

  protected async turnOnTicked(): Promise<void> {
    const list = this.rules();
    const chosen = list?.suggested.filter((_, index) => this.ticked().has(index)) ?? [];
    if (!chosen.length || this.busy()) return;
    const outcome = await this.run(() => this.store.addRules(this.project(), chosen));
    if (outcome.ok) {
      this.ticked.set(new Set());
      this.toasts.show(
        chosen.length === 1 ? $localize`The rule is on.` : $localize`The ticked rules are on.`,
        'done',
      );
    } else this.refused(outcome);
  }

  protected startAdding(): void {
    this.editing.set(null);
    this.open(blank(this.statuses().find((s) => s.category === 'in_progress')?.id ?? ''));
  }

  protected startEditing(rule: CodeRule): void {
    this.editing.set(rule.id);
    this.open(this.draftOf(rule));
    this.directionChosen = true;
  }

  protected cancel(): void {
    const id = this.editing();
    this.forming.set(false);
    this.editing.set(null);
    // Back to the row's More, or the Add button.
    queueMicrotask(() =>
      (id
        ? this.host.querySelector<HTMLElement>(`li[data-id="${id}"] .more`)
        : this.host.querySelector<HTMLElement>('.add-rule, .suggested .actions button:last-child')
      )?.focus(),
    );
  }

  protected setTrigger(trigger: CodeRuleTrigger): void {
    const draft = this.draftNow();
    this.setDraft({
      trigger,
      basePattern: PULL.has(trigger) ? draft.basePattern : null,
      environmentId:
        trigger === 'reached'
          ? (draft.environmentId ?? this.code().environments.at(-1)?.id ?? null)
          : null,
      ...(this.directionChosen
        ? {}
        : { direction: trigger === 'branch_deleted' ? 'back' : 'forward' }),
    });
  }

  protected chooseDirection(direction: CodeRuleDirection): void {
    this.directionChosen = true;
    this.setDraft({ direction });
  }

  protected setDraft(change: Partial<CodeRuleDraft>): void {
    this.draftNow.set({ ...this.draftNow(), ...change });
    this.errors.set({});
    void this.tryOn();
  }

  protected async save(): Promise<void> {
    const draft = this.draftNow();
    const errors = checked(draft, this.resolutionOptions().length > 0);
    this.errors.set(errors);
    if (Object.keys(errors).length || this.busy()) return;
    const id = this.editing();
    // A rule a person switched off stays off; one a removal switched off comes back on with its new status or environment.
    const was = this.rules()?.rules.find((rule) => rule.id === id);
    const outcome = await this.run(() =>
      id === null
        ? this.store.addRules(this.project(), [draft])
        : this.store.changeRule(this.project(), id, {
            rule: draft,
            ...(was?.offReason ? { enabled: true } : {}),
          }),
    );
    if (outcome.ok) {
      const saved = this.rules()?.rules.find(
        (rule) => (id ? rule.id === id : true) && sameRule(rule, draft),
      );
      const name = saved?.name;
      this.toasts.show(
        saved && !saved.enabled
          ? $localize`Rule ${saved.name}:name: is saved and stays off.`
          : name
            ? $localize`Rule ${name}:name: is on.`
            : $localize`The rule is on.`,
        'done',
      );
      this.cancel();
    } else if (outcome.reason === 'invalid') this.errors.set(fieldErrors(outcome.fields));
    else this.refused(outcome);
  }

  protected async toggle(rule: CodeRule, on: boolean): Promise<void> {
    if (!this.changing() || this.switching()) return;
    if (on && rule.offReason !== null) {
      this.startEditing(rule);
      return;
    }
    this.switching.set(rule.id);
    const outcome = await this.run(() =>
      this.store.changeRule(this.project(), rule.id, { enabled: on }),
    );
    this.switching.set(null);
    if (!outcome.ok) this.refused(outcome);
  }

  protected async move(from: number, to: number): Promise<void> {
    const ids = this.rules()?.rules.map((rule) => rule.id) ?? [];
    const [id] = ids.splice(from, 1);
    if (id === undefined) return;
    ids.splice(to, 0, id);
    const outcome = await this.run(() => this.store.reorderRules(this.project(), ids));
    if (!outcome.ok) this.refused(outcome, $localize`The order did not change. Try again.`);
    else
      queueMicrotask(() =>
        this.host.querySelector<HTMLElement>(`li[data-id="${id}"] .more`)?.focus(),
      );
  }

  protected async remove(rule: CodeRule): Promise<void> {
    const yes = await this.confirm.confirm({
      heading: $localize`Remove the rule ${rule.name}:name:?`,
      body: $localize`Issues it moved stay where they are.`,
      action: $localize`Remove`,
      tone: 'danger',
      returnTo: this.host.querySelector<HTMLElement>(`li[data-id="${rule.id}"] .more`) ?? undefined,
    });
    if (!yes) return;
    const outcome = await this.run(() => this.store.removeRule(this.project(), rule.id));
    if (!outcome.ok) this.refused(outcome);
  }

  private open(draft: CodeRuleDraft): void {
    this.draftNow.set(draft);
    this.directionChosen = false;
    this.errors.set({});
    this.forming.set(true);
    void this.tryOn();
    queueMicrotask(() =>
      this.host.querySelector<HTMLElement>('.rule-form h4')?.scrollIntoView({ block: 'nearest' }),
    );
  }

  /** "On recent code" for the draft now; only the last ask's answer shows. */
  private async tryOn(): Promise<void> {
    const draft = this.draftNow();
    const ask = ++this.asked;
    if (Object.keys(checked(draft, false)).length) {
      this.trials.set({ openNow: false, trials: [] });
      return;
    }
    this.trials.set(undefined);
    const answer = await this.store.previewRule(this.project(), draft);
    if (ask === this.asked) this.trials.set(answer);
  }

  /** One command; a saved one reads the code settings and the project's settings again, as all share the project's configuration version. */
  private async run(send: () => Promise<CodeOutcome>): Promise<CodeOutcome> {
    this.busy.set(true);
    const outcome = await send();
    this.busy.set(false);
    if (outcome.ok) {
      void this.settings.load(this.project());
      void this.store.loadProject(this.project(), true);
    }
    return outcome;
  }

  private refused(
    outcome: Exclude<CodeOutcome, { ok: true }>,
    failed = $localize`The rules were not saved. Try again.`,
  ): void {
    const words = refusalText(outcome, { failed, rules: REFUSED });
    if (words) this.toasts.show(words);
  }
}

const blank = (toStatusId: string): CodeRuleDraft => ({
  trigger: 'pr_ready',
  basePattern: null,
  environmentId: null,
  toStatusId,
  resolution: null,
  direction: 'forward',
});

const sameRule = (rule: CodeRule, draft: CodeRuleDraft) =>
  rule.trigger === draft.trigger &&
  rule.basePattern === draft.basePattern &&
  (rule.environment?.id ?? null) === draft.environmentId;

/** The form's own checks, before it asks: "Into" a branch git takes (required to merge into), an environment, a status, a resolution where the status asks one. */
function checked(draft: CodeRuleDraft, resolutionAsked: boolean): Errors {
  const errors: Errors = {};
  if (draft.trigger === 'pr_merged' && !draft.basePattern)
    errors.basePattern = $localize`Name the branch, as main.`;
  else if (draft.basePattern && !codeBranchPatternSchema.safeParse(draft.basePattern).success)
    errors.basePattern = $localize`A branch name, or a pattern with * (release/*).`;
  if (draft.trigger === 'reached' && !draft.environmentId)
    errors.environmentId = $localize`Pick an environment.`;
  if (!draft.toStatusId) errors.toStatusId = $localize`Pick a status.`;
  if (resolutionAsked && !draft.resolution) errors.resolution = $localize`Pick a resolution.`;
  return errors;
}

/** The server's 422 codes in words. */
function fieldErrors(fields: Readonly<Record<string, string>>): Errors {
  const errors: Errors = {};
  if (fields['toStatusId']) errors.toStatusId = $localize`Pick a status.`;
  if (fields['environmentId']) errors.environmentId = $localize`That environment was removed.`;
  if (fields['basePattern'])
    errors.basePattern =
      fields['basePattern'] === 'required'
        ? $localize`Name the branch, as main.`
        : $localize`A branch name, or a pattern with * (release/*).`;
  if (fields['resolution']) errors.resolution = $localize`Pick a resolution.`;
  return errors;
}
