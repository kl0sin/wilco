import { Component } from '@angular/core';
import { CodeSection } from '../code/code-section';
import { CODE_NOW, DSP_221_CODE, DSP_224_CODE, DSP_228_CODE } from '../code/testing';
import { NOW } from '../ui/format/now';

/** The issue's Code section (code-and-releases design, "The Code section"; round 2 of the prototype): folded with its two counts and the newest words, open with its pull requests, branches by repository and direct commits, open with a draft and a closed pull request, and the one-line empty state with Copy branch name. On Thu 3 Dec 2026 at 11:40, the fixtures' clock. Invented data only. */
@Component({
  selector: 'app-code-parts',
  imports: [CodeSection],
  providers: [{ provide: NOW, useValue: () => CODE_NOW }],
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
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      max-inline-size: calc(var(--space-72) * 10);
    }
  `,
})
export class CodeParts {
  protected readonly dsp221 = DSP_221_CODE;
  protected readonly dsp224 = DSP_224_CODE;
  protected readonly dsp228 = DSP_228_CODE;
}
