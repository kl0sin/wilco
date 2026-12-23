import { Component, inject } from '@angular/core';
import { ReleaseCustomers } from '../code/release-customers';
import { ReleaseIssues } from '../code/release-issues';
import { ReleaseSuggestion } from '../code/release-suggestion';
import { ShipDialog, type ShipAsk } from '../code/ship-dialog';
import { Dialog } from '@angular/cdk/dialog';
import { openDialogCard } from '../ui/molecules/confirm-dialog';
import { ButtonDirective } from '../ui/atoms/button';
import { ShareBar } from '../ui/molecules/share-bar';
import { CodeSection } from '../code/code-section';
import { EpicBranchView } from '../code/epic-branch-view';
import {
  CODE_NOW,
  CODE_PROJECT_ENVIRONMENTS,
  CODE_PROJECT_NONE,
  CUSTOMERS_24_REACHED,
  CUSTOMER_BY_PASS,
  CUSTOMERS_25,
  RELEASES,
  RELEASE_24_SHIPPED,
  RELEASE_25,
  RELEASE_25_BY_DONE,
  RELEASE_25_CUSTOMERS,
  RELEASE_26,
  SUGGESTION_247,
  SUGGESTION_250,
  DSP_221_CODE,
  DSP_221_WHERE,
  DSP_224_CODE,
  DSP_228_CODE,
  EPIC_NOW,
  longEpicBranch,
  mergedEpicBranch,
  midEpicBranch,
  multiEpicBranch,
  readyEpicBranch,
  twoEpicBranch,
} from '../code/testing';
import { WhereCard } from '../code/where-card';
import { CodeEnvironments } from '../settings/code-environments';
import {
  SecondEnvironmentDialog,
  type SecondEnvironmentAsk,
} from '../settings/second-environment-dialog';
import { SettingsStore } from '../settings/settings.store';
import { NOW } from '../ui/format/now';
import { ANSWER_MS } from './pretend-server';

/** The epic's branch (epic branch design, prototype H5), as its page draws it under the page header, on Fri 18 Dec 2026 at 15:00: mid (nothing into main yet), multi (into main twice), two repositories, ready (its pull request into main waits), merged (everything in main), and a 60-character branch with a 120-character title. Invented data only. */
@Component({
  selector: 'app-epic-branch-parts',
  imports: [CodeSection, EpicBranchView],
  providers: [{ provide: NOW, useValue: () => EPIC_NOW }],
  template: `
    <h3 i18n>An epic’s Code card with the row to its branch, one repository and two</h3>
    <app-code-section
      class="epic-row"
      [code]="dsp221"
      [issueKey]="'DSP-180'"
      [branchName]="dsp221.branchName"
      [epicBranch]="multi"
      [canSetBranch]="true"
    />
    <app-code-section
      class="epic-two"
      [code]="dsp221"
      [issueKey]="'DSP-180'"
      [branchName]="dsp221.branchName"
      [epicBranch]="two"
    />
    <h3 i18n>An epic’s empty Code card, its branch not found, with More for Code</h3>
    <app-code-section
      class="epic-menu"
      [code]="dsp224"
      [issueKey]="'DSP-180'"
      [branchName]="dsp224.branchName"
      [epicBranch]="unfound"
      [canSetBranch]="true"
    />
    @for (sample of samples; track sample.name) {
      <h3>{{ sample.heading }}</h3>
      <app-epic-branch-view [class]="sample.name" [branch]="sample.branch" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
  `,
})
export class EpicBranchParts {
  protected readonly dsp221 = DSP_221_CODE;
  protected readonly dsp224 = DSP_224_CODE;
  protected readonly multi = multiEpicBranch();
  protected readonly two = twoEpicBranch();
  protected readonly unfound = {
    ...midEpicBranch(),
    repositories: [],
    unbranched: ['dispatch-team/dispatch-web'],
  };
  protected readonly samples = [
    {
      name: 'mid',
      heading: $localize`The epic’s branch, nothing into main yet`,
      branch: midEpicBranch(),
    },
    {
      name: 'multi',
      heading: $localize`The epic’s branch, into main twice`,
      branch: multiEpicBranch(),
    },
    {
      name: 'two',
      heading: $localize`The epic’s branch in two repositories`,
      branch: twoEpicBranch(),
    },
    {
      name: 'ready',
      heading: $localize`The epic’s branch, ready to go into main`,
      branch: readyEpicBranch(),
    },
    {
      name: 'merged',
      heading: $localize`The epic’s branch, everything in main`,
      branch: mergedEpicBranch(),
    },
    {
      name: 'long',
      heading: $localize`The epic’s branch, a long branch name and title`,
      branch: longEpicBranch(),
    },
  ];
}

/** The issue's Code section (code-and-releases design, "The Code section"; round 2 of the prototype): folded with its two counts and the newest words, open with its pull requests, branches by repository and direct commits, open with a draft and a closed pull request, the one-line empty state with Copy branch name, and the hover card of where an issue's code is (the Details row's look and a list's word), and Settings' environments while GitHub is not connected (the rows in the quiet inks, which axe checks). On Thu 3 Dec 2026 at 11:40, the fixtures' clock. Invented data only. */
@Component({
  selector: 'app-code-parts',
  imports: [
    ButtonDirective,
    CodeEnvironments,
    CodeSection,
    EpicBranchParts,
    ReleaseCustomers,
    ReleaseIssues,
    ReleaseSuggestion,
    ShareBar,
    WhereCard,
  ],
  providers: [{ provide: NOW, useValue: () => CODE_NOW }, SettingsStore],
  template: `
    <h3 i18n>Code section, folded</h3>
    <app-code-section
      class="folded"
      [code]="dsp221"
      [issueKey]="'DSP-221'"
      [branchName]="dsp221.branchName"
    />
    <h3 i18n>Code section, open</h3>
    <app-code-section
      class="open"
      [code]="dsp221"
      [issueKey]="'DSP-221'"
      [branchName]="dsp221.branchName"
      [startOpen]="true"
    />
    <h3 i18n>Code section, open: a draft and a closed pull request</h3>
    <app-code-section
      class="draft"
      [code]="dsp228"
      [issueKey]="'DSP-228'"
      [branchName]="dsp228.branchName"
      [startOpen]="true"
    />
    <h3 i18n>Code section, no code yet</h3>
    <app-code-section
      class="empty"
      [code]="dsp224"
      [issueKey]="'DSP-224'"
      [branchName]="dsp224.branchName"
    />
    <h3 i18n>Where it is: the Details row and a list’s word, each with the one hover card</h3>
    <p class="where">
      <app-where-card
        class="row"
        row
        [issueKey]="'DSP-221'"
        [where]="where221"
        words="staging"
        i18n-words
        after="since yesterday"
        i18n-after
      />
      <app-where-card
        class="word"
        [issueKey]="'DSP-221'"
        [where]="where221"
        words="on staging"
        i18n-words
      />
    </p>
    <h3 i18n>Cut with unfinished work, and without (each takes focus)</h3>
    <p class="shares">
      <button type="button" appButton class="ship-left" (click)="ship(true)" i18n>
        Open Cut 2.5 with unfinished issues
      </button>
      <button type="button" appButton class="ship-none" (click)="ship(false)" i18n>
        Open Cut 2.5 with every issue there
      </button>
    </p>
    <h3 i18n>
      Ship 2.5 with the customers it tells, and with only customers you cannot see (each takes
      focus)
    </h3>
    <p class="shares">
      <button type="button" appButton class="ship-customers" (click)="shipTells(true)" i18n>
        Open Ship 2.5 with its customers
      </button>
      <button type="button" appButton class="ship-hidden" (click)="shipTells(false)" i18n>
        Open Ship 2.5 with only hidden customers
      </button>
    </p>
    <h3 i18n>The customers waiting for a release, and those a shipped one reached</h3>
    <app-release-customers class="waiting" [release]="waiting" />
    <app-release-customers class="reached" [release]="reached" />
    <h3 i18n>Adding the second environment, with Done issues not on staging (takes focus)</h3>
    <p class="shares">
      <button type="button" appButton class="second-env" (click)="second()" i18n>
        Open Add production
      </button>
    </p>
    <h3 i18n>The share bar: some done and in progress, all done, none yet</h3>
    <p class="shares">
      <app-share-bar [counts]="{ todo: 4, inProgress: 2, done: 4 }" />
      <app-share-bar [counts]="{ todo: 0, inProgress: 0, done: 3 }" />
      <app-share-bar [counts]="{ todo: 0, inProgress: 0, done: 0 }" />
    </p>
    <h3 i18n>A suggestion from the code: strong, then weak</h3>
    <div class="wl-card suggestions">
      <app-release-suggestion
        class="strong"
        [suggestion]="strong"
        [project]="'DSP'"
        [env]="'staging'"
        [mayAnswer]="true"
      />
      <app-release-suggestion
        class="weak"
        [suggestion]="weak"
        [project]="'DSP'"
        [env]="'staging'"
        [mayAnswer]="true"
      />
    </div>
    <h3 i18n>A later release’s issues, with a kept suggestion</h3>
    <app-release-issues
      class="issues"
      [release]="later"
      [project]="'DSP'"
      [mayPlan]="true"
      [planned]="planned"
    />
    <h3 i18n>Settings’ environments, GitHub not connected</h3>
    <app-code-environments
      class="not-connected"
      [project]="'DSP'"
      [projectName]="'Dispatch'"
      [code]="notConnected"
    />
    <app-epic-branch-parts />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: calc(var(--space-72) * 16);
    }
    .shares {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-24);
      margin: 0;
    }
    .suggestions app-release-suggestion {
      padding: var(--space-14) var(--space-20) var(--space-16);
    }
    .suggestions app-release-suggestion + app-release-suggestion {
      box-shadow: var(--divider);
    }
    .where {
      display: flex;
      gap: var(--space-24);
      margin: 0;
    }
  `,
})
export class CodeParts {
  protected readonly strong = SUGGESTION_247;
  protected readonly weak = SUGGESTION_250;
  protected readonly later = RELEASE_26;
  protected readonly planned = [RELEASES.next, ...RELEASES.later];
  /** 2.5 by Done with one customer of each kind, and some you cannot see; 2.4 shipped with who it reached. */
  protected readonly waiting = RELEASE_25_CUSTOMERS;
  protected readonly reached = { ...RELEASE_24_SHIPPED, customers: CUSTOMERS_24_REACHED };
  private readonly dialog = inject(Dialog);

  /** The Cut dialog with the fixtures' words (`ShipRelease` builds them in the app); Cut answers after a moment and changes nothing. */
  protected ship(left: boolean): void {
    openDialogCard<boolean, ShipAsk, ShipDialog>(this.dialog, ShipDialog, {
      heading: $localize`Cut 2.5?`,
      body: left
        ? $localize`2.5 takes what is on staging now and ships when it reaches production. These planned issues are not on staging:`
        : $localize`2.5 takes what is on staging now. Every issue in it is there.`,
      action: $localize`Cut 2.5`,
      unfinished: left ? RELEASE_25.issues.filter((one) => one.unfinished) : [],
      move: $localize`Move to 2.6`,
      moveNote: $localize`The next release after 2.5, target Fri 18 Dec.`,
      outNote: $localize`They join a release again when their code reaches staging, or when someone plans them.`,
      customers: [],
      customersLater: false,
      customersElsewhere: false,
      customersReopened: false,
      hiddenHear: { move: false, out: false },
      run: () => new Promise((done) => setTimeout(done, ANSWER_MS)),
    });
  }
  /** Ship by Done (solved-when-shipped design): with 2.5's issues not Done, who hears as they move on (one with nobody to mail), and taken out also those whose hold that ends (one told about 10 minutes later), the later-release and hidden lines; or the hidden line alone. */
  protected shipTells(named: boolean): void {
    openDialogCard<boolean, ShipAsk, ShipDialog>(this.dialog, ShipDialog, {
      heading: $localize`Ship 2.5?`,
      body: named
        ? $localize`2.5 ships now, with every Done issue in it. These issues are not Done:`
        : $localize`2.5 ships now. Every issue in it is Done.`,
      action: $localize`Ship 2.5`,
      unfinished: named ? RELEASE_25_BY_DONE.issues.filter((one) => one.unfinished) : [],
      move: $localize`Move to 2.6`,
      moveNote: $localize`The next release after 2.5, target Fri 18 Dec.`,
      outNote: $localize`They join a release again when they are Done (a customer’s request when code names it), or when someone plans them.`,
      customers: named ? [...CUSTOMERS_25, CUSTOMER_BY_PASS] : [],
      customersLater: named,
      customersElsewhere: false,
      customersReopened: false,
      hiddenHear: { move: true, out: true },
      run: () => new Promise((done) => setTimeout(done, ANSWER_MS)),
    });
  }
  /** "Add production?" with 2.5's Done issues, as Settings asks it before the second environment. */
  protected second(): void {
    openDialogCard<boolean, SecondEnvironmentAsk, SecondEnvironmentDialog>(
      this.dialog,
      SecondEnvironmentDialog,
      {
        project: 'DSP',
        projectName: 'Dispatch',
        name: 'production',
        cutFrom: 'staging',
        release: '2.5',
        issues: RELEASE_25_BY_DONE.issues.filter((one) => one.group === 'done'),
      },
    );
  }
  protected readonly dsp221 = DSP_221_CODE;
  protected readonly dsp224 = DSP_224_CODE;
  protected readonly dsp228 = DSP_228_CODE;
  protected readonly where221 = DSP_221_WHERE;
  protected readonly notConnected = {
    ...CODE_PROJECT_ENVIRONMENTS,
    connection: CODE_PROJECT_NONE.connection,
  };
}
