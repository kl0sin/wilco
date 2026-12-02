import { Component } from '@angular/core';
import { CodeSection } from '../code/code-section';
import {
  CODE_NOW,
  CODE_PROJECT_ENVIRONMENTS,
  CODE_PROJECT_NONE,
  DSP_221_CODE,
  DSP_221_WHERE,
  DSP_224_CODE,
  DSP_228_CODE,
} from '../code/testing';
import { WhereCard } from '../code/where-card';
import { CodeEnvironments } from '../settings/code-environments';
import { SettingsStore } from '../settings/settings.store';
import { NOW } from '../ui/format/now';

/** The issue's Code section (code-and-releases design, "The Code section"; round 2 of the prototype): folded with its two counts and the newest words, open with its pull requests, branches by repository and direct commits, open with a draft and a closed pull request, the one-line empty state with Copy branch name, and the hover card of where an issue's code is (the Details row's look and a list's word), and Settings' environments while GitHub is not connected (the rows in the quiet inks, which axe checks). On Thu 3 Dec 2026 at 11:40, the fixtures' clock. Invented data only. */
@Component({
  selector: 'app-code-parts',
  imports: [CodeEnvironments, CodeSection, WhereCard],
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
    <h3 i18n>Settings’ environments, GitHub not connected</h3>
    <app-code-environments
      class="not-connected"
      [project]="'DSP'"
      [projectName]="'Dispatch'"
      [code]="notConnected"
    />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: calc(var(--space-72) * 10);
    }
    .where {
      display: flex;
      gap: var(--space-24);
      margin: 0;
    }
  `,
})
export class CodeParts {
  protected readonly dsp221 = DSP_221_CODE;
  protected readonly dsp224 = DSP_224_CODE;
  protected readonly dsp228 = DSP_228_CODE;
  protected readonly where221 = DSP_221_WHERE;
  protected readonly notConnected = {
    ...CODE_PROJECT_ENVIRONMENTS,
    connection: CODE_PROJECT_NONE.connection,
  };
}
