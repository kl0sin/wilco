import { Component, computed, input, output } from '@angular/core';
import type { BoardField, ColumnId, IdeaRow as Row, PersonRef, Status } from '@wilco/contracts';
import { reordering } from '../ui/atoms/reorder-motion';
import { IdeaRow } from './idea-row';
import { IDEAS_LIST } from './idea-words';

/** The rows of the Ideas list inside the list's one card (ideas design, "The web: the list"), each under a hairline, in the order given (those just come into sight fading in); or, while the board is on its way (`rows` null), six skeleton rows of the row's height and its two zones' shapes, hidden from screen readers, so nothing moves when the rows arrive. Presentational: the page and the styleguide draw the same markup. The groups and their fold heads (task 2.5) go round these rows. */
@Component({
  selector: 'app-idea-list',
  imports: [IdeaRow],
  template: `
    @if (rows(); as rows) {
      <ul class="rows">
        @for (row of rows; track row.key) {
          <li
            [attr.data-key]="row.key"
            [class.wl-fade-in]="fresh().has(row.key)"
            [style.view-transition-name]="sliding() ? 'row-' + row.key : null"
          >
            <app-idea-row
              [idea]="row"
              [columns]="columns()"
              [fields]="fields()"
              [people]="people()"
              [statuses]="statuses()"
              [onBoard]="onBoard()"
              [now]="now()"
              [current]="row.key === openKey()"
              (opened)="opened.emit($event)"
            />
          </li>
        }
      </ul>
    } @else {
      <ul class="rows skeleton" aria-hidden="true">
        @for (row of [0, 1, 2, 3, 4, 5]; track row) {
          <li>
            <div class="sk-row">
              <div class="sk-idea">
                <span class="wl-skeleton sk-title"></span>
                <span class="sk-pitch"
                  ><span class="wl-skeleton"></span><span class="wl-skeleton sk-short"></span
                ></span>
                <span class="sk-facts"
                  ><span class="wl-skeleton sk-face"></span><span class="wl-skeleton sk-fact"></span
                  ><span class="wl-skeleton sk-fact"></span
                ></span>
              </div>
              <div class="sk-state">
                <span class="sk-line"
                  ><span class="wl-skeleton sk-health"></span
                  ><span class="wl-skeleton sk-share"></span
                ></span>
                <span class="sk-line"><span class="wl-skeleton sk-sign"></span></span>
                <span class="wl-skeleton sk-say"></span>
              </div>
            </div>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    /* The prototype's .row: a full-width hairline over every row but the first. The skeleton row repeats the row's grid, padding and line heights (idea-row.ts), so the first row lands where the first skeleton row stood. */
    :host {
      --row-rule: inset 0 1px 0 var(--hairline);
      /* 420 and 64 while the row is wide, as the prototype draws them; on a narrower row (about 1000 to 1200 with the sidebar open) the zone takes 42% down to 340 and the gutter 6% down to 32, so the idea keeps room for its title. Percentages of the row, so every row of the list takes the same and the health keeps one x. */
      --state-zone: clamp(calc(var(--space-20) * 17), 42%, calc(var(--space-20) * 21));
      --zone-gap: clamp(var(--space-32), 6%, calc(var(--space-32) * 2));
      --row-pad: var(--space-14) var(--space-20) 15px;
      --sk-bar: var(--space-12);
      --sk-face: 22px;
      --idea-gap: 3px;
      --signed-shift: 1px;
      --say-line: 19px;
      display: block;
    }
    .rows {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li + li {
      box-shadow: var(--row-rule);
    }
    /* While a move in our order slides them, each row's picture is drawn on the card's surface (motion.css, class wl-row), so one row passing another never shows both rows' words. */
    li {
      view-transition-class: wl-row;
    }
    .sk-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--state-zone);
      column-gap: var(--zone-gap);
      align-items: start;
      padding: var(--row-pad);
    }
    .sk-idea,
    .sk-state,
    .sk-pitch {
      display: flex;
      flex-direction: column;
    }
    .sk-idea {
      gap: var(--idea-gap);
    }
    .sk-title {
      inline-size: 55%;
      block-size: var(--space-14);
      margin-block: var(--space-4);
    }
    .sk-pitch {
      block-size: calc(2 * var(--lh-body));
      justify-content: space-around;
    }
    .sk-pitch .wl-skeleton {
      block-size: var(--sk-bar);
    }
    .sk-short {
      inline-size: 70%;
    }
    .sk-facts,
    .sk-line {
      display: flex;
      align-items: center;
      gap: var(--space-18);
    }
    .sk-facts {
      block-size: var(--sk-face);
      margin-block-start: var(--space-6);
    }
    .sk-face {
      inline-size: calc(var(--space-20) * 5);
      block-size: var(--sk-bar);
    }
    .sk-fact {
      inline-size: calc(var(--space-20) * 6);
      block-size: var(--sk-bar);
    }
    .sk-line {
      block-size: var(--control-sm);
      gap: var(--space-14);
    }
    .sk-line + .sk-line {
      margin-block-start: var(--signed-shift);
    }
    .sk-health {
      inline-size: calc(var(--space-20) * 4);
      block-size: var(--sk-bar);
    }
    .sk-share {
      inline-size: calc(var(--space-20) * 6);
      block-size: var(--sk-bar);
      margin-inline-start: var(--space-48);
    }
    .sk-sign {
      inline-size: calc(var(--space-20) * 6);
      block-size: var(--sk-bar);
    }
    .sk-say {
      inline-size: 85%;
      block-size: var(--sk-bar);
      margin-block: calc((var(--say-line) - var(--sk-bar)) / 2);
    }
    @media (width < 900px) {
      :host {
        --state-zone: calc(var(--space-20) * 17);
        --zone-gap: var(--space-32);
      }
    }
    @media (width < 640px) {
      :host {
        --row-pad: 13px var(--space-16) var(--space-14);
      }
      /* The stacked row as it mostly is here: the facts on two lines, the share's "from" under its bar, a two-line sentence. */
      .sk-row {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-8);
      }
      .sk-facts {
        block-size: calc(var(--sk-face) + var(--space-4) + var(--lh-body));
        align-items: flex-start;
      }
      .sk-state {
        padding-block-start: var(--space-2);
      }
      .sk-line:first-child {
        block-size: calc(2 * var(--lh-body));
      }
      .sk-say {
        margin-block: calc((var(--say-line) - var(--sk-bar)) / 2)
          calc(var(--say-line) * 1.5 - var(--sk-bar) / 2);
      }
    }
  `,
})
export class IdeaList {
  /** The rows to draw, in order; null while the board is on its way. */
  readonly rows = input.required<readonly Row[] | null>();
  readonly columns = input<readonly ColumnId[]>([]);
  readonly fields = input<readonly BoardField[]>([]);
  /** The people the board's answer names for its person fields. */
  readonly people = input<readonly PersonRef[]>([]);
  readonly statuses = input<readonly Status[]>([]);
  readonly onBoard = input(false);
  readonly now = input<Date>(new Date(0));
  /** Rows that come into sight by an act (a fold opened, Show more, an idea put in): they fade in, opacity only, at once under reduced motion. */
  readonly fresh = input<ReadonlySet<string>>(new Set());
  /** The idea the preview shows. */
  readonly openKey = input<string | null>(null);
  readonly opened = output<string>();
  /** A move in our order runs: the rows carry their names so the view transition slides them (`withReorderMotion`). */
  protected readonly sliding = computed(() => reordering().has(IDEAS_LIST));
}
