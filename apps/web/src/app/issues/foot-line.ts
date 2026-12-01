import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { ForYouItem } from '@wilco/contracts';
import { footFaceOf, footOf } from '../session/for-you-words';
import { SessionStore } from '../session/session.store';
import { Face } from '../ui/atoms/face';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';

/** The foot line on the work (For you design, "The foot line on the work"): what needs the person on a board card or an issue row, in the words of `session/for-you-words.ts` ("Mentioned you · Piotr · 08:52"), the verb phrase strong, with the actor's face first where the view draws one. Text only, never a link: the card's or the row's link names it in its description. The view's own size and colour are inherited. */
@Component({
  selector: 'app-foot-line',
  imports: [Face],
  template: `
    @let size = faceSize();
    @if (size && face(); as face) {
      <app-face [person]="face" [size]="size" decorative />
    }
    <span>
      @for (part of words(); track $index) {
        @if (part.strong) {
          <b>{{ part.text }}</b>
        } @else {
          {{ part.text }}
        }
      }
    </span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      min-inline-size: 0;
    }
    span {
      min-inline-size: 0;
      text-wrap: pretty;
    }
    b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    /* On an issue row (issue-row.ts): a second line in the title's cell of the list's grid, 13 px in --text2, the row's bottom inset under it; under 640 px, under the row's two lines. */
    :host(.row) {
      grid-row: 2;
      grid-column: title-start / title-end;
      margin-block: var(--space-2) var(--space-10);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* One line on a wide row, cut with an ellipsis as the title is, so a row keeps its height when the pane narrows the list (the whole sentence is in the link's description); it wraps on a phone's two-line row. */
    :host(.row) span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    @media (width < 640px) {
      :host(.row) {
        grid-area: 3 / type-start / 4 / face-end;
        margin-block: 0;
      }
      :host(.row) span {
        white-space: normal;
      }
    }
  `,
})
export class FootLine {
  readonly item = input.required<ForYouItem>();
  /** The face's size, 0 for none (the issue rows: their face is the assignee's, at the row's end). */
  readonly faceSize = input<16 | 22 | 0>(16);
  private readonly me = inject(SessionStore);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly face = computed(() => (this.faceSize() ? footFaceOf(this.item()) : null));
  protected readonly words = computed(() =>
    footOf(this.item(), this.me.person()?.id ?? '', this.now(), (at) =>
      relativeTime(at, this.now(), this.locale),
    ),
  );
}
