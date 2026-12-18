import { CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, computed, input, output, signal, type TemplateRef } from '@angular/core';
import type { PersonRef } from '@wilco/contracts';
import { Face } from '../atoms/face';
import { Icon } from '../atoms/icon';
import { MENU_POSITIONS_START } from '../atoms/menu';

/** A face toggle of a group pill: the person, whether their filter is on, and an optional word shown beside the face ("Me", or the person's name, which gives way with an ellipsis when the pill runs out of room). */
export interface FilterFace {
  person: PersonRef;
  pressed: boolean;
  label?: string;
}

/** How many values the pill shows before "+N", and how many faces a group shows. */
const SHOWN_VALUES = 2;
const SHOWN_FACES = 3;

/** The trigger of a filter menu (controls-m6 mockup frames 06 and 07; docs/design/design-system.md 5.5 Filter pill, group pill): a 32 px pill named by its label alone while nothing is chosen ("Status"), and with every chosen value once something is ("Status: In progress, Code review"), while it shows two values and "+N" (chosen values, never a count that grows with data). A clear button ("Clear status filter") sits beside it while it is active. Given `faces`, it is a group pill instead (assignee): `role="group"` named by the label, a face toggle per person (`aria-pressed`, "Show issues assigned to Anna K."), three at most and "+N", and a chevron button that opens the menu and is named like the plain pill. The page composes it with an `app-filter-menu`, whose `menu()` it opens (milestone 6 decision 13). */
@Component({
  selector: 'app-filter-pill',
  imports: [CdkMenuTrigger, Face, Icon],
  template: `
    @if (faces().length) {
      <div class="pill" role="group" [class.on]="active()" [attr.aria-label]="label()">
        <span class="label" aria-hidden="true">{{ words().length ? labelled() : label() }}</span>
        @if (words().length) {
          <!-- Chosen values no face stands for ("Unassigned"), said in the chevron's name. -->
          <span class="values words" aria-hidden="true">{{ words().join(', ') }}</span>
        }
        @for (face of shownFaces(); track face.person.id) {
          <button
            type="button"
            class="toggle"
            [class.named]="face.label === face.person.name"
            [attr.aria-pressed]="face.pressed"
            [attr.aria-label]="assignedTo(face)"
            (click)="toggled.emit(face.person.id)"
          >
            <app-face [person]="face.person" [size]="24" decorative />
            @if (face.label) {
              <span class="word">{{ face.label }}</span>
            }
          </button>
        }
        @if (moreFaces(); as more) {
          <span class="more">+{{ more }}</span>
        }
        <button
          type="button"
          class="chevron"
          [cdkMenuTriggerFor]="menu()"
          [cdkMenuPosition]="positions()"
          #group="cdkMenuTriggerFor"
          (cdkMenuOpened)="opened.emit()"
          [attr.aria-label]="name()"
        >
          <app-icon [name]="group.isOpen() ? 'chevron-up' : 'chevron-down'" [size]="10" />
        </button>
      </div>
    } @else if (pressed() !== null) {
      <!-- A filter of its own state, without a menu (the board's "Changed since my last visit"): a toggle with the page's glyph, the active ring and a check while pressed. -->
      <div class="pill" [class.on]="pressed()">
        <button
          type="button"
          class="open toggled"
          [attr.aria-pressed]="pressed()"
          (click)="pressedChange.emit(!pressed())"
        >
          <ng-content select="[pillGlyph]" /><span>{{ label() }}</span>
          @if (pressed()) {
            <app-icon name="check" [size]="10" />
          }
        </button>
      </div>
    } @else {
      <div class="pill" [class.on]="active()">
        <button
          type="button"
          class="open"
          [cdkMenuTriggerFor]="menu()"
          [cdkMenuPosition]="positions()"
          #plain="cdkMenuTriggerFor"
          (cdkMenuOpened)="opened.emit()"
          [attr.aria-label]="name()"
        >
          <span class="label">{{ active() ? labelled() : label() }}</span>
          @if (active()) {
            &ngsp;<span class="values">{{ shownValues() }}</span>
            @if (moreValues(); as more) {
              &ngsp;<span class="count">+{{ more }}</span>
            }
          }
          <app-icon [name]="plain.isOpen() ? 'chevron-up' : 'chevron-down'" [size]="10" />
        </button>
        @if (active()) {
          <button
            type="button"
            class="clear"
            [attr.aria-label]="clearName()"
            (click)="cleared.emit()"
          >
            <app-icon name="close" [size]="10" />
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      --pill-max: 340px;
      --pill-round: var(--control-sm);
      display: inline-flex;
      max-inline-size: 100%;
    }
    .pill {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      max-inline-size: 100%;
      min-block-size: var(--control-md);
      border-radius: var(--radius-pill);
      background: var(--field);
      box-shadow: var(--ring-control);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-ui);
      color: var(--text);
      white-space: nowrap;
      transition: var(--transition-colors);
    }
    /* Active: a 1.5 px ring in the selection colour on a faint ink tint. */
    .pill.on {
      --filter-pill-on-ring: inset 0 0 0 1.5px var(--select-ring);
      background: color-mix(in srgb, var(--ink) 6%, var(--field));
      box-shadow: var(--filter-pill-on-ring);
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-inline-size: 0;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .open {
      align-self: stretch;
      max-inline-size: var(--pill-max);
      padding-block: 0;
      padding-inline: var(--space-14) var(--space-10);
      border-radius: var(--radius-pill);
    }
    .label {
      color: var(--text2);
    }
    .toggled {
      gap: var(--space-8);
      padding-inline-start: var(--space-12);
    }
    /* 8 px between the label and the first face, as frame 02 draws it (the pill's own gap is 4). */
    .pill[role='group'] > .label {
      padding-inline: var(--space-14) var(--space-4);
    }
    .values {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: var(--fw-strong);
    }
    .words {
      margin-inline-end: var(--space-4);
    }
    .count,
    .more {
      font-weight: var(--fw-strong);
    }
    app-icon {
      color: var(--text2);
    }
    .clear,
    .chevron {
      justify-content: center;
      flex-shrink: 0;
      inline-size: var(--space-24);
      block-size: var(--space-24);
      margin-inline-end: var(--space-4);
      border-radius: var(--radius-round);
      color: var(--text2);
      transition: var(--transition-colors);
    }
    .chevron {
      inline-size: var(--pill-round);
      block-size: var(--pill-round);
      margin-inline-end: var(--space-2);
    }
    .toggle {
      flex-shrink: 0;
      min-block-size: var(--space-24);
      padding-inline-end: var(--space-2);
      border-radius: var(--radius-pill);
    }
    /* A person's name gives way with an ellipsis, as the plain pill's values do; the faces, a word like "Me" and the chevron keep their size. */
    .toggle.named {
      flex-shrink: 1;
    }
    .toggle app-face {
      flex-shrink: 0;
    }
    .word {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* Pressed: a ring and gap in the selection colour; not pressed: dimmed, so the state never rests on colour alone. */
    .toggle app-face {
      border-radius: var(--radius-round);
      transition: opacity var(--dur-fast) var(--curve-out);
    }
    .toggle[aria-pressed='true'] app-face {
      --filter-pill-toggle-ring: 0 0 0 2px var(--field), 0 0 0 3.5px var(--select-dot);
      box-shadow: var(--filter-pill-toggle-ring);
    }
    .toggle[aria-pressed='false'] app-face {
      opacity: 0.6;
    }
    .toggle[aria-pressed='false'] .word {
      color: var(--text2);
    }
    @media (hover: hover) {
      .clear:hover,
      .chevron:hover {
        background: var(--hover-veil);
        color: var(--text);
      }
    }
  `,
})
export class FilterPill {
  /** "Status". */
  readonly label = input.required<string>();
  /** The clear button's name, a whole sentence from the page ("Clear the status filter"). */
  readonly clearLabel = input<string>();
  /** The display names of the chosen values, in order. */
  readonly values = input<readonly string[]>([]);
  /** The menu the pill opens; none for a toggle (`pressed`). */
  readonly menu = input<TemplateRef<unknown> | null>(null);
  /** Given, the pill is a toggle of this state instead of a menu (its glyph projected as `pillGlyph`), and emits the state asked for. */
  readonly pressed = input<boolean | null>(null);
  readonly pressedChange = output<boolean>();
  /** A group pill when given (assignee): "Me" and the people already chosen. */
  readonly faces = input<readonly FilterFace[]>([]);
  /** The chosen values of a group pill that no face stands for ("Unassigned"), shown as words after its label. */
  readonly words = input<readonly string[]>([]);
  /** A face's person id. */
  readonly toggled = output<string>();
  readonly cleared = output<void>();
  /** The menu opened: a page counts a gesture from here (one history entry for the toggles that follow) and loads options it has not read yet. */
  readonly opened = output<void>();

  /** A new list each time `reposition()` asks: CDK places an open menu again from scratch when its positions change. */
  protected readonly positions = signal(MENU_POSITIONS_START);
  protected readonly active = computed(() => this.values().length > 0);
  /** Every value, and the visible text first ("Type: Bug, Story +2 more: Task, Epic"), so what is seen is part of what is said (WCAG 2.5.3). */
  protected readonly name = computed(() => {
    const values = this.values();
    if (!values.length) return this.label();
    const shown = values.slice(0, SHOWN_VALUES).join(', ');
    const rest = values.slice(SHOWN_VALUES);
    return rest.length
      ? $localize`${this.label()}:label:: ${shown}:shown: +${rest.length}:count: more: ${rest.join(', ')}:rest:`
      : $localize`${this.label()}:label:: ${shown}:shown:`;
  });
  /** "Status:" before the values. */
  protected readonly labelled = computed(() => $localize`${this.label()}:label::`);
  protected readonly shownValues = computed(() => this.values().slice(0, SHOWN_VALUES).join(', '));
  protected readonly moreValues = computed(() => Math.max(0, this.values().length - SHOWN_VALUES));
  /** The page's sentence; without one the label is put in a whole message as it is, never changed in code. */
  protected readonly clearName = computed(
    () => this.clearLabel() ?? $localize`Clear the filter: ${this.label()}:label:`,
  );
  protected readonly shownFaces = computed(() => this.faces().slice(0, SHOWN_FACES));
  protected readonly moreFaces = computed(() => Math.max(0, this.faces().length - SHOWN_FACES));

  /** Places an open menu again from its first position that fits, after it grew (its options arrived once it was open): CDK keeps the position it chose for the menu's first, smaller size, so a long list would run off the screen's bottom instead of opening above the pill. */
  reposition(): void {
    this.positions.set([...MENU_POSITIONS_START]);
  }

  /** Names the person, or the word shown beside the face ("Me"), so the visible text is in the name. */
  protected assignedTo(face: FilterFace): string {
    return $localize`Show issues assigned to ${face.label ?? face.person.name}:name:`;
  }
}
