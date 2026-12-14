import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { CodeStore } from '../code/code.store';
import { SessionStore } from '../session/session.store';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { InputDirective } from '../ui/atoms/input';
import { FormField } from '../ui/molecules/form-field';
import { GithubDeliveries, GithubFacts } from './github-health';

/** A GitHub organisation or user name, as `codeConnectQuery` takes it. */
const ACCOUNT = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** Organisation › GitHub (code rules design, "GitHub moves to the organisation"; owner, 2026-12-11): the GitHub App is connected once, here, by an organisation Owner or Admin. Not connected: the two steps, "GitHub organisation" and "Create the GitHub App"; created: "Install it on GitHub"; installed: who it is connected as, since when, Manage on GitHub, the connection's health (Last heard, Last failed: `github-health.ts`, next-020 option B, the owner's pick of 2026-12-12), then every repository wilco hears with the projects that use it ("Used by Dispatch and Depot floor"); suspended: the same with GitHub's suspension said. The steps and the connected card are the ones Settings › Code and environments had (github-polish prototype); each project ticks its own repositories there. Under the card, Recent deliveries as GitHub saw them. Reads the connection fresh on entering, then its health, for an organisation Owner or Admin with an App installed or suspended only (GitHub may take seconds to answer it: "Reading GitHub’s deliveries…" meanwhile); never on a timer. */
@Component({
  selector: 'app-org-github-section',
  imports: [
    ButtonDirective,
    FormField,
    GithubDeliveries,
    GithubFacts,
    Icon,
    InputDirective,
    NgTemplateOutlet,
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
export class OrgGithubSection {
  protected readonly code = inject(CodeStore);
  private readonly session = inject(SessionStore);
  private readonly locale = inject(LOCALE_ID);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  /** "GitHub must reach this install over HTTPS, at …": the address this page is served from. */
  protected readonly host = location.host;
  protected readonly account = signal('');
  protected readonly accountError = signal<string | null>(null);
  protected readonly connectUrl = computed(() => {
    const account = this.account();
    return `/api/v1/code/github/connect${account ? `?account=${encodeURIComponent(account)}` : ''}`;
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

  /** "Create the GitHub App" is a plain link to wilco's connect page; a name GitHub cannot have is said under the field instead. */
  protected connect(event: Event): void {
    const account = this.account();
    if (account && !ACCOUNT.test(account)) {
      event.preventDefault();
      this.accountError.set($localize`A GitHub name has letters, digits and hyphens only.`);
    } else this.accountError.set(null);
  }
}
