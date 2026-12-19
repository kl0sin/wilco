import { DatePipe } from '../ui/format/date';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ASSIGNED_CAP, type ProjectListItem } from '@wilco/contracts';
import { ActivityStrip } from '../ui/atoms/activity-strip';
import { Chip } from '../ui/atoms/chip';
import { ProjectTile } from '../ui/atoms/project-tile';
import { LastChangePipe } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { FaceStack } from '../ui/molecules/face-stack';
import { ListRow } from '../ui/molecules/list-row';

let rows = 0;

/** The ids of a row's cells, from the row's own number (two lists on one page may show the same project), so the row's link can be described by them (`ListRow`). `details` lists the cells that describe the row: the description when there is one, then yours, the last 14 days and the people. */
function projectRowIds(base: string, project: Pick<ProjectListItem, 'description'>) {
  const ids = {
    description: `${base}-description`,
    mine: `${base}-mine`,
    activity: `${base}-activity`,
    people: `${base}-people`,
  };
  const details = [
    project.description ? ids.description : null,
    ids.mine,
    ids.activity,
    ids.people,
  ];
  return { ...ids, details: details.filter((id) => id !== null).join(' ') };
}

/** The cells of one project row (projects mockup): tile, name and description, your open issues (capped, never a total), the last 14 days with the last change, and the last few faces. The name is the link to the project's issues, stretched over the row (`ListRow`) and described by the other cells. It lays out nothing itself: its cells take the grid areas `tile`, `name`, `mine`, `activity` and `people` of the row `ProjectList` draws around it. */
@Component({
  selector: 'app-project-row',
  imports: [
    DatePipe,
    RouterLink,
    ListRow,
    ProjectTile,
    Chip,
    ActivityStrip,
    FaceStack,
    LastChangePipe,
  ],
  template: `
    @let project = this.project();
    @let ids = this.ids();
    <app-project-tile class="tile" [quiet]="!!project.archivedAt" [project]="project" />
    <span class="name">
      <a
        class="title"
        [class.quiet]="!!project.archivedAt"
        appListRow
        [details]="ids.details"
        [routerLink]="['/projects', project.key]"
        >{{ project.name }}</a
      >
      @if (project.description; as description) {
        <span class="description" [id]="ids.description">{{ description }}</span>
      }
    </span>
    <span class="mine" [id]="ids.mine">
      @let mine = project.assignedToMe;
      <!-- One message with its number: the cap is a sentence of its own, the rest a plural, so a language with several plural forms says each count right. -->
      <!-- The count opens the project's issues assigned to you (flow fixes 2026-12-18): the list has no "open" choice, so it shows your done ones too. -->
      @if (mine >= cap) {
        <a
          class="to-mine"
          [routerLink]="['/projects', project.key, 'issues']"
          [queryParams]="mineQuery"
          ><app-chip tone="count" i18n><b>99+</b>&nbsp;assigned to you</app-chip></a
        >
      } @else if (mine > 0) {
        <a
          class="to-mine"
          [routerLink]="['/projects', project.key, 'issues']"
          [queryParams]="mineQuery"
          ><app-chip tone="count" i18n>{mine, plural,
            =1 {<b>1</b>&nbsp;assigned to you}
            other {<b>{{ mine }}</b>&nbsp;assigned to you}
          }</app-chip></a
        >
      } @else {
        <span class="wl-quiet" i18n>Nothing assigned to you</span>
      }
    </span>
    <span class="activity" [id]="ids.activity">
      @if (project.archivedAt; as at) {
        <!-- An archived project is read-only: when it was archived instead of its last 14 days (settings-issue-fields frame 13). -->
        <span class="wl-quiet archived" i18n
          >Archived <time [attr.datetime]="at">{{ at | date: archivedFormat(at) }}</time></span
        >
      } @else {
        <app-activity-strip [days]="project.activity" />&ngsp;
        @if (project.lastChangeAt; as at) {
          <time class="wl-quiet" [attr.datetime]="at">{{ at | lastChange }}</time>
        } @else {
          <span class="wl-quiet" i18n>No changes yet</span>
        }
      }
    </span>
    <span class="people" [id]="ids.people"><app-face-stack [people]="project.recentActors" /></span>
  `,
  styles: `
    :host {
      display: contents;
    }
    .tile {
      grid-area: tile;
    }
    .name {
      grid-area: name;
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-inline-size: 0;
    }
    /* Two lines at most; the whole name stays the link's name. */
    .title {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: anywhere;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    .description {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      color: var(--text3);
    }
    .mine {
      grid-area: mine;
      display: flex;
    }
    /* Over the row's stretched link, a 24 px target around the 22 px chip, its line kept (as For you's release). */
    .to-mine {
      position: relative;
      z-index: var(--z-content);
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      margin-block: calc((var(--control-chip) - var(--space-24)) / 2);
      border-radius: var(--radius-pill);
      text-decoration: none;
    }
    @media (hover: hover) {
      .to-mine:hover app-chip {
        text-decoration: underline;
      }
    }
    .activity {
      grid-area: activity;
      display: flex;
      align-items: center;
      gap: var(--space-16);
    }
    /* An archived project's name in the second text colour, as its tile is greyed (frame 13): the row stays a link to its read-only pages. */
    .title.quiet {
      color: var(--text2);
    }
    .people {
      grid-area: people;
      justify-self: end;
      display: flex;
    }
    /* Narrow rows keep what chooses a project; yours and the faces stay in the link's description. */
    @media (width < 640px) {
      .mine,
      .people {
        display: none;
      }
    }
  `,
})
export class ProjectRow {
  readonly project = input.required<ProjectListItem>();
  private readonly base = `wl-project-row-${++rows}`;
  protected readonly ids = computed(() => projectRowIds(this.base, this.project()));
  /** The API stops counting at the cap, so the cap means "more than 99". */
  protected readonly cap = ASSIGNED_CAP;
  protected readonly mineQuery = { assignee: 'me' };
  private readonly now = inject(NOW);

  /** "13 Nov", with the year when it is not this year's. */
  protected archivedFormat(at: string): string {
    return new Date(at).getFullYear() === this.now().getFullYear() ? 'd MMM' : 'd MMM y';
  }
}
