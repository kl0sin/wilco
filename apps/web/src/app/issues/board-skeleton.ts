import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { Status } from '@wilco/contracts';
import { BoardLaneSwitch, TWO_LANES } from './board-lane-switch';

/** The board while it loads (board-c-states frame 01): the shapes of the heading, the scope and the row under it, a column for each of the board's open lanes (three while they are not known) with its head and three skeleton cards, laid out in the strip as the board's lanes will be, and the Done column as the board will draw it: the panel's skeleton rows, or folded, its rail. Drawn inside the page state, which hides it from screen readers and says "Loading the board…"; the blocks appear once the wait has lasted (`.wl-skeleton`), and stand still under reduced motion. */
@Component({
  selector: 'app-board-skeleton',
  styleUrls: ['./board-lanes.css', './board-head.css'],
  imports: [BoardLaneSwitch],
  host: { '[class.single]': 'single()' },
  template: `
    <div class="head">
      <span class="text"
        ><span class="wl-skeleton title"></span
        ><span class="ctx-beside"><span class="wl-skeleton line"></span></span
      ></span>
      @if (scope()) {
        <span class="wl-skeleton scope"></span>
      }
      <span class="wl-skeleton action"></span>
      <span class="tools">
        <!-- The sprint's line on a line of its own, where the board puts it under the title (board-head.css). -->
        <span class="ctx-below"><span class="wl-skeleton line"></span></span>
        <span class="wl-skeleton search"></span>
        @for (chip of chips; track $index) {
          <span class="wl-skeleton chip" [style.inline-size.px]="chip"></span>
        }
        @if (returning()) {
          <span class="wl-skeleton chip changed"></span>
          <span class="since"
            ><span class="wl-skeleton said"></span><span class="wl-skeleton next"></span
          ></span>
        }
      </span>
    </div>
    @if (summary()) {
      <!-- The line that says what the cards show, with a view open or filters asked for (board-page.html .summary). -->
      <div class="summary"><span class="wl-skeleton said"></span></div>
    }
    @if (single()) {
      <div class="pick">
        <span class="wl-skeleton short"></span><span class="wl-skeleton select"></span>
      </div>
    }
    @if (oneLane()) {
      <!-- The board's lane switcher, its lanes named as the board will name them, so its row stands as the board's will; inert, as the rest of the outline is out of reach. -->
      <app-board-lane-switch inert [lanes]="statuses()" />
    }
    <div class="body">
      <div class="strip" #strip>
        <div class="columns" [style.--lanes]="lanes() || null">
          @for (column of columns(); track column) {
            <div class="column">
              <span class="name"
                ><span class="wl-skeleton dot"></span><span class="wl-skeleton short"></span
              ></span>
              @for (card of [0, 1, 2]; track card) {
                <span class="sk-card">
                  <span class="name"
                    ><span class="wl-skeleton dot"></span><span class="wl-skeleton line"></span
                  ></span>
                  <span class="wl-skeleton line"></span>
                  <span class="name"
                    ><span class="wl-skeleton small"></span><span class="wl-skeleton short"></span
                  ></span>
                  <span class="wl-skeleton short"></span>
                </span>
              }
            </div>
          }
        </div>
      </div>
      @if (folded()) {
        <div class="rail">
          <span class="wl-skeleton dot"></span><span class="wl-skeleton word"></span>
        </div>
      } @else {
        <div class="panel">
          @for (row of [0, 1, 2, 3, 4]; track row) {
            <span class="wl-skeleton short"></span><span class="wl-skeleton line"></span>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      --sk-title: 150px;
      --sk-line: 200px;
      --sk-short: 80px;
      --sk-bar: 12px;
      --sk-dot: 18px;
      --sk-small: 14px;
      --sk-title-height: 28px;
      --sk-action: 116px;
      --sk-search: 240px;
      --sk-changed: 208px;
      --sk-said: 251px;
      --sk-next: 119px;
      display: block;
    }
    .sk-card,
    .panel,
    .column {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
    .name {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    /* The board's page header row by row (app-page-header), so the lanes start where the board's do: the title's line with the context beside it, then the filter line and its rule's room; below 640 px the context, New issue, the search field and the filter chips each on their lines as the header wraps them at 390. The bars keep their sizes; the rows take the header's. */
    .head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-12) var(--space-20);
      padding-block-end: var(--space-12);
      margin-block-end: var(--space-24);
    }
    .text {
      display: flex;
      flex: 1 0 100%;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8) var(--space-40);
      min-block-size: var(--control-xl);
    }
    .tools {
      display: flex;
      flex: 1 0 100%;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      min-block-size: var(--control-lg);
    }
    .sk-card,
    .panel,
    .rail {
      padding: var(--space-16);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .panel,
    .rail {
      box-sizing: border-box;
      align-self: flex-start;
      margin-inline-end: var(--board-gutter);
    }
    .panel {
      flex: 0 0 var(--board-done-panel);
    }
    /* Folded, the Done column's rail (\`--done-rail\`): its glyph and its word on end. */
    .rail {
      flex: 0 0 var(--done-rail);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-10);
      padding-inline: 0;
    }
    .wl-skeleton {
      display: block;
      block-size: var(--sk-bar);
      max-inline-size: 100%;
    }
    .title {
      inline-size: var(--sk-title);
      block-size: var(--sk-title-height);
    }
    .line {
      inline-size: var(--sk-line);
    }
    .short {
      inline-size: var(--sk-short);
    }
    .dot {
      inline-size: var(--sk-dot);
      block-size: var(--sk-dot);
      border-radius: var(--radius-round);
    }
    .small {
      inline-size: var(--sk-small);
      block-size: var(--sk-small);
    }
    .word {
      inline-size: var(--sk-bar);
      block-size: var(--sk-short);
    }
    .action,
    .scope {
      display: none;
    }
    .search,
    .chip,
    .next {
      border-radius: var(--radius-pill);
    }
    .search {
      inline-size: var(--sk-search);
      block-size: var(--control-lg);
    }
    .chip {
      block-size: var(--control-md);
    }
    .changed {
      inline-size: var(--sk-changed);
    }
    /* The since-line closes the filter line, on a line of its own where it does not fit, its button under its sentence where the sheet is narrower than both (board-page.css, board-since.ts). */
    .since {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-10);
      max-inline-size: 100%;
      margin-inline-start: auto;
    }
    .said {
      inline-size: var(--sk-said);
      margin-block: calc((var(--lh-small) - var(--sk-bar)) / 2);
    }
    .next {
      inline-size: var(--sk-next);
      block-size: var(--control-sm);
    }
    /* The sprint's line under the title: the board's own line (board-page.css .below), its bar in the middle. */
    .ctx-below {
      flex: 1 0 100%;
      align-items: center;
      min-block-size: var(--lh-body);
    }
    .summary {
      display: flex;
      align-items: center;
      min-block-size: var(--space-24);
      margin-block-end: var(--space-16);
    }
    /* In the page's gutters already: the switcher's own margin (board-lanes.css) keeps only its foot. */
    :host app-board-lane-switch {
      margin-inline: 0;
    }
    .pick {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      margin-block-end: var(--space-16);
    }
    .pick .short {
      margin-block: calc((var(--lh-body) - var(--sk-bar)) / 2);
    }
    .select {
      inline-size: 100%;
      block-size: var(--control-xl);
      border-radius: var(--radius-md);
    }
    @media (width < 640px) {
      .head {
        gap: 0;
      }
      .text {
        flex-direction: column;
        align-items: flex-start;
        gap: var(--space-8);
        min-block-size: 0;
      }
      .text .title {
        margin-block: calc((var(--control-xl) - var(--sk-title-height)) / 2);
      }
      .text .line {
        margin-block: calc((var(--lh-body) - var(--sk-bar)) / 2);
      }
      .action,
      .scope {
        display: block;
        inline-size: var(--sk-action);
        block-size: var(--control-md);
        margin-block-start: var(--space-16);
        border-radius: var(--radius-pill);
      }
      /* The scope switch's line, the whole width, New issue under it (board-page.css .scope). */
      .scope {
        inline-size: 100%;
      }
      .scope + .action {
        margin-block-start: var(--space-8);
      }
      .tools {
        margin-block-start: var(--space-12);
      }
      .search {
        inline-size: 100%;
      }
    }
    /* The board's own strip (board-page.css, board-lanes.css): from the sheet's edge to its edge, the strip from the gutter (its start and the lanes' 4 px from board-lanes.css, as the board's), the lanes in whole lanes as the board will lay them (\`--lanes\`, the open lanes when known), the Done column beside it open or folded as the board will draw it, so no lane moves when the board arrives. */
    .body {
      display: flex;
      gap: var(--board-gap);
      margin-inline: calc(-1 * var(--board-gutter));
    }
    .strip {
      flex: 1;
      min-inline-size: 0;
      overflow-x: hidden;
    }
    .columns {
      display: flex;
      gap: var(--board-gap);
      inline-size: max-content;
      box-sizing: border-box;
    }
    .column {
      flex: 0 0 var(--column-width);
      min-inline-size: 0;
    }
    /* One column below 600 px, in the sheet's gutters. */
    :host(.single) .body {
      margin-inline: 0;
    }
    :host(.single) .strip {
      margin: 0;
      overflow: visible;
    }
    :host(.single) .columns {
      inline-size: auto;
      padding: 0;
    }
    :host(.single) :is(.column:not(:first-child), .panel, .rail) {
      display: none;
    }
    :host(.single) .column {
      flex: 1;
    }
    /* The Column select names the one column; the board draws no head in it. */
    :host(.single) .column > .name {
      display: none;
    }
  `,
})
export class BoardSkeleton {
  /** The one-column board below 600 px. */
  readonly single = input(false);
  /** The Done column as the board will draw it (\`foldedFor\`): its rail, or the open panel. */
  readonly folded = input(false);
  /** The board's open lanes when known (0 while not): as many columns, sharing the strip as the board's lanes will. */
  readonly lanes = input(0);
  protected readonly columns = computed(() => [...Array(this.lanes() || 3).keys()]);
  /** A visit to compare with: the board will draw its changed filter and since-line (\`BoardStore.returning\`). */
  readonly returning = input(false);
  /** The filter chips' widths (Epic, Type, Assignee with Me, Priority, Label), so they wrap into as many lines as the chips will. */
  protected readonly chips = [67, 70, 163, 85, 73];
  /** The open lanes' statuses when the project has answered (`BoardStore.openStatuses`): the lane switcher names them where the strip will hold one lane. Empty while only their count is known: then no switcher row is drawn. */
  readonly statuses = input<readonly Status[]>([]);
  /** The board will draw its scope switch (`BoardStore.runsSprints`), on a line of its own below 640 px. */
  readonly scope = input(false);
  /** The board will draw its summary line (a view open, or filters asked for). */
  readonly summary = input(false);
  private readonly strip = viewChild<ElementRef<HTMLElement>>('strip');
  /** The strip's own width, as the board measures its own (board-page.ts `stripWidth`). */
  private readonly stripWidth = signal(0);
  protected readonly oneLane = computed(() => {
    const width = this.stripWidth();
    return !this.single() && width > 0 && width < TWO_LANES && this.statuses().length > 1;
  });

  constructor() {
    afterRenderEffect((cleanup) => {
      const strip = this.strip()?.nativeElement;
      this.stripWidth.set(strip?.clientWidth ?? 0);
      if (!strip || typeof ResizeObserver !== 'function') return;
      const observer = new ResizeObserver(() => this.stripWidth.set(strip.clientWidth));
      observer.observe(strip);
      cleanup(() => observer.disconnect());
    });
  }
}
