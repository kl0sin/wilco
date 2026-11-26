import { Component, input } from '@angular/core';

export type ChipTone = 'neutral' | 'warn' | 'count' | 'role' | 'label' | 'quiet' | 'danger';

/** A small pill of plain text (the whole sentence, never a bare number): `neutral` for a label ("You"), `role` for a person's role ("Owner"), `warn` for "Development only", `quiet` for a note beside a name ("Default for new issues"), `label` for an issue's label (its text ends in an ellipsis when the cell is narrower; the caller gives the chip the whole label as `title`), `count` for the viewer's own capped count ("3 assigned to you", "99+ assigned to you"), never a total that grows with data; `danger` for a card waiting on an open blocker ("Blocked by DSP-212"), the one filled tint, since it needs action. */
@Component({
  selector: 'app-chip',
  host: { '[attr.data-tone]': 'tone()' },
  // The text sits in its own box so the label tone can ellipsize it (a component cannot style projected text); every other tone lays it out as if the box were not there.
  template: `<span class="text"><ng-content /></span>`,
  styles: `
    :host {
      --chip-height: var(--control-chip);
      --chip-warn-ring: inset 0 0 0 1px var(--chip-warn);
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--chip-height);
      padding: 0 var(--space-8);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-chip);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text2);
      white-space: nowrap;
    }
    /* Ringed in its own colour, as the signin mockup draws it. */
    :host([data-tone='warn']) {
      color: var(--chip-warn);
      box-shadow: var(--chip-warn-ring);
    }
    /* A person's role (people mockup): the plain chip with its word in --text. */
    :host([data-tone='role']) {
      color: var(--text);
    }
    .text {
      display: contents;
    }
    /* An issue's label (issue-c-rail frames 01 and 07): its word in --text at 550, never wider than its cell, where it ends in an ellipsis. */
    :host([data-tone='label']) {
      max-inline-size: 100%;
      min-inline-size: 0;
      font-weight: var(--fw-ui);
      color: var(--text);
    }
    :host([data-tone='label']) .text {
      display: block;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* A note beside a name rather than a value of it ("Default for new issues", settings-types frame 01): the track fill, no ring. */
    :host([data-tone='quiet']) {
      background: var(--strip-track);
      box-shadow: none;
    }
    /* Blocked (links design, "The blocked chip"): the danger tint, no ring, 7 px before its glyph; on hover the fill darkens (the token holds each theme's filter). */
    :host([data-tone='danger']) {
      --chip-glyph-pad: 7px;
      padding-inline-start: var(--chip-glyph-pad);
      background: var(--chip-danger-bg);
      box-shadow: none;
      color: var(--chip-danger-text);
    }
    @media (hover: hover) {
      :host([data-tone='danger']:hover) {
        filter: var(--chip-danger-hover);
      }
    }
    :host([data-tone='count']) {
      color: var(--text);
      box-shadow: var(--ring-ink);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Chip {
  readonly tone = input<ChipTone>('neutral');
}
