import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  LOCALE_ID,
  PendingTasks,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import {
  branchName,
  codeBranchPrefixSchema,
  userListSchema,
  type CodeRepository,
  type UserListItem,
} from '@wilco/contracts';
import { ApiClient } from '../api/api-client';
import { trackPending } from '../api/pending';
import { CodeStore } from '../code/code.store';
import { measure, slide } from '../live/flip';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { SearchField } from '../ui/atoms/search-field';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { Disclosure } from '../ui/molecules/disclosure';
import { FormField } from '../ui/molecules/form-field';
import { SaveBar } from '../ui/molecules/save-bar';
import { CODE_NEXT, keepCodeBack } from './code-back';
import { CodeEnvironments } from './code-environments';
import { CodeExample } from './code-example';
import { CodeRules } from './code-rules';
import { refusalText } from './refusals';
import { SettingsStore } from './settings.store';
import { askToLeave, warnBeforeUnload, type HasDraft } from './unsaved';
import { Enter } from '../ui/atoms/enter-leave';

/** The prefix refused, by the contract or by the server's 422 (design, "Security": every zod code reads the same). */
export const PREFIX_ERROR = $localize`A prefix is empty or ends in /, with letters, digits, . _ - only.`;
/** The 409 codes of the code settings, in words (`codeRefusalSchema`). */
const CODE_RULES: Readonly<Record<string, string>> = {
  repository_in_use: $localize`An environment reads it.`,
  environment_in_use: $localize`A release uses it.`,
};
/** The filter over the other repositories shows from this many on (fewer read at a glance), and they fold behind one line from here when the project uses something. */
export const FILTER_FROM = 9;

/** Settings › Code and environments (code-and-releases design, "Settings › Code and environments"; round 1's Settings, round 2's aside; code rules design, "GitHub moves to the organisation"): GitHub is connected in Organisation › GitHub (`org-github-section.ts`), so here it is one line while it is not ("GitHub is not connected yet." with a link there for an organisation Owner or Admin, "An organisation admin connects GitHub." for others); connected: the account, the suspension when GitHub said so, then the repositories the project uses first, each with what wilco reads there, and the others of the installation behind one line, "Other repositories on dispatch-team", which opens a filter (from nine) and the list in as many columns as the card holds; open as a plain list while the project uses nothing or there are eight or fewer (github-polish prototype, option C "Folded"). A tick only marks the row ("Added when you save", "Removed when you save") and the app's save bar comes with Save and Discard (github-setup prototype, option A, owner 2026-12-15): Save sends the whole set once with the version shown, then the saved rows stand under "Repositories for …" and the others under "Other repositories on …", a row that changed list entering in its new place while the rest glide (`live/flip.ts`; nothing moves under reduced motion), and the bar says "Saved" until the next tick; Discard puts the ticks back; a refusal keeps the ticks and says why; leaving with unsaved ticks asks first (`unsaved.ts`). An Admin sees which other projects tick a repository ("Used by Depot floor", "Also used by…", "another project" when they cannot read it); suspended: the same with GitHub's suspension said), then the project's branch prefix, saved on blur or Enter with the app's "Saved". Project Admins change it; everyone else reads it. Then the environments (`code-environments.ts`) and the rules that move issues with their code (`code-rules.ts`), which stand beside GitHub and the branch prefix from 844 px of sheet. Reads the code settings fresh on entering, so its version is the project's current one; after a save the settings are read again too, as both share that version.

While the project has nothing set up (code settings setup design, option C: no ticked repository, no environment, no rule, and not archived), the tab is two steps in Organisation › GitHub's look, "Connect GitHub" and "Pick …'s repositories" with the ticks and the save bar, Branch names under them, and beside them an example of an issue's Code rows that follows the prefix as typed; the page's aside waits. Nothing is drawn until both the code settings and the rules have answered (and, for someone who cannot connect GitHub, the organisation's people, to name who does). The Save that ends the steps leaves the page as built, its save bar saying what now happens. Connect and Install keep the project for Organisation › GitHub's Next (`code-back.ts`); arriving by Next, the focus goes to the step to take. */
@Component({
  selector: 'app-code-settings',
  imports: [
    Enter,
    ButtonDirective,
    CheckboxDirective,
    CodeEnvironments,
    CodeExample,
    CodeRules,
    Disclosure,
    FormField,
    Icon,
    InputDirective,
    LinkDirective,
    NgTemplateOutlet,
    RouterLink,
    SaveBar,
    SearchField,
  ],
  templateUrl: './code-section.html',
  styleUrls: ['./code-repositories.css', './github-steps.css'],
  styles: `
    :host {
      --field-width: 360px;
      --prefix-width: 240px;
      /* The narrowest column of the other repositories: the card holds as many as fit. */
      --repo-cell: 200px;
      display: block;
    }
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    /* Branch names and Environments: the section's parts, headed as the section is, 40 px under the card above. */
    .part,
    app-code-environments {
      margin-block-start: var(--space-40);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
      padding: var(--space-28);
    }
    .prefix {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    .prefix > input {
      flex: 0 1 var(--prefix-width);
      min-inline-size: 0;
    }
    .quiet {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .connected {
      padding-block-end: var(--space-20);
      box-shadow: var(--divider-below);
    }
    .connected b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
    }
    .saved {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
    }
    .saved app-icon {
      color: var(--chip-ok);
    }
    .read-field {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
    }
    .read {
      margin: 0;
    }
    /* The example sits under the field as its hint does. */
    .example {
      margin-block-start: calc(var(--space-6) - var(--space-20));
      overflow-wrap: anywhere;
    }
    /* The steps (code settings setup design): their words at a reading measure, the ticks and the save bar inside step 2. */
    .steps .words {
      max-inline-size: 70ch;
      margin-block-start: var(--space-2);
    }
    /* A link in a step's sentence is in the sentence's size (the app's link is 13 px, for links that stand alone). */
    .steps .words:not(.not-listed) a {
      font-size: var(--fs-body);
      line-height: var(--lh-body);
    }
    .steps .others {
      margin-block-start: var(--space-16);
    }
    .steps .not-listed {
      margin-block-start: var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .step b[tabindex]:focus {
      outline: none;
    }
    /* Two stacks from 844 px of sheet (settings-width option 3, the owner's choice of 2026-12-14): GitHub then Branch names, beside Environments then Rules, each column as tall as its own parts, so no gap opens under a short card. */
    @container sheet (width >= 844px) {
      section {
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        column-gap: var(--space-40);
        align-items: start;
      }
      .half > app-code-environments,
      .half > .on-issue {
        margin-block-start: 0;
      }
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-20) var(--space-16);
      }
    }
  `,
})
export class CodeSettingsSection implements HasDraft {
  protected readonly store = inject(SettingsStore);
  protected readonly code = inject(CodeStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locale = inject(LOCALE_ID);
  private readonly confirm = inject(ConfirmDialog);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  /** Opened by Organisation › GitHub's Next: the focus goes to the step to take, once both reads answered. The settings page draws its outlet once it has read the settings, so the section may be made after the navigation ended: then the last one is the one that came here. */
  private readonly fromNext = (() => {
    const router = inject(Router);
    const came = router.currentNavigation() ?? router.lastSuccessfulNavigation();
    return came?.extras.state?.[CODE_NEXT] === true;
  })();
  /** The project's key, from the settings shown. */
  protected readonly key = computed(() => this.store.project()?.key ?? '');
  protected readonly orgAdmin = computed(() =>
    ['Owner', 'Admin'].includes(this.session.role() ?? ''),
  );
  /** The organisation's people, read only to name who connects GitHub for someone who cannot. */
  private readonly people = signal<readonly UserListItem[]>([]);
  /** Who connects GitHub: the organisation's Owners, then its Admins, none disabled, at most two by name ("Anna K.", "Anna K. or Jan S.", "Anna K., Jan S., or another organisation Admin"), so the sentence never grows with the organisation; "an organisation Owner or Admin" when none could be read. */
  protected readonly who = computed(() => {
    const names = this.people()
      .filter((one) => one.disabledAt === null && one.organisationRole !== 'Member')
      .sort((a, b) => +(b.organisationRole === 'Owner') - +(a.organisationRole === 'Owner'))
      .map((one) => one.name);
    if (!names.length) return $localize`an organisation Owner or Admin`;
    const named =
      names.length > 2 ? [...names.slice(0, 2), $localize`another organisation Admin`] : names;
    return new Intl.ListFormat(this.locale, { type: 'disjunction' }).format(named);
  });
  /** The same at the start of a sentence. */
  protected readonly Who = computed(() => this.who().charAt(0).toUpperCase() + this.who().slice(1));
  /** The steps, while the project has nothing set up and both reads answered. */
  protected readonly steps = computed(() => this.fresh() === this.key() && this.bare(this.key()));
  /** The project has a ticked repository: environments and the suggested rules wait for one. */
  protected readonly ticks = computed(
    () => this.code.project(this.key())?.repositories.some((repo) => repo.used) ?? false,
  );
  /** The installation was lost: the App is there, not installed, and the project had set things up (its ticks, hidden while GitHub does not let wilco read them, its environments or its rules). */
  protected readonly lost = computed(() => {
    const code = this.code.project(this.key());
    return (
      code?.connection.state === 'created' &&
      (code.hiddenTicks ||
        code.environments.length > 0 ||
        (this.code.rules(this.key())?.rules.length ?? 0) > 0)
    );
  });
  /** The Save that ended the steps, while GitHub is heard (suspended, nothing is): the save bar says what now happens. */
  private readonly firstSave = signal(false);
  protected readonly savedWords = computed(() =>
    this.firstSave()
      ? $localize`Saved. From now on, branches, pull requests and commits that name a ${this.store.project()?.name ?? ''}:project: issue show on it.`
      : null,
  );
  protected readonly saving = signal(false);
  /** The prefix as typed, for the example under the field; null until the person types. */
  protected readonly typedPrefix = signal<string | null>(null);
  /** The example's issue number: 221, or a hundred past the project's next issue once the project comes near it, so the example never names a real issue. */
  protected readonly exampleNumber = computed(() =>
    Math.max(221, (this.code.project(this.key())?.nextIssueNumber ?? 0) + 100),
  );
  /** "Copy branch name"'s example with the prefix shown (or typed), the project's key and an invented title. */
  protected readonly branchExample = computed(() =>
    branchName(
      this.typedPrefix() ?? this.code.project(this.key())?.branchPrefix ?? '',
      `${this.key()}-${this.exampleNumber()}`,
      $localize`Signature pad draws off-centre`,
    ),
  );
  protected readonly prefixError = signal<string | null>(null);
  /** One item per prefix save, so "Saved" enters (and is said) again each time. */
  protected readonly saves = signal<readonly number[]>([]);
  private saveCount = 0;
  private savingPrefix = false;

  /** The project whose fresh read has answered for the person signed in: nothing is drawn before it, so an older read of the store (another page's, another person's) never shows here. */
  protected readonly fresh = signal<string | null>(null);
  /** The person's own ticks not saved yet, by repository (ticked or not), laid over whatever is stored now: a set read again (a conflict, a saved rule) keeps another person's change. Null while there are none. */
  private readonly draft = signal<ReadonlyMap<string, boolean> | null>(null);
  /** The last save worked and nothing was ticked since: the save bar stays with "Saved". */
  protected readonly saved = signal(false);
  /** The other repositories' fold, and the filter's words. */
  protected readonly othersOpen = signal(false);
  protected readonly filter = signal('');
  /** The rows stand where the stored ticks put them: a tick moves no row until it is saved. */
  protected readonly lists = computed(() => {
    const repos = this.code.project(this.key())?.repositories ?? [];
    const used = repos.filter((repo) => repo.used);
    const others = repos.filter((repo) => !repo.used);
    const filters = others.length >= FILTER_FROM;
    // The filter applies only while its field shows: a Save that leaves eight others takes both away.
    const typed = filters ? this.filter().trim().toLowerCase() : '';
    return {
      used,
      others,
      typed,
      matching: typed
        ? others.filter((repo) => this.short(repo.fullName).toLowerCase().includes(typed))
        : others,
      /** Folded behind one line only when the project uses something and the others need the filter. */
      folds: used.length > 0 && others.length >= FILTER_FROM,
      filters,
    };
  });
  /** A tick differs from what is stored. */
  readonly dirty = computed(() => {
    const draft = this.draft();
    return (
      draft !== null &&
      (this.code.project(this.key())?.repositories ?? []).some(
        (repo) => (draft.get(repo.id) ?? repo.used) !== repo.used,
      )
    );
  });
  protected readonly personId = computed(() => this.session.person()?.id);

  constructor() {
    effect(() => {
      const key = this.key();
      this.personId();
      untracked(() => {
        this.fresh.set(null);
        this.typedPrefix.set(null);
        this.othersOpen.set(false);
        this.filter.set('');
        this.draft.set(null);
        this.saved.set(false);
        this.firstSave.set(false);
        if (key) void trackPending(this.tasks, () => this.read(key));
      });
    });
    // While the reads are on their way and while the steps show, the page draws no aside: What this changes comes with the page as built.
    effect(() => this.store.asideHidden.set(this.fresh() !== this.key() || this.steps()));
    this.destroyRef.onDestroy(() => this.store.asideHidden.set(false));
    if (this.fromNext) {
      const wait = effect(() => {
        if (this.fresh() !== this.key()) return;
        wait.destroy();
        afterNextRender(
          () =>
            (
              (this.steps() && this.host.querySelector<HTMLElement>('#settings-code-step-2')) ||
              this.host.querySelector<HTMLElement>('#settings-code-heading')
            )?.focus(),
          { injector: this.injector },
        );
      });
    }
    warnBeforeUnload(this.dirty);
  }

  /** The code settings and the rules, both answered before anything is drawn; then, while the steps would show to someone who cannot connect GitHub, the people who can. */
  private async read(key: string): Promise<void> {
    await Promise.all([this.code.loadProject(key, true), this.code.loadRules(key)]);
    if (key !== this.key()) return;
    if (this.bare(key) && !this.orgAdmin()) {
      const answer = await this.api.get('/users', userListSchema);
      this.people.set(answer.ok ? answer.data : []);
    }
    if (key === this.key()) this.fresh.set(key);
  }

  /** Nothing set up: a live project with no ticked repository (shown or hidden), no environment and no rule. A rules read that failed is not nothing: the page says it could not read them. */
  private bare(key: string): boolean {
    const code = this.code.project(key);
    const rules = this.code.rules(key);
    return (
      !!code &&
      !!rules &&
      !this.store.project()?.archivedAt &&
      !code.repositories.some((repo) => repo.used) &&
      !code.hiddenTicks &&
      !code.environments.length &&
      !rules.rules.length
    );
  }

  /** Connect GitHub and Install it on GitHub (and the page's way to Organisation › GitHub while not connected): the project is kept for the Next there. */
  protected keepForNext(): void {
    keepCodeBack({ key: this.key(), name: this.store.project()?.name ?? this.key() });
  }

  /** A Save on its way is not unsaved: it goes on after the page is left (a refusal still says so in a toast). */
  canLeave(): boolean | Promise<boolean> {
    return askToLeave(this.confirm, this.dirty(), this.saving());
  }

  protected load(): void {
    const key = this.key();
    void trackPending(this.tasks, () => this.read(key));
  }

  protected short(fullName: string): string {
    return fullName.slice(fullName.indexOf('/') + 1);
  }

  /** The box as ticked now, saved or not. */
  protected ticked(repo: CodeRepository): boolean {
    return this.draft()?.get(repo.id) ?? repo.used;
  }

  /** A used row's words: "Removed when you save" once unticked, else what wilco reads there; then who else uses it, for an Admin. */
  protected repoWords(repo: CodeRepository): string {
    const read = this.code
      .project(this.key())
      ?.environments.some((env) => env.repositoryId === repo.id);
    const words = !this.ticked(repo)
      ? $localize`Removed when you save`
      : read
        ? $localize`Branches, pull requests and the environments’ branches`
        : $localize`Branches and pull requests`;
    const also = this.store.editable() ? this.usedBy(repo) : '';
    return also ? `${words} · ${also}` : words;
  }

  /** Another repository's words: "Added when you save" once ticked, with who else uses it ("Added when you save · Also used by Depot floor"), else who uses it. */
  protected otherWords(repo: CodeRepository): string {
    const also = this.usedBy(repo, this.ticked(repo));
    if (!this.ticked(repo)) return also;
    return also ? `${$localize`Added when you save`} · ${also}` : $localize`Added when you save`;
  }

  /** "Used by Depot floor", "Also used by Depot floor" once this project ticks it too, "another project" for one the reader cannot read; empty when no other project ticks it. */
  protected usedBy(repo: CodeRepository, also = repo.used): string {
    const names = repo.usedBy.filter((name) => name !== null);
    const hidden = repo.usedBy.length - names.length;
    if (hidden === 1) names.push($localize`another project`);
    else if (hidden > 1) names.push($localize`other projects`);
    if (!names.length) return '';
    const list = new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(names);
    return also ? $localize`Also used by ${list}:projects:` : $localize`Used by ${list}:projects:`;
  }

  /** The name split around the filter's words, which the template marks. */
  protected parts(fullName: string): readonly [string, string, string] {
    const name = this.short(fullName);
    const typed = this.lists().typed;
    const at = typed ? name.toLowerCase().indexOf(typed) : -1;
    return at < 0
      ? [name, '', '']
      : [name.slice(0, at), name.slice(at, at + typed.length), name.slice(at + typed.length)];
  }

  /** Marks a tick: nothing is saved until Save. A tick undone by hand is dropped, so it never undoes another person's change read later. */
  protected tick(id: string, on: boolean): void {
    const draft = new Map(this.draft());
    const stored = this.code.project(this.key())?.repositories.find((repo) => repo.id === id);
    if (on === stored?.used) draft.delete(id);
    else draft.set(id, on);
    this.draft.set(draft);
    this.saved.set(false);
    this.firstSave.set(false);
  }

  /** Sends the whole set once (what is stored with the person's ticks over it), with the version shown; the rows then move to where they now belong. A refused or failed save keeps the ticks. */
  protected async save(): Promise<void> {
    const key = this.key();
    if (!this.dirty() || this.saving()) return;
    // Named when the save fails after the person left this project's Code, which may be for another project's (review-phone minor 5).
    const name = this.store.project()?.name ?? key;
    const repos = this.code.project(key)?.repositories ?? [];
    const fromSteps = this.steps();
    this.saving.set(true);
    const stood = measure(this.host);
    const outcome = await this.code.saveRepositories(
      key,
      repos.filter((repo) => this.ticked(repo)).map((repo) => repo.id),
    );
    this.saving.set(false);
    if (outcome.ok) {
      this.draft.set(null);
      this.saved.set(true);
      this.firstSave.set(fromSteps && this.code.project(key)?.connection.state === 'installed');
      // Every tick taken away on a project with nothing else: the steps come back, and the focus goes where they start again.
      const backToSteps = !fromSteps && this.steps();
      // The command moved the settings' version: General and Workflow read it again, unless the person has gone on to another project's settings.
      if (this.store.project()?.key === key) void this.store.load(key);
      // Left while the Save was on its way: no view to move or focus.
      if (this.destroyRef.destroyed) return;
      afterNextRender(
        () => {
          slide(this.host, stood);
          if (backToSteps) this.host.querySelector<HTMLElement>('#settings-code-step-2')?.focus();
        },
        { injector: this.injector },
      );
      return;
    }
    const words = refusalText(outcome, {
      // Left while the Save was on its way (another page, or another project's Code in this same section), the toast shows where Try again means nothing: it names the project (review-small m9, review-phone minor 5).
      failed:
        this.destroyRef.destroyed || this.store.project()?.key !== key
          ? $localize`The repositories were not saved. Tick them again in ${name}:project:’s Settings › Code.`
          : $localize`The repositories were not saved. Try again.`,
      // A repository taken away on GitHub since the page read them: the store read them again.
      gone: $localize`Not saved. The repositories changed on GitHub; here they are again.`,
      rules: { ...CODE_RULES, repository_in_use: this.inUse() },
    });
    if (words) this.toasts.show(words);
  }

  /** "Not saved. An environment reads dispatch-api.": the unticked repository an environment reads, by name. */
  private inUse(): string {
    const code = this.code.project(this.key());
    const read = code?.repositories.find(
      (repo) =>
        repo.used &&
        !this.ticked(repo) &&
        code.environments.some((env) => env.repositoryId === repo.id),
    );
    return read
      ? $localize`Not saved. An environment reads ${this.short(read.fullName)}:repository:.`
      : CODE_RULES['repository_in_use']!;
  }

  /** Puts the ticks back; the save bar goes, so focus goes to the first box. */
  protected discard(): void {
    this.draft.set(null);
    this.saved.set(false);
    this.firstSave.set(false);
    afterNextRender(() => this.host.querySelector<HTMLElement>('.wl-card input')?.focus(), {
      injector: this.injector,
    });
  }

  protected async savePrefix(field: HTMLInputElement): Promise<void> {
    const key = this.key();
    const typed = field.value.trim();
    const shown = this.code.project(key);
    if (!shown || typed === shown.branchPrefix || this.savingPrefix) return;
    if (!codeBranchPrefixSchema.safeParse(typed).success) {
      this.prefixError.set(PREFIX_ERROR);
      return;
    }
    this.savingPrefix = true;
    const outcome = await this.code.savePrefix(key, typed);
    this.savingPrefix = false;
    if (outcome.ok) {
      this.prefixError.set(null);
      this.saves.set([++this.saveCount]);
      if (this.store.project()?.key === key) void this.store.load(key);
      if (!this.destroyRef.destroyed) announcePolitely(this.injector, $localize`Saved`);
      return;
    }
    if (outcome.reason === 'invalid') {
      this.prefixError.set(PREFIX_ERROR);
      return;
    }
    const words = refusalText(outcome, {
      failed: $localize`The branch prefix was not saved. Try again.`,
      rules: CODE_RULES,
    });
    if (words) this.toasts.show(words);
  }
}
