import { Component, input } from '@angular/core';
import type { ProjectListItem } from '@wilco/contracts';
import { ProjectRow } from './project-row';

/** The projects as one list card (projects mockup): a column head for sight, then one row per project, its cells (and its link to the issues) drawn by `ProjectRow` on the grid set here. `null` draws placeholder rows of the same shape while the list is on its way (inside the page state, which says the words). Without `head`, no column head (the archived list under the main one). With `stagger`, rows fade in one after another: the page asks for it only when the rows arrive after the placeholder (4.2). Below 640 px a row keeps the tile, the name and the last 14 days; yours and the faces stay in its description. */
@Component({
  selector: 'app-project-list',
  imports: [ProjectRow],
  template: `
    @if (head()) {
      <div class="cols" aria-hidden="true">
        <span class="project" i18n>Project</span>&ngsp;<span i18n>Yours</span>&ngsp;<span i18n
          >Last 14 days</span
        >
      </div>
    }
    @if (projects(); as projects) {
      <div class="wl-list" [class.wl-stagger]="stagger()">
        @for (project of projects; track project.id) {
          <div class="wl-row row" [style.--i]="$index">
            <app-project-row [project]="project" />
          </div>
        }
      </div>
    } @else {
      <div class="wl-list">
        @for (width of placeholders; track $index) {
          <div class="wl-row row">
            <span class="wl-skeleton tile"></span>
            <span class="lines">
              <span class="wl-skeleton name" [style.--w]="width"></span>
              <span class="wl-skeleton line"></span>
            </span>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      --project-tile: 48px;
      --project-mine: 170px;
      --project-activity: 200px;
      --project-people: 84px;
      --project-columns: var(--project-tile) minmax(0, 1.6fr) var(--project-mine)
        var(--project-activity) var(--project-people);
      --skeleton-name: 16px;
      --skeleton-line: 12px;
      display: block;
    }
    .cols,
    .row {
      display: grid;
      grid-template-columns: var(--project-columns);
      column-gap: var(--space-20);
      padding-inline: var(--space-24);
    }
    /* 12 px on the body's 20 px line, as drawn. */
    .cols {
      padding-block-end: var(--space-8);
      font-size: var(--fs-caption);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .project {
      grid-column: 1 / span 2;
    }
    .row {
      grid-template-areas: 'tile name mine activity people';
      align-items: center;
      padding-block: var(--space-16);
    }
    .tile {
      grid-area: tile;
      inline-size: var(--project-tile);
      block-size: var(--project-tile);
    }
    .lines {
      grid-area: name;
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
    }
    .name {
      inline-size: var(--w);
      block-size: var(--skeleton-name);
    }
    .line {
      inline-size: 70%;
      block-size: var(--skeleton-line);
    }
    @media (width < 640px) {
      .cols {
        display: none;
      }
      .row {
        grid-template-columns: var(--project-tile) minmax(0, 1fr);
        grid-template-areas: 'tile name' 'tile activity';
        column-gap: var(--space-16);
        row-gap: var(--space-8);
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class ProjectList {
  /** null while the list is on its way. */
  readonly projects = input.required<readonly ProjectListItem[] | null>();
  readonly stagger = input(false);
  /** The column head; the archived projects' list under the main one goes without (settings-issue-fields frame 13). */
  readonly head = input(true);
  /** Widths of the placeholder names, so the rows do not look stamped. */
  protected readonly placeholders = ['30%', '22%', '36%'];
}
