import { Component, booleanAttribute, input } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face, type FaceSize } from './face';

/** A person as a value (issue-c-rail frames 01 and 03): the face, decorative, and the name, ellipsized on one line with the whole name still in the text. In a sentence (`--value-label-display: inline`) the face stays with the first word of the name: the host never wraps, so the break between them is never taken, while the name itself wraps by `--value-label-white-space`. No person is `empty` ("Unassigned" unless told otherwise) in --text3 beside the dashed empty face. `faceOnly` draws the face alone, as an image named by the person or by the empty wording (the issue list's face column). */
@Component({
  selector: 'app-person-label',
  imports: [Face],
  template: `
    @if (person(); as who) {
      <app-face [person]="who" [size]="size()" [decorative]="!faceOnly()" />
      @if (!faceOnly()) {
        <span class="name">{{ you() ? yours(who.name) : who.name }}</span>
      }
    } @else {
      <svg
        class="empty"
        [attr.width]="size()"
        [attr.height]="size()"
        viewBox="0 0 22 22"
        [attr.role]="faceOnly() ? 'img' : null"
        [attr.aria-label]="faceOnly() ? empty() : null"
        [attr.aria-hidden]="faceOnly() ? null : 'true'"
      >
        <circle
          cx="11"
          cy="11"
          r="10.2"
          fill="none"
          stroke-width="1.5"
          stroke-dasharray="2.7 2.2"
        ></circle>
        <circle class="figure" cx="11" cy="9" r="2.9"></circle>
        <path class="figure" d="M5.6 17.4c1.2-2.5 3.1-3.7 5.4-3.7s4.2 1.2 5.4 3.7Z"></path>
      </svg>
      @if (!faceOnly()) {
        <span class="name none">{{ empty() }}</span>
      }
    }
  `,
  styles: `
    /* Public --value-label-display: inline lets the label run in a sentence, so the words after it keep to its name instead of breaking after a box (the activity). */
    :host {
      display: var(--value-label-display, inline-flex);
      align-items: center;
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: nowrap;
    }
    app-face,
    .empty {
      flex-shrink: 0;
    }
    /* Public --value-label-quiet: the colour of the empty face and of "Unassigned", for a part that draws them on a filled surface (the select's chosen option). */
    .empty {
      display: block;
      stroke: var(--value-label-quiet, var(--control-ring));
    }
    .figure {
      fill: var(--value-label-quiet, var(--control-ring));
      stroke: none;
      opacity: 0.6;
    }
    /* Public --value-label-white-space: normal lets the name wrap where there is room for lines (the select's options). */
    .name {
      min-inline-size: 0;
      overflow: hidden;
      white-space: var(--value-label-white-space, nowrap);
      text-overflow: ellipsis;
      overflow-wrap: anywhere;
    }
    .none {
      color: var(--value-label-quiet, var(--text3));
    }
    /* Public --value-label-gap: the room between the glyph or face and the name (the activity's sentences draw it tighter). */
    app-face,
    .empty {
      margin-inline-end: var(--value-label-gap, var(--space-8));
      vertical-align: middle;
    }
  `,
})
export class PersonLabel {
  readonly person = input.required<PersonRef | null>();
  readonly size = input<FaceSize>(20);
  /** What no person is called here: "Unassigned" (the rail's Reporter never passes null). */
  readonly empty = input<string>($localize`Unassigned`);
  readonly faceOnly = input(false, { transform: booleanAttribute });
  /** The person is the reader: "Anna K. (you)", as a picker's list says it (the command menu's Assign). */
  readonly you = input(false, { transform: booleanAttribute });
  protected readonly yours = (name: string) => $localize`${name}:name: (you)`;
}
