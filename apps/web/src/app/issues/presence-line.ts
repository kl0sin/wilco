import {
  CdkConnectedOverlay,
  CdkOverlayOrigin,
  type ConnectedPosition,
} from '@angular/cdk/overlay';
import {
  Component,
  ElementRef,
  LOCALE_ID,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../ui/atoms/face';
import { FaceStack } from '../ui/molecules/face-stack';

/** Under the faces from their start, else above; pushed onto the screen when neither fits (390). */
const POSITIONS: ConnectedPosition[] = [
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 6 },
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
];

let lines = 0;

/** Who else has this issue open (live updates design, "Presence"; next-020 set 2, option C): a quiet line under the title, the faces and the words ("idea" on an idea's page). The words name one to three people; from four on the first two to arrive and "and others". At most three faces, as the face stack draws them, never a count. The faces are a button listing everyone ("Looking at this issue now"); Escape or a press elsewhere closes the list and focus stays on the button; an open list takes that Escape before a preview does (`data-takes-escape`). A face fades in as its person arrives. Draws nothing for nobody. */
@Component({
  selector: 'app-presence-line',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, Face, FaceStack],
  host: { '[class.shown]': 'people().length > 0' },
  template: `
    @let all = people();
    @if (all.length) {
      <button
        #trigger
        type="button"
        class="faces"
        cdkOverlayOrigin
        #origin="cdkOverlayOrigin"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? listId : null"
        [attr.aria-label]="label()"
        [attr.data-takes-escape]="open() || null"
        (click)="open.set(!open())"
      >
        <app-face-stack class="arrive" [people]="all" [size]="20" decorative />
      </button>
      <span class="words">
        @if (idea()) {
          @switch (all.length) {
            @case (1) {
              <ng-container i18n
                ><b>{{ all[0]?.name }}</b> is looking at this idea.</ng-container
              >
            }
            @case (2) {
              <ng-container i18n
                ><b>{{ all[0]?.name }} and {{ all[1]?.name }}</b> are looking at this
                idea.</ng-container
              >
            }
            @case (3) {
              <ng-container i18n
                ><b>{{ all[0]?.name }}, {{ all[1]?.name }} and {{ all[2]?.name }}</b> are looking at
                this idea.</ng-container
              >
            }
            @default {
              <ng-container i18n
                ><b>{{ all[0]?.name }}, {{ all[1]?.name }} and others</b> are looking at this
                idea.</ng-container
              >
            }
          }
        } @else {
          @switch (all.length) {
            @case (1) {
              <ng-container i18n
                ><b>{{ all[0]?.name }}</b> is looking at this issue.</ng-container
              >
            }
            @case (2) {
              <ng-container i18n
                ><b>{{ all[0]?.name }} and {{ all[1]?.name }}</b> are looking at this
                issue.</ng-container
              >
            }
            @case (3) {
              <ng-container i18n
                ><b>{{ all[0]?.name }}, {{ all[1]?.name }} and {{ all[2]?.name }}</b> are looking at
                this issue.</ng-container
              >
            }
            @default {
              <ng-container i18n
                ><b>{{ all[0]?.name }}, {{ all[1]?.name }} and others</b> are looking at this
                issue.</ng-container
              >
            }
          }
        }
      </span>
      <ng-template
        cdkConnectedOverlay
        [cdkConnectedOverlayOrigin]="origin"
        [cdkConnectedOverlayOpen]="open()"
        [cdkConnectedOverlayPositions]="positions"
        [cdkConnectedOverlayPush]="true"
        [cdkConnectedOverlayViewportMargin]="8"
        (detach)="open.set(false)"
        (overlayOutsideClick)="outside($event)"
        (overlayKeydown)="key($event)"
      >
        <div class="wl-menu-panel names" [id]="listId">
          @if (idea()) {
            <p class="head" [id]="listId + '-head'" i18n>Looking at this idea now</p>
          } @else {
            <p class="head" [id]="listId + '-head'" i18n>Looking at this issue now</p>
          }
          <ul [attr.aria-labelledby]="listId + '-head'">
            @for (person of all; track person.id) {
              <li><app-face [person]="person" [size]="20" decorative />{{ person.name }}</li>
            }
          </ul>
        </div>
      </ng-template>
    }
  `,
  styles: `
    /* The prototype's .here-line, 12 under the title, as "Delivers the idea" stands. */
    :host {
      display: none;
    }
    :host(.shown) {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      margin-block-start: var(--space-12);
      font-size: calc((var(--fs-small) + var(--fs-body)) / 2);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    /* A 24 px target around the 20 px faces, centred on the first line. */
    .faces {
      flex: none;
      display: inline-flex;
      align-items: center;
      min-block-size: var(--space-24);
      min-inline-size: var(--space-24);
      margin-block: calc((var(--lh-small) - var(--space-24)) / 2);
      margin-inline-start: calc(-1 * var(--space-2));
      padding: var(--space-2);
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .names {
      --menu-min-width: 200px;
      gap: var(--space-6);
      padding: var(--space-10) var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    .head {
      margin: 0;
      font-size: var(--fs-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    ul {
      display: grid;
      gap: var(--space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--space-8);
      font-weight: var(--fw-semibold);
      overflow-wrap: anywhere;
    }
  `,
})
export class PresenceLine {
  /** Who else has the issue open, by first arrival; never the reader. */
  readonly people = input.required<readonly PersonRef[]>();
  /** On an idea's page: the words say "idea". */
  readonly idea = input(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly positions = POSITIONS;
  protected readonly listId = `wl-presence-${++lines}`;
  protected readonly open = signal(false);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = new Intl.ListFormat(inject(LOCALE_ID), {
    style: 'long',
    type: 'conjunction',
  });
  /** Everyone, as the list behind the faces names them. */
  protected readonly label = computed(() => {
    const names = this.list.format(this.people().map((p) => p.name));
    return this.idea()
      ? $localize`Looking at this idea: ${names}:names:`
      : $localize`Looking at this issue: ${names}:names:`;
  });

  constructor() {
    // The last person left: the list has nobody to name.
    effect(() => {
      if (this.people().length === 0) this.open.set(false);
    });
  }

  /** Whether the button or its list holds focus: the header asks before the line goes, so only that focus moves to the title. */
  holdsFocus(): boolean {
    const now = document.activeElement;
    return (
      now !== null &&
      (this.host.contains(now) || !!document.getElementById(this.listId)?.contains(now))
    );
  }

  /** A press on the faces themselves toggles the list by its click. */
  protected outside(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (!target || !this.trigger()?.nativeElement.contains(target)) this.open.set(false);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.open.set(false);
    this.trigger()?.nativeElement.focus();
  }
}
