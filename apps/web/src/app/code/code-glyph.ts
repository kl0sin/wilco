import { Component, input } from '@angular/core';

/** The Code section's own glyphs, kept out of the icon atom (which is in the initial bundle): a repository, a commit, "open on GitHub" on the 16 px grid, and a pull request's four states on 14 px, each state in its own ink (open --chip-ok, merged the violet ink, draft --text3, closed --danger-text; the code-and-releases prototype's symbols). Hidden from screen readers unless `label` names it ("Open", "Merged"…). */
export type CodeGlyphName = 'repo' | 'commit' | 'out' | 'open' | 'draft' | 'merged' | 'closed';

const DRAWINGS: Record<CodeGlyphName, string> = {
  repo: 'M3.5 12.5V3.5a1 1 0 0 1 1-1h8v9h-8a1 1 0 0 0-1 1 1 1 0 0 0 1 1h8M6 2.5v5l1.25-1 1.25 1v-5',
  commit: 'M10.4 8a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0M1.5 8h4.1M10.4 8h4.1',
  out: 'M9.5 2.5h4v4M13.5 2.5 8 8M12 9.5v3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3',
  open: 'M5.1 3.2a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5.1 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M3.6 4.7v4.6M11.9 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M10.4 9.3V6.1a1.9 1.9 0 0 0-1.9-1.9H6.4M7.7 2.8 6.3 4.2l1.4 1.4',
  merged:
    'M5.1 3a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5.1 11a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M11.9 7.6a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M3.6 4.5v5M3.6 4.6c0 2 1.2 3 3.2 3h2.1',
  draft:
    'M5.1 3.2a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5.1 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M3.6 4.7v4.6M11.9 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M10.4 3v.2M10.4 6.1v.2',
  closed:
    'M5.1 3.2a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M5.1 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M3.6 4.7v4.6M11.9 10.8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0M10.4 6.6v2.6M8.9 2.4l3 3M11.9 2.4l-3 3',
};
const SMALL: readonly CodeGlyphName[] = ['open', 'draft', 'merged', 'closed'];

@Component({
  selector: 'app-code-glyph',
  host: {
    '[attr.data-glyph]': 'name()',
    '[attr.role]': "label() ? 'img' : null",
    '[attr.aria-label]': 'label()',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
  template: `
    <svg
      width="14"
      height="14"
      [attr.viewBox]="small() ? '0 0 14 14' : '0 0 16 16'"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path [attr.d]="drawing()"></path>
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-shrink: 0;
    }
    svg {
      display: block;
    }
    :host([data-glyph='open']) {
      color: var(--chip-ok);
    }
    :host([data-glyph='merged']) {
      color: var(--epic-violet-ink);
    }
    :host([data-glyph='draft']) {
      color: var(--text3);
    }
    :host([data-glyph='closed']) {
      color: var(--danger-text);
    }
  `,
})
export class CodeGlyph {
  readonly name = input.required<CodeGlyphName>();
  readonly label = input<string | null>(null);
  protected drawing = () => DRAWINGS[this.name()];
  protected small = () => SMALL.includes(this.name());
}
