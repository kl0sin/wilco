import { Component, booleanAttribute, input, model } from '@angular/core';
import { Icon } from '../atoms/icon';

let disclosures = 0;

/** A button that shows and hides the content projected under it (controls mockup; docs/design/design-system.md 5.5): `aria-expanded` says whether it is open and `aria-controls` names the region, which stays in the page while closed (`hidden`), so the reference always resolves. It opens and closes at once, with no height animation; the content fades in and the chevron turns (4.2). `open` binds both ways. An element marked `summary` is shown under the toggle only while it is closed (the values of the issue's Details at 390, issue-c frame 09), and with `described` it describes the toggle meanwhile, so a closed disclosure is heard with what it holds (a workflow target's sources, settings-workflow frame 03); `level` makes the toggle a heading. An element marked `toggleText` is drawn in the toggle in place of `heading` (words with a glyph among them: "Can reach ◎ In QA from"). */
@Component({
  selector: 'app-disclosure',
  imports: [Icon],
  template: `
    <div class="head" [attr.role]="level() ? 'heading' : null" [attr.aria-level]="level()">
      <button
        type="button"
        class="toggle"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="id"
        [attr.aria-describedby]="described() && !open() ? summaryId : null"
        (click)="open.set(!open())"
      >
        <span class="chevron"><app-icon name="chevron-right" [size]="12" /></span
        ><ng-content select="[toggleText]">{{ heading() }}</ng-content>
      </button>
    </div>
    @if (!open()) {
      <div [id]="summaryId"><ng-content select="[summary]" /></div>
    }
    <div class="body" [id]="id" [hidden]="!open()"><ng-content /></div>
  `,
  styles: `
    /* --disclosure-indent is public: a list card under the toggle (Ended tokens) lines up with the page instead. --disclosure-font-size too: a toggle among a card's small headings (Settings › Code's other repositories) takes their size. */
    :host {
      display: block;
    }
    /* Pulled back by its own start padding, so the chevron lines up with the text above it. The chevron sits on the first line when the words wrap (settings-workflow frame 10): the block padding centres one line in the control's height. */
    .toggle {
      display: inline-flex;
      align-items: flex-start;
      gap: var(--space-8);
      min-block-size: var(--control-md);
      margin-inline-start: calc(-1 * var(--space-6));
      padding-block: calc((var(--control-md) - var(--lh-body)) / 2);
      padding-inline: var(--space-6) var(--space-10);
      border: 0;
      border-radius: var(--radius-md);
      background: none;
      font: inherit;
      font-size: var(--disclosure-font-size, var(--fs-body));
      line-height: var(--lh-body);
      font-weight: var(--fw-semibold);
      color: var(--text);
      text-align: start;
      cursor: pointer;
      transition: var(--transition-colors);
    }
    /* App-designed: the buttons' faint veil of the text colour, on the canvas and on a card alike. */
    @media (hover: hover) {
      .toggle:hover {
        background: var(--hover-veil);
      }
    }
    .chevron {
      display: flex;
      flex: none;
      align-items: center;
      block-size: var(--lh-body);
    }
    app-icon {
      transition: transform var(--dur-fast) var(--curve-out);
    }
    .toggle[aria-expanded='true'] app-icon {
      transform: rotate(90deg);
    }
    .body {
      padding-block-start: var(--space-10);
      padding-inline-start: var(--disclosure-indent, var(--space-20));
      animation: wl-fade-in var(--dur-base) var(--curve-out) both;
    }
  `,
})
export class Disclosure {
  readonly heading = input.required<string>();
  /** Makes the toggle the heading of the section it opens, at this level (the issue's Details at 390). */
  readonly level = input<2 | 3 | null>(null);
  readonly open = model(false);
  /** The summary describes the toggle while closed. */
  readonly described = input(false, { transform: booleanAttribute });
  protected readonly id = `wl-disclosure-${++disclosures}`;
  protected readonly summaryId = `${this.id}-summary`;
}
