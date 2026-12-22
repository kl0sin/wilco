import { Component, computed, input } from '@angular/core';
import { CodeGlyph } from '../code/code-glyph';
import { Icon } from '../ui/atoms/icon';

/** What an issue shows once a project has its repositories (code settings setup design, "The example"): drawn with the issue page's own Code rows and their styles, a merged pull request, then its branch under Commits, by repository, folded. No head, no environment row, no clock time; inert, read as one picture. The branch follows the prefix as it is typed. Invented: pull request 128, and an issue number past the project's last. */
@Component({
  selector: 'app-code-example',
  imports: [CodeGlyph, Icon],
  template: `
    <div class="wl-card" role="img" [attr.aria-label]="label()">
      <div aria-hidden="true">
        <h3 i18n>Pull requests</h3>
        <ul class="prs">
          <li>
            <app-code-glyph name="merged" />
            <div class="pr">
              <span class="title"
                ><span class="number">#{{ pr }}</span> {{ title() }}</span
              >
              <p class="line">
                <span class="mono">{{ branch() }}</span>&ngsp;<span class="to">→</span>&ngsp;<span
                  class="mono"
                  >{{ base }}</span
                >&ngsp;<span class="state" i18n>merged</span>
              </p>
            </div>
          </li>
        </ul>
        <div class="commits-head"><h3 i18n>Commits</h3></div>
        <p class="repo"><app-code-glyph name="repo" />{{ repository() }}</p>
        <ul class="branches">
          <li>
            <span class="fold"
              ><app-icon class="chevron" name="chevron-right" [size]="12" /><app-icon
                name="branch"
              /><span class="mono">{{ branch() }}</span></span
            >
            <p class="branch-state" i18n>merged in #{{ pr }}</p>
          </li>
        </ul>
      </div>
    </div>
  `,
  styleUrls: ['../code/code-section.css', '../code/code-commits.css'],
  styles: `
    .wl-card {
      padding-block-end: var(--space-10);
    }
    /* Nothing to press: the fold is drawn, not offered (one class more than the issue page's rules, whichever comes first). */
    .branches .fold {
      cursor: default;
    }
    .branches .fold:hover {
      background: none;
    }
  `,
})
export class CodeExample {
  /** The pull request's number, invented. */
  protected readonly pr = 128;
  /** The branch it was merged into: a name, never translated. */
  protected readonly base = 'main';
  /** The project's key, as in DSP. */
  readonly projectKey = input.required<string>();
  readonly projectName = input.required<string>();
  /** The example issue's number, past the project's last. */
  readonly number = input.required<number>();
  /** The branch "Copy branch name" would give that issue, with the prefix as typed. */
  readonly branch = input.required<string>();
  protected readonly title = computed(
    () =>
      $localize`${this.projectKey()}:key:-${this.number()}:number: Signature pad draws off-centre`,
  );
  /** A repository named after the project, as dispatch-web for Dispatch. */
  protected readonly repository = computed(
    () =>
      `${
        this.projectName()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || this.projectKey().toLowerCase()
      }-web`,
  );
  protected readonly label = computed(
    () =>
      $localize`An example of an issue’s code: pull request #${this.pr}:number:, merged into main, and its branch in ${this.repository()}:repository:`,
  );
}
