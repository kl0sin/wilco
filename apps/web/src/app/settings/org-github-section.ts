import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CodeStore } from '../code/code.store';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { RadioDirective } from '../ui/atoms/radio';
import { ConfirmDialog } from '../ui/molecules/confirm-dialog';
import { FormField } from '../ui/molecules/form-field';
import { GithubDeliveries, GithubFacts } from './github-health';

/** A GitHub organisation or user name, as `codeConnectQuery` takes it. */
const ACCOUNT = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** Organisation › GitHub (code rules design, "GitHub moves to the organisation"; owner, 2026-12-11): the GitHub App is connected once, here, by an organisation Owner or Admin. Not connected: the two steps; step 1 asks where the App is created, a required choice (github-setup prototype, option 1, owner 2026-12-15): "A GitHub organisation" (chosen first, with its login) or "My own GitHub account", and its button names the target ("Create the app on dispatch-team"). Created: on which account, "your own account" when GitHub said it is a person's, then "Install it on GitHub", and "Create it on another account" brings the choice back with what it replaces and "Keep the app on …". Installed: who it is connected as, since when, Manage on GitHub, the connection's health (Last heard, Last failed: `github-health.ts`, next-020 option B, the owner's pick of 2026-12-12), then every repository wilco hears with the projects that use it ("Used by Dispatch and Depot floor") and "Move to another GitHub account…", which asks first and then brings the choice back (a new App replaces the old one when GitHub creates it; projects keep their ticks); suspended: the same with GitHub's suspension said. The steps and the connected card are the ones Settings › Code and environments had (github-polish prototype); each project ticks its own repositories there. Under the card, Recent deliveries as GitHub saw them. Reads the connection fresh on entering, then its health, for an organisation Owner or Admin with an App installed or suspended only (GitHub may take seconds to answer it: "Reading GitHub’s deliveries…" meanwhile); never on a timer. */
@Component({
  selector: 'app-org-github-section',
  imports: [
    ButtonDirective,
    FormField,
    GithubDeliveries,
    GithubFacts,
    Icon,
    InputDirective,
    LinkDirective,
    RadioDirective,
  ],
  templateUrl: './org-github-section.html',
  styleUrl: './code-repositories.css',
  styles: `
    :host {
      /* The steps' marker and the gap after it: every text of the card starts after them. */
      --step-mark: var(--space-24);
      --step-gutter: calc(var(--step-mark) + var(--space-12));
      --field-width: 360px;
      /* The hairline that joins the steps' markers, and the marker's own ring. */
      --step-line: 1px;
      /* The radio's dot and the gap after it. */
      --radio-gutter: calc(16px + var(--space-10));
      display: block;
    }
    h2 {
      margin: 0;
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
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
    .words b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .words.keep {
      margin-block-start: var(--space-8);
    }
    .keep [appLink] {
      font-size: inherit;
      line-height: inherit;
    }
    .body > .again {
      margin-block-start: var(--space-8);
    }
    /* Where the App is created: two radios, the organisation's login under its own (github-setup prototype, option 1). */
    .where {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      margin: var(--space-16) 0 0;
      padding: 0;
      border: 0;
      min-inline-size: 0;
    }
    .where legend {
      margin-block-end: var(--space-8);
      padding: 0;
      font-weight: var(--fw-semibold);
    }
    .choice {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-block-size: var(--space-24);
      cursor: pointer;
    }
    /* Under its radio, lined up with the radio's words. */
    .account {
      max-inline-size: calc(var(--field-width) + var(--radio-gutter));
      margin-block: var(--space-4) var(--space-8);
      padding-inline-start: var(--radio-gutter);
    }
    .why {
      margin: var(--space-12) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .move {
      padding-block-start: var(--space-16);
      box-shadow: var(--divider);
    }
    ol + .quiet {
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
    app-github-deliveries {
      margin-block-start: var(--space-32);
    }
    /* Connected, from 1296 px of sheet (settings-width option 3, the owner's choice of 2026-12-14): the connection's card and Recent deliveries beside it, two stacks under the heading and the lead. Not before: in a column under 600 px the deliveries leave their table for two lines a row. */
    @container sheet (width >= 1296px) {
      section:has(> app-github-deliveries) {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        column-gap: var(--space-40);
        align-items: start;
      }
      section > h2,
      section > .lead {
        grid-column: 1 / -1;
      }
      app-github-deliveries {
        margin-block-start: 0;
      }
    }
    /* A repository's projects sit under its name: no tick to line up with here. */
    .repos small {
      padding: 0;
    }
    @media (width < 640px) {
      .card {
        padding: var(--space-20) var(--space-16);
      }
      .act > a {
        inline-size: 100%;
      }
    }
  `,
})
export class OrgGithubSection {
  protected readonly code = inject(CodeStore);
  private readonly session = inject(SessionStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly confirm = inject(ConfirmDialog);
  private readonly accountField = viewChild<FormField>('accountField');
  /** "GitHub must reach this install over HTTPS, at …": the address this page is served from. */
  protected readonly host = location.host;
  /** Where the App is created: a GitHub organisation (its login in `account`) or the person's own account. */
  protected readonly kind = signal<'org' | 'own'>('org');
  protected readonly account = signal('');
  protected readonly accountError = signal<string | null>(null);
  /** The choice shown again while an App exists ("Create it on another account", "Move to another GitHub account…"). */
  protected readonly choosing = signal(false);
  /** The connect page: the organisation's login, or none for the person's own account. */
  protected readonly connectUrl = computed(() => {
    const account = this.kind() === 'org' ? this.account() : '';
    return `/api/v1/code/github/connect${account ? `?account=${encodeURIComponent(account)}` : ''}`;
  });
  /** The button names where the App goes. */
  protected readonly createWords = computed(() => {
    const account = this.account();
    if (this.kind() === 'own') return $localize`Create the app on your account`;
    return account
      ? $localize`Create the app on ${account}:account:`
      : $localize`Create the app on the organisation`;
  });
  /** True once this visit's read answered: an older read never shows here. */
  protected readonly fresh = signal(false);
  /** The read was refused: the reader is not an organisation Owner or Admin. */
  protected readonly refused = signal(false);

  /** True once this visit's health read answered. */
  private readonly healthFresh = signal(false);
  protected readonly health = computed(() =>
    this.healthFresh() ? this.code.githubHealth() : undefined,
  );
  /** Try again on the deliveries is on its way. */
  protected readonly healthBusy = signal(false);

  constructor() {
    void this.load();
  }

  /** The newest load(): an older one's answers are left (Try again while a read is on its way). */
  private loadRun = 0;

  protected async load(): Promise<void> {
    const run = ++this.loadRun;
    this.fresh.set(false);
    this.healthFresh.set(false);
    const answer = await this.code.loadGithub();
    if (run !== this.loadRun) return;
    this.refused.set(answer === 403);
    this.fresh.set(this.session.person() !== null);
    const state = this.code.github()?.connection.state;
    const mayRead = ['Owner', 'Admin'].includes(this.session.role() ?? '');
    if (!mayRead || (state !== 'installed' && state !== 'suspended')) return;
    await this.code.loadGithubHealth();
    if (run === this.loadRun) this.healthFresh.set(true);
  }

  /** Try again on the deliveries. Its button goes with an answer (a new one comes with another failure): focus, if it fell to the page, goes to the new Try again or to the deliveries' heading. */
  protected async readHealth(): Promise<void> {
    if (this.healthBusy()) return;
    this.healthBusy.set(true);
    await this.code.loadGithubHealth();
    this.healthBusy.set(false);
    afterNextRender(
      () => {
        const at = document.activeElement;
        if (at && at !== document.body && at.isConnected) return;
        const deliveries = this.el.querySelector('app-github-deliveries');
        (
          deliveries?.querySelector<HTMLElement>('.says button') ??
          deliveries?.querySelector<HTMLElement>('h3')
        )?.focus();
      },
      { injector: this.injector },
    );
  }

  protected short(fullName: string): string {
    return fullName.slice(fullName.indexOf('/') + 1);
  }

  /** "Used by Dispatch and Depot floor", "another project" for one the reader cannot read, "Not used by any project yet". */
  protected usedBy(projects: readonly (string | null)[]): string {
    const names = projects.filter((name) => name !== null);
    const hidden = projects.length - names.length;
    if (hidden === 1) names.push($localize`another project`);
    else if (hidden > 1) names.push($localize`other projects`);
    if (!names.length) return $localize`Not used by any project yet`;
    const list = new Intl.ListFormat(this.locale, { type: 'conjunction' }).format(names);
    return $localize`Used by ${list}:projects:`;
  }

  /** "Since Thu 12 Nov". */
  protected since(since: string): string {
    const at = new Date(since);
    const part = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(this.locale, options).format(at);
    const day = `${part({ weekday: 'short' })} ${at.getDate()} ${part({ month: 'short' })}`;
    return $localize`Since ${day}:day:`;
  }

  protected choose(kind: 'org' | 'own'): void {
    this.kind.set(kind);
    this.accountError.set(null);
  }

  /** "Create the app on …" is a plain link to wilco's connect page; for an organisation, a missing login or one GitHub cannot have is said under the field instead. */
  protected connect(event: Event): void {
    const account = this.account();
    const error =
      this.kind() === 'own'
        ? null
        : !account
          ? $localize`Type the organisation’s GitHub login.`
          : ACCOUNT.test(account)
            ? null
            : $localize`A GitHub login has letters, digits and hyphens only.`;
    this.accountError.set(error);
    if (!error) return;
    event.preventDefault();
    this.accountField()?.focus();
  }

  /** "Create it on another account": the choice comes back, focus on the chosen radio. */
  protected chooseAgain(): void {
    this.choosing.set(true);
    this.focusAfterRender('input[name="account-kind"]:checked');
  }

  /** "Keep the app on …": the created or connected state comes back, focus on the button that offered another account. */
  protected keep(): void {
    this.choosing.set(false);
    this.accountError.set(null);
    this.focusAfterRender('.again');
  }

  /** "Move to another GitHub account…": asks first (Cancel focused), then brings the choice back. */
  protected async move(account: string): Promise<void> {
    const yes = await this.confirm.confirm({
      heading: $localize`Move to another GitHub account?`,
      body: $localize`You create a new app on the other account. It replaces the app on ${account}:account:.`,
      more: [
        $localize`From then until you install the new app, wilco hears nothing from GitHub.`,
        $localize`Projects keep their repositories. One the new app can read comes back by itself. A repository new to wilco waits until a project ticks it.`,
      ],
      action: $localize`Choose the account`,
      tone: 'default',
    });
    if (yes) this.chooseAgain();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.el.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
