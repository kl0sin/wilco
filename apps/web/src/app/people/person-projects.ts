import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { PersonProject, UserListItem } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { SearchField } from '../ui/atoms/search-field';
import { ROLE_NAMES } from './role-names';

/** Under the button, or above it when there is no room below (a phone); from its start, or from its end near the sheet's edge; pushed onto the screen when neither fits (390). */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -4 },
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
];

/** Past this many projects the list has Find a project. */
const FIND_FROM = 8;

/** Loads every project of a person, with their role there; null when it could not. */
export type ProjectsLoader = (id: string) => Promise<readonly PersonProject[] | null>;

/** A person's projects in People's table (connect and people design, "Projects", round 4 option A): up to three tiles, where they were active last first, and "and more" past three, never a number; or "Every project" for an Owner or Admin of the organisation, who is Admin in every project by that role; or "No projects". Tiles and words are one quiet button that opens "Projects of Olek B.": every project with its tile, name, key and the person's role there, most recent first, asked for when it opens, with Find a project when the list is long. Escape or a click outside closes it and focus goes back to the button. */
@Component({
  selector: 'app-person-projects',
  imports: [
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    RouterLink,
    ButtonDirective,
    Icon,
    ProjectTile,
    SearchField,
  ],
  styleUrl: './person-projects.css',
  template: `
    @let every = everyProject();
    @if (!every && !person().projects?.length) {
      <span class="none" i18n>No projects</span>
    } @else {
      <button
        #trigger
        type="button"
        class="open"
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        [attr.aria-haspopup]="'dialog'"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="label()"
        [class.more]="!every && person().moreProjects"
        (click)="open() ? close(false) : show()"
      >
        @if (!every) {
          <span class="tiles">
            @for (key of person().projects; track key) {
              <app-project-tile [project]="{ id: key, key }" [size]="24" />
            }
          </span>
        }
        <span class="tail">
          @if (every) {
            <span class="words" i18n>Every project</span>
          } @else if (person().moreProjects) {
            <span class="words">{{ andMore }}</span>
          }
          <app-icon name="chevron-down" [size]="10" />
        </span>
      </button>
      <ng-template
        cdkConnectedOverlay
        [cdkConnectedOverlayOrigin]="origin"
        [cdkConnectedOverlayOpen]="open()"
        [cdkConnectedOverlayPositions]="positions"
        [cdkConnectedOverlayPush]="true"
        [cdkConnectedOverlayViewportMargin]="16"
        (attach)="settle()"
        (detach)="close(false)"
        (overlayOutsideClick)="close(false)"
        (overlayKeydown)="$event.key === 'Escape' && close(true)"
      >
        <div
          #panel
          class="wl-menu-panel pop"
          role="dialog"
          [attr.aria-label]="title()"
          tabindex="-1"
        >
          <p class="title">{{ title() }}</p>
          @if (every) {
            <p class="note">{{ note() }}</p>
          } @else {
            @let list = rows();
            @if (list === undefined) {
              <p class="group" role="status" i18n>Loading the projects…</p>
            } @else if (list === null) {
              <p class="group" role="status" i18n>The projects could not be loaded.</p>
              <button type="button" appButton size="md" class="again" (click)="fetch()" i18n>
                Try again
              </button>
            } @else {
              @if (list.length > findFrom) {
                <app-search-field class="find" size="md" [label]="findLabel" [(value)]="query" />
              }
              <p class="group" [id]="headId">
                @if (shown().length) {
                  <ng-container i18n>Most recent first</ng-container>
                } @else {
                  <ng-container i18n>No project matches</ng-container>
                }
              </p>
              <ul [attr.aria-labelledby]="headId">
                @for (project of shown(); track project.key) {
                  <li>
                    <a [routerLink]="['/projects', project.key]" (click)="close(false)">
                      <app-project-tile
                        [project]="{ id: project.key, key: project.key }"
                        [size]="28"
                      />
                      <span class="words"
                        ><span class="name">{{ project.name }}&ngsp;</span
                        ><span class="key">{{ project.key }}</span></span
                      >&ngsp;<span class="role">{{ roleNames[project.role] }}</span>
                    </a>
                  </li>
                }
              </ul>
            }
          }
        </div>
      </ng-template>
    }
  `,
})
export class PersonProjects {
  private readonly injector = inject(Injector);
  readonly person = input.required<UserListItem>();
  /** Asked when the list opens, so the table's answer stays small. */
  readonly load = input.required<ProjectsLoader>();

  protected readonly positions = POSITIONS;
  protected readonly findFrom = FIND_FROM;
  protected readonly roleNames = ROLE_NAMES;
  protected readonly andMore = $localize`and more`;
  protected readonly findLabel = $localize`Find a project`;
  protected readonly headId = `wl-person-projects-${++lists}`;
  protected readonly open = signal(false);
  protected readonly query = signal('');
  /** undefined while asked, null when it failed. */
  protected readonly rows = signal<readonly PersonProject[] | null | undefined>(undefined);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly overlay = viewChild(CdkConnectedOverlay);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private asked = 0;

  protected readonly everyProject = computed(() =>
    ['Owner', 'Admin'].includes(this.person().organisationRole),
  );
  protected readonly title = computed(() => $localize`Projects of ${this.person().name}:name:`);
  protected readonly note = computed(() =>
    this.person().organisationRole === 'Owner'
      ? $localize`An Owner of the organisation is Admin in every project.`
      : $localize`An Admin of the organisation is Admin in every project.`,
  );
  /** The visible words come first in the name: the tiles are drawn keys, read here as keys. */
  protected readonly label = computed(() => {
    const person = this.person();
    const words = this.everyProject()
      ? $localize`Every project`
      : [(person.projects ?? []).join(', '), person.moreProjects ? this.andMore : '']
          .filter(Boolean)
          .join(' ');
    return `${this.title()}: ${words}`;
  });
  protected readonly shown = computed(() => {
    const query = this.query().trim().toLocaleLowerCase();
    const rows = this.rows() ?? [];
    return query
      ? rows.filter((row) =>
          [row.name, row.key].some((text) => text.toLocaleLowerCase().includes(query)),
        )
      : rows;
  });

  protected show(): void {
    this.query.set('');
    this.open.set(true);
    if (!this.everyProject()) void this.fetch();
  }

  protected async fetch(): Promise<void> {
    const asked = ++this.asked;
    this.rows.set(undefined);
    const rows = await this.load()(this.person().id);
    if (asked !== this.asked || !this.open()) return;
    this.rows.set(rows);
    this.settle();
  }

  /** Once the panel shows what it holds: placed again (a long list may now fit only above the button), and the focus in Find, else on the panel. */
  protected settle(): void {
    afterNextRender(
      () => {
        this.overlay()?.overlayRef?.updatePosition();
        const panel = this.panel()?.nativeElement;
        if (!panel || (panel.contains(document.activeElement) && document.activeElement !== panel))
          return;
        (panel.querySelector<HTMLElement>('app-search-field input') ?? panel).focus();
      },
      { injector: this.injector },
    );
  }

  protected close(refocus: boolean): void {
    if (!this.open()) return;
    this.open.set(false);
    this.asked++;
    if (refocus) this.trigger()?.nativeElement.focus();
  }
}

let lists = 0;
