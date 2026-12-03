import {
  ApplicationRef,
  Component,
  ElementRef,
  LOCALE_ID,
  booleanAttribute,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CodeReleaseSuggestion } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { NOW } from '../ui/format/now';
import { HOLDER_HEADING, refocusAfterRender } from '../ui/atoms/refocus';
import { CodeGlyph } from './code-glyph';
import { ReleaseMoves } from './release-moves';
import { evidenceLines, suggestionWords, weakWords } from './release-words';

let entries = 0;

/**
 * A suggestion from the code (release planning design, "Suggestions and the keep rule"; the prototype's `.entry`): words and lines in the card, no box of its own. The issue (glyph, key, title) unless `bare` (the issue's own Details, under "From the code"), the sentence in the tense of the release whose cut takes the code, "How wilco matched it" (the branch, the pull request, the commit, each with how it matched), "This may be a stray reference." when only a commit message names it, then "Move to 2.5" and "Keep in 2.6" for those who may plan, each described by the issue's key and title (two entries on one page both say "Move to 2.5"). The plan stands until one is pressed.
 */
@Component({
  selector: 'app-release-suggestion',
  imports: [ButtonDirective, CodeGlyph, Icon, IssueKey, RouterLink, StatusGlyph],
  template: `
    @let one = suggestion();
    @if (!bare()) {
      <app-status-glyph class="glyph" [color]="one.issue.status.color" />
    }
    <div class="words">
      <p [class]="bare() ? 'what tw:sr-only' : 'what'" [id]="uid">
        <app-issue-key [key]="one.issue.key" />&ngsp;<a
          class="title"
          [routerLink]="['/issues', one.issue.key]"
          >{{ one.issue.title }}</a
        >
      </p>
      <p class="say">{{ sentence() }}</p>
      <ul class="evidence" aria-label="How wilco matched it" i18n-aria-label>
        @for (line of lines(); track line.icon) {
          <li>
            @if (line.icon === 'branch') {
              <app-icon name="branch" [size]="14" />
            } @else {
              <app-code-glyph [name]="line.icon" />
            }
            <span
              ><b [class.mono]="line.mono">{{ line.thing }}</b
              >&ngsp;<span class="quiet">{{ line.what }}:</span>&ngsp;{{ line.how }}</span
            >
          </li>
        }
      </ul>
      @if (one.strength === 'weak') {
        <p class="weak">{{ weak() }}</p>
      }
      @if (mayAnswer()) {
        <div class="choices">
          <button
            type="button"
            appButton
            size="sm"
            [busy]="busy() === 'move'"
            [unavailable]="busy() !== null"
            [describedBy]="uid"
            (click)="answer('move')"
            i18n
          >
            Move to {{ one.to }}
          </button>
          <button
            type="button"
            appButton
            size="sm"
            [busy]="busy() === 'keep'"
            [unavailable]="busy() !== null"
            [describedBy]="uid"
            (click)="answer('keep')"
            i18n
          >
            Keep in {{ one.from }}
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: var(--space-14) minmax(0, 1fr);
      column-gap: var(--space-10);
    }
    :host(.bare) {
      display: block;
    }
    .glyph {
      margin-block-start: var(--space-4);
    }
    p {
      margin: 0;
    }
    .what {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-10);
    }
    /* A 24 px target (WCAG 2.5.8), as the rows' titles: padded and pulled back by the same. */
    .title {
      --title-pad: calc((var(--space-24) - 1lh) / 2);
      padding-block: var(--title-pad);
      margin-block: calc(-1 * var(--title-pad));
      color: var(--text);
      font-weight: var(--fw-medium);
      text-decoration: none;
      overflow-wrap: anywhere;
    }
    .title:hover {
      text-decoration: underline;
    }
    .say {
      margin-block-start: var(--space-4);
      color: var(--text);
      text-wrap: pretty;
    }
    .evidence {
      display: grid;
      gap: var(--space-4);
      margin: var(--space-8) 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    li {
      display: grid;
      grid-template-columns: var(--space-16) minmax(0, 1fr);
      column-gap: var(--space-6);
      align-items: start;
      overflow-wrap: anywhere;
    }
    app-icon,
    app-code-glyph {
      margin-block-start: var(--space-2);
      color: var(--text3);
    }
    b {
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
    }
    .quiet {
      color: var(--text3);
    }
    .weak {
      margin-block-start: var(--space-6);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-8);
      margin-block-start: var(--space-12);
    }
  `,
  host: { '[class.bare]': 'bare()' },
})
export class ReleaseSuggestion {
  readonly suggestion = input.required<CodeReleaseSuggestion>();
  readonly project = input.required<string>();
  /** The environment a cut is taken from ("staging"). */
  readonly env = input.required<string>();
  /** The environment it ships to ("production"). */
  readonly shipsTo = input('production');
  readonly mayAnswer = input(false);
  /** In the issue's own Details: the issue is said only to a screen reader. */
  readonly bare = input(false, { transform: booleanAttribute });
  private readonly moves = inject(ReleaseMoves);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The app's injector: the answer takes this entry away, and focus is placed after that render. */
  private readonly app = inject(ApplicationRef).injector;
  private readonly heading = inject(HOLDER_HEADING, { optional: true }) ?? undefined;
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly uid = `wl-suggestion-${++entries}`;
  protected readonly busy = signal<'move' | 'keep' | null>(null);
  protected readonly sentence = computed(() =>
    suggestionWords(this.suggestion(), this.env(), this.shipsTo()),
  );
  protected readonly lines = computed(() =>
    evidenceLines(this.suggestion().evidence, this.now(), this.locale),
  );
  protected readonly weak = computed(() => {
    const { status } = this.suggestion().issue;
    return weakWords(status.name, status.category === 'done');
  });

  /** The answer takes the entry away; focus goes to the next entry's first button (else the one before), else the list's heading, else the page's (or the holder's) heading. */
  protected async answer(answer: 'move' | 'keep'): Promise<void> {
    if (this.busy()) return;
    this.busy.set(answer);
    const list = this.host.parentElement;
    const entries = () => [
      ...(list?.querySelectorAll<HTMLElement>(':scope > app-release-suggestion') ?? []),
    ];
    const at = entries().indexOf(this.host);
    const heading = list?.closest('section, .from-code')?.querySelector<HTMLElement>('h2, h3');
    const page = this.host.closest<HTMLElement>('app-page') ?? document.body;
    const ok = await this.moves.answer(this.project(), this.suggestion(), answer);
    this.busy.set(null);
    if (!ok) return;
    refocusAfterRender(
      this.app,
      page,
      () => {
        const left = list?.isConnected ? entries() : [];
        const next = (left[at] ?? left[at - 1])?.querySelector<HTMLElement>('button');
        if (next) return next;
        if (!heading?.isConnected) return null;
        heading.tabIndex = -1;
        return heading;
      },
      this.heading,
    );
  }
}
