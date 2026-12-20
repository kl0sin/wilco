import { Component, input } from '@angular/core';

/** The board while it loads (board-c-states frame 01): the shapes of the heading, the scope and the row under it, three columns of skeleton heads and three skeleton cards each, and the panel's skeleton rows. Drawn inside the page state, which hides it from screen readers and says "Loading the board…"; the blocks appear once the wait has lasted (`.wl-skeleton`), and stand still under reduced motion. */
@Component({
  selector: 'app-board-skeleton',
  host: { '[class.single]': 'single()' },
  template: `
    <div class="head">
      <span class="wl-skeleton title"></span>
      <span class="wl-skeleton line"></span>
      <span class="tools"
        ><span class="wl-skeleton scope"></span><span class="wl-skeleton line"></span
      ></span>
    </div>
    <div class="body">
      <div class="columns">
        @for (column of [0, 1, 2]; track column) {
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
      <div class="panel">
        @for (row of [0, 1, 2, 3, 4]; track row) {
          <span class="wl-skeleton short"></span><span class="wl-skeleton line"></span>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      --sk-title: 150px;
      --sk-scope: 170px;
      --sk-line: 200px;
      --sk-short: 80px;
      --sk-bar: 12px;
      --sk-dot: 18px;
      --sk-small: 14px;
      --sk-title-height: 28px;
      --sk-scope-height: 30px;
      display: block;
    }
    .head,
    .sk-card,
    .panel,
    .column {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
    }
    .tools,
    .name {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    .head {
      margin-block-end: var(--space-24);
    }
    .body {
      display: flex;
      gap: var(--board-gap);
      overflow: hidden;
    }
    .columns {
      display: flex;
      flex: 1;
      gap: var(--board-gap);
      min-inline-size: 0;
      overflow: hidden;
      container: board-skeleton / inline-size;
    }
    /* The board's lanes (board-page.css): whole lanes of --lane-min or more sharing the row; k fit from 312k - 16 px. */
    .column {
      --lane-fit: 1;
      flex: 0 0
        max(
          var(--lane-min),
          calc((100cqi - (var(--lane-fit) - 1) * var(--board-gap)) / var(--lane-fit))
        );
    }
    @container board-skeleton (width >= 608px) {
      .column {
        --lane-fit: 2;
      }
    }
    @container board-skeleton (width >= 920px) {
      .column {
        --lane-fit: 3;
      }
    }
    @container board-skeleton (width >= 1232px) {
      .column {
        --lane-fit: 4;
      }
    }
    @container board-skeleton (width >= 1544px) {
      .column {
        --lane-fit: 5;
      }
    }
    .sk-card,
    .panel {
      padding: var(--space-16);
      border-radius: var(--radius-panel);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .panel {
      flex: 0 0 var(--board-done-panel);
      box-sizing: border-box;
      align-self: flex-start;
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
    .scope {
      inline-size: var(--sk-scope);
      block-size: var(--sk-scope-height);
      border-radius: var(--radius-pill);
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
    /* One column below 600 px. */
    :host(.single) .column:not(:first-child),
    :host(.single) .panel {
      display: none;
    }
    :host(.single) .column {
      flex: 1;
    }
  `,
})
export class BoardSkeleton {
  /** The one-column board below 600 px. */
  readonly single = input(false);
}
