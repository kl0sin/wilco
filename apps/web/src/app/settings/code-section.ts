import {
  Component,
  Injector,
  LOCALE_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { branchName, codeBranchPrefixSchema, type CodeRepository } from '@wilco/contracts';
import { CodeStore } from '../code/code.store';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { SearchField } from '../ui/atoms/search-field';
import { Disclosure } from '../ui/molecules/disclosure';
import { FormField } from '../ui/molecules/form-field';
import { CodeEnvironments } from './code-environments';
import { CodeRules } from './code-rules';
import { refusalText } from './refusals';
import { SettingsStore } from './settings.store';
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

/** Settings › Code and environments (code-and-releases design, "Settings › Code and environments"; round 1's Settings, round 2's aside; code rules design, "GitHub moves to the organisation"): GitHub is connected in Organisation › GitHub (`org-github-section.ts`), so here it is one line while it is not ("GitHub is not connected yet." with a link there for an organisation Owner or Admin, "An organisation admin connects GitHub." for others); connected: the account, the suspension when GitHub said so, then the repositories the project uses first, each with what wilco reads there, and the others of the installation behind one line, "Other repositories on dispatch-team", which opens a filter (from nine) and the list in as many columns as the card holds; open as a plain list while the project uses nothing or there are eight or fewer (github-polish prototype, option C "Folded"). A tick saves at once and a row stays where it is until the next visit. An Admin sees which other projects tick a repository ("Used by Depot floor", "Also used by…", "another project" when they cannot read it); suspended: the same with GitHub's suspension said), then the project's branch prefix, saved on blur or Enter with the app's "Saved". Project Admins change it; everyone else reads it. Then the environments (`code-environments.ts`) and the rules that move issues with their code (`code-rules.ts`), which stand beside GitHub and the branch prefix from 844 px of sheet. Reads the code settings fresh on entering, so its version is the project's current one; after a save the settings are read again too, as both share that version. */
@Component({
  selector: 'app-code-settings',
  imports: [
    Enter,
    ButtonDirective,
    CheckboxDirective,
    CodeEnvironments,
    CodeRules,
    Disclosure,
    FormField,
    Icon,
    InputDirective,
    LinkDirective,
    NgTemplateOutlet,
    RouterLink,
    SearchField,
  ],
  templateUrl: './code-section.html',
  styleUrl: './code-repositories.css',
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
    /* Two stacks from 844 px of sheet (settings-width option 3, the owner's choice of 2026-12-14): GitHub then Branch names, beside Environments then Rules, each column as tall as its own parts, so no gap opens under a short card. */
    @container sheet (width >= 844px) {
      section {
        display: grid;
        grid-auto-columns: minmax(0, 1fr);
        grid-auto-flow: column;
        column-gap: var(--space-40);
        align-items: start;
      }
      .half > app-code-environments {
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
export class CodeSettingsSection {
  protected readonly store = inject(SettingsStore);
  protected readonly code = inject(CodeStore);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly locale = inject(LOCALE_ID);
  /** The project's key, from the settings shown. */
  protected readonly key = computed(() => this.store.project()?.key ?? '');
  protected readonly orgAdmin = computed(() =>
    ['Owner', 'Admin'].includes(this.session.role() ?? ''),
  );
  protected readonly saving = signal(false);
  /** The prefix as typed, for the example under the field; null until the person types. */
  protected readonly typedPrefix = signal<string | null>(null);
  /** "Copy branch name"'s example with the prefix shown (or typed), the project's key and an invented title. */
  protected readonly branchExample = computed(() =>
    branchName(
      this.typedPrefix() ?? this.code.project(this.key())?.branchPrefix ?? '',
      `${this.key()}-221`,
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
  /** The repositories the project used when this visit read them: they lead the list, and a tick moves no row until the next visit. */
  private readonly leading = signal<ReadonlySet<string>>(new Set());
  /** The other repositories' fold, and the filter's words. */
  protected readonly othersOpen = signal(false);
  protected readonly filter = signal('');
  protected readonly lists = computed(() => {
    const repos = this.code.project(this.key())?.repositories ?? [];
    const leading = this.leading();
    const used = repos.filter((repo) => leading.has(repo.id));
    const others = repos.filter((repo) => !leading.has(repo.id));
    const typed = this.filter().trim().toLowerCase();
    return {
      used,
      others,
      matching: typed
        ? others.filter((repo) => this.short(repo.fullName).toLowerCase().includes(typed))
        : others,
      /** Folded behind one line only when the project uses something and the others need the filter. */
      folds: used.length > 0 && others.length >= FILTER_FROM,
      filters: others.length >= FILTER_FROM,
      /** Something is ticked now, wherever its row stands: "None yet" goes at the first tick. */
      ticked: repos.some((repo) => repo.used),
    };
  });
  private readonly personId = computed(() => this.session.person()?.id);

  constructor() {
    effect(() => {
      const key = this.key();
      this.personId();
      untracked(() => {
        this.fresh.set(null);
        this.typedPrefix.set(null);
        this.othersOpen.set(false);
        this.filter.set('');
        if (key)
          void this.code.loadProject(key, true).then(() => {
            const used = this.code.project(key)?.repositories.filter((repo) => repo.used) ?? [];
            this.leading.set(new Set(used.map((repo) => repo.id)));
            this.fresh.set(key);
          });
      });
    });
  }

  protected load(): void {
    void this.code.loadProject(this.key(), true);
  }

  protected short(fullName: string): string {
    return fullName.slice(fullName.indexOf('/') + 1);
  }

  /** A leading row's words: what wilco reads there ("Not used by Dispatch" once unticked), then who else uses it, for an Admin. */
  protected repoWords(repo: CodeRepository, project: string): string {
    const read = this.code
      .project(this.key())
      ?.environments.some((env) => env.repositoryId === repo.id);
    const words = !repo.used
      ? $localize`Not used by ${project}:project:`
      : read
        ? $localize`Branches, pull requests and the environments’ branches`
        : $localize`Branches and pull requests`;
    const also = this.store.editable() ? this.usedBy(repo) : '';
    return also ? `${words} · ${also}` : words;
  }

  /** "Used by Depot floor", "Also used by Depot floor" once this project ticks it too, "another project" for one the reader cannot read; empty when no other project ticks it. */
  protected usedBy(repo: CodeRepository): string {
    const names = repo.usedBy.filter((name) => name !== null);
    const hidden = repo.usedBy.length - names.length;
    if (hidden === 1) names.push($localize`another project`);
    else if (hidden > 1) names.push($localize`other projects`);
    if (!names.length) return '';
    const list = new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(names);
    return repo.used
      ? $localize`Also used by ${list}:projects:`
      : $localize`Used by ${list}:projects:`;
  }

  /** The name split around the filter's words, which the template marks. */
  protected parts(fullName: string): readonly [string, string, string] {
    const name = this.short(fullName);
    const typed = this.filter().trim().toLowerCase();
    const at = typed ? name.toLowerCase().indexOf(typed) : -1;
    return at < 0
      ? [name, '', '']
      : [name.slice(0, at), name.slice(at, at + typed.length), name.slice(at + typed.length)];
  }

  /** Saves the ticks at once; a refused or failed save puts the box back to what is stored. */
  protected async tick(id: string, box: HTMLInputElement): Promise<void> {
    const key = this.key();
    const used = box.checked;
    const repos = this.code.project(key)?.repositories ?? [];
    const ids = repos.filter((repo) => (repo.id === id ? used : repo.used)).map((repo) => repo.id);
    this.saving.set(true);
    const outcome = await this.code.saveRepositories(key, ids);
    this.saving.set(false);
    if (outcome.ok) {
      void this.store.load(key);
      return;
    }
    box.checked =
      this.code.project(key)?.repositories.find((repo) => repo.id === id)?.used ?? !used;
    const words = refusalText(outcome, {
      failed: $localize`The repositories were not saved. Try again.`,
      rules: CODE_RULES,
    });
    if (words) this.toasts.show(words);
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
      announcePolitely(this.injector, $localize`Saved`);
      void this.store.load(key);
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
