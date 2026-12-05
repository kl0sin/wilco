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
import { branchName, codeBranchPrefixSchema, type CodeRepository } from '@wilco/contracts';
import { CodeStore } from '../code/code.store';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { ButtonDirective } from '../ui/atoms/button';
import { CheckboxDirective } from '../ui/atoms/checkbox';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';
import { FormField } from '../ui/molecules/form-field';
import { CodeEnvironments } from './code-environments';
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
/** A GitHub organisation or user name, as `codeConnectQuery` takes it. */
const ACCOUNT = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** Settings › Code and environments (code-and-releases design, "Settings › Code and environments"; round 1's Settings, round 2's aside): GitHub in its states (not connected: the two steps, "GitHub organisation" and "Create the GitHub App" for an organisation Owner or Admin; created: "Install it on GitHub"; installed: who it is connected as, when it was last heard, Manage on GitHub, and one tick per repository of the installation, saved at once; suspended: the same with GitHub's suspension said), then the project's branch prefix, saved on blur or Enter with the app's "Saved". Project Admins change it; everyone else reads it. Then the environments (`code-environments.ts`). Reads the code settings fresh on entering, so its version is the project's current one; after a save the settings are read again too, as both share that version. */
@Component({
  selector: 'app-code-settings',
  imports: [
    Enter,
    ButtonDirective,
    CheckboxDirective,
    CodeEnvironments,
    FormField,
    Icon,
    InputDirective,
    NgTemplateOutlet,
  ],
  templateUrl: './code-section.html',
  styles: `
    :host {
      /* The steps' marker and the gap after it: every text of the card starts after them. */
      --step-mark: var(--space-24);
      --step-gutter: calc(var(--step-mark) + var(--space-12));
      --field-width: 360px;
      --prefix-width: 240px;
      /* The hairline that joins the steps' markers, and the marker's own ring. */
      --step-line: 1px;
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
    .steps {
      display: flex;
      flex-direction: column;
      gap: var(--space-24);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .step {
      position: relative;
      display: grid;
      grid-template-columns: var(--step-mark) minmax(0, 1fr);
      column-gap: var(--space-12);
    }
    /* A hairline from one marker to the next: the steps read as one sequence. */
    .step:not(:last-child)::after {
      content: '';
      position: absolute;
      inset-block: calc(var(--step-mark) + var(--space-4)) calc(var(--space-4) - var(--space-24));
      inset-inline-start: calc(var(--step-mark) / 2 - var(--step-line) / 2);
      inline-size: var(--step-line);
      background: var(--hairline2);
    }
    .mark {
      display: grid;
      place-items: center;
      inline-size: var(--step-mark);
      block-size: var(--step-mark);
      border-radius: 50%;
      box-shadow: inset 0 0 0 var(--step-line) var(--hairline2);
      font-size: var(--fs-caption);
      line-height: 1;
      font-weight: var(--fw-semibold);
      font-variant-numeric: tabular-nums;
      color: var(--text3);
    }
    .current .mark {
      background: var(--ink);
      box-shadow: none;
      color: var(--on-ink);
    }
    .done .mark {
      color: var(--chip-ok);
    }
    .body {
      min-inline-size: 0;
    }
    /* The title's line is the marker's height, so both share one centre. */
    .body > b {
      display: block;
      line-height: var(--step-mark);
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .step:not(.current) .body > b {
      color: var(--text2);
    }
    .words {
      margin: 0;
      color: var(--text2);
    }
    .body > .act {
      margin-block-start: var(--space-16);
    }
    /* The organisation field and its button: the button's box on the field's box (under the label's line), the hint and the error under the field only. One column under 640. */
    .account-row {
      display: grid;
      grid-template-columns: minmax(0, var(--field-width)) max-content;
      align-items: start;
      gap: var(--space-12);
    }
    .account-row > a {
      margin-block-start: calc(var(--lh-body) + var(--space-6));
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
    .card > .quiet {
      margin-inline-start: var(--step-gutter);
    }
    .quiet {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text3);
    }
    .connected {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-12) var(--space-16);
      padding-block-end: var(--space-20);
      box-shadow: var(--divider-below);
    }
    .connected p {
      margin: 0;
    }
    .connected b {
      color: var(--text);
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
    }
    h3:not(.part) {
      margin: 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-semibold);
    }
    .repos {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      margin: calc(var(--space-12) - var(--space-20)) 0 0;
      padding: 0;
      list-style: none;
    }
    .repos label,
    .repos li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-4) var(--space-10);
      min-block-size: var(--control-md);
    }
    small {
      flex-basis: 100%;
      padding-inline-start: calc(var(--space-24) + var(--space-2));
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .repos li:not(:has(label)) small {
      padding: 0;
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
    @media (width < 640px) {
      .card {
        padding: var(--space-20) var(--space-16);
      }
      .account-row {
        grid-template-columns: minmax(0, 1fr);
      }
      .account-row > a {
        margin-block-start: 0;
      }
      .act > a {
        inline-size: 100%;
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
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  /** The project's key, from the settings shown. */
  protected readonly key = computed(() => this.store.project()?.key ?? '');
  /** "GitHub must reach this install over HTTPS, at …": the address this page is served from (the contract carries no base URL before a connection). */
  protected readonly host = location.host;
  protected readonly orgAdmin = computed(() =>
    ['Owner', 'Admin'].includes(this.session.role() ?? ''),
  );
  protected readonly account = signal('');
  protected readonly accountError = signal<string | null>(null);
  protected readonly connectUrl = computed(() => {
    const account = this.account();
    return `/api/v1/code/github/connect?project=${encodeURIComponent(this.key())}${account ? `&account=${encodeURIComponent(account)}` : ''}`;
  });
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
  private readonly personId = computed(() => this.session.person()?.id);

  constructor() {
    effect(() => {
      const key = this.key();
      this.personId();
      untracked(() => {
        this.fresh.set(null);
        this.typedPrefix.set(null);
        if (key) void this.code.loadProject(key, true).then(() => this.fresh.set(key));
      });
    });
  }

  protected load(): void {
    void this.code.loadProject(this.key(), true);
  }

  protected short(fullName: string): string {
    return fullName.slice(fullName.indexOf('/') + 1);
  }

  /** "Since Thu 12 Nov · last heard from GitHub 2 minutes ago". */
  protected heard(since: string | null, last: string | null): string {
    const now = this.now();
    const parts: string[] = [];
    if (since) {
      const at = new Date(since);
      const part = (options: Intl.DateTimeFormatOptions) =>
        new Intl.DateTimeFormat(this.locale, options).format(at);
      const day = `${part({ weekday: 'short' })} ${at.getDate()} ${part({ month: 'short' })}`;
      parts.push($localize`Since ${day}:day:`);
    }
    if (last)
      parts.push(
        $localize`last heard from GitHub ${relativeTime(new Date(last), now, this.locale)}:ago:`,
      );
    return parts.join(' · ');
  }

  protected repoWords(repo: CodeRepository, project: string): string {
    if (!repo.used) return $localize`Installed, not used by ${project}:project:`;
    const read = this.code
      .project(this.key())
      ?.environments.some((env) => env.repositoryId === repo.id);
    return read
      ? $localize`Branches, pull requests and the environments’ branches`
      : $localize`Branches and pull requests`;
  }

  /** "Create the GitHub App" is a plain link to wilco's connect page; a name GitHub cannot have is said under the field instead. */
  protected connect(event: Event): void {
    const account = this.account();
    if (account && !ACCOUNT.test(account)) {
      event.preventDefault();
      this.accountError.set($localize`A GitHub name has letters, digits and hyphens only.`);
    } else this.accountError.set(null);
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
