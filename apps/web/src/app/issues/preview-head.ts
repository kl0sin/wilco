import {
  CdkMenu,
  CdkMenuGroup,
  CdkMenuItem,
  CdkMenuItemRadio,
  CdkMenuTrigger,
} from '@angular/cdk/menu';
import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import type { ClickChoiceValue } from '../session/click-choice';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { KeyCap } from '../ui/atoms/key-cap';
import { MENU_POSITIONS, MenuItem, MenuPanel } from '../ui/atoms/menu';

let heads = 0;

/** The preview's head (issue preview design, "The pane", "The modal on the board"): outside the body's scroll, 52 px with a hairline under it. At its start the walk hint, J K "walk" in `--text3` with the app's key caps, left out without hover or without a walk; at its end "Open DSP-221" as a line button with the ↵ cap beside it, outside its ring (as Edit stands with E), left out in the missing state; then "More for the preview" (a ghost icon button, the `more` glyph), whose menu holds the person's click setting: on the panel outside the menu role the heading "A click on an issue" and under it "Space and Alt-click always preview." (as the account menu's Theme and its note), then the radio group "Shows a preview" / "Opens the page" (design, "The click setting"); where the issue offers it, after a separator, the issue's own "Delete issue…", which a frame's key line does not draw (polish 2, point 2: one "⋯" in a frame); then Close, a ghost icon button named "Close the preview" with Escape as its shortcut. Presentational: it sends `toPage`, `chosen`, `remove` and `dismissed`. */
@Component({
  selector: 'app-preview-head',
  imports: [
    ButtonDirective,
    Icon,
    KeyCap,
    CdkMenu,
    CdkMenuGroup,
    CdkMenuItem,
    CdkMenuItemRadio,
    CdkMenuTrigger,
    MenuItem,
    MenuPanel,
  ],
  template: `
    @if (walk()) {
      <!-- What J and K do, for the eye: the frame's keys are said by its opening sentence and the keys' own names. -->
      <span class="walk" aria-hidden="true"
        ><app-key-cap [key]="'J'" /><app-key-cap [key]="'K'" /><span i18n>walk</span>
        @if (lanes()) {
          <app-key-cap [key]="'←'" /><app-key-cap [key]="'→'" /><span i18n>lanes</span>
        }
      </span>
    }
    @if (open()) {
      <span class="open">
        <button
          type="button"
          appButton="line"
          size="sm"
          [attr.aria-keyshortcuts]="'Enter'"
          (click)="toPage.emit()"
        >
          @if (idea()) {
            <ng-container i18n>Open the idea</ng-container>
          } @else {
            <ng-container i18n
              >Open <span class="key">{{ key() }}</span></ng-container
            >
          }
        </button>
        <app-key-cap [key]="'↵'" />
      </span>
    }
    <button
      #more
      type="button"
      class="icon"
      appButton="ghost"
      size="md"
      aria-label="More for the preview"
      i18n-aria-label
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="positions"
    >
      <app-icon name="more" [size]="16" />
    </button>
    <ng-template #menu>
      <!-- The heading and the note sit on the panel, outside the menu role: a menu holds only items, groups and separators. -->
      <div appMenuPanel class="choice">
        <div class="intro">
          <p class="heading" [id]="headingId" i18n>A click on an issue</p>
          <p class="note" i18n>Space and Alt-click always preview.</p>
        </div>
        <div cdkMenu>
          <div class="items" cdkMenuGroup [attr.aria-labelledby]="headingId">
            @for (option of options; track option.value) {
              <button
                type="button"
                appMenuItem
                cdkMenuItemRadio
                [cdkMenuItemChecked]="click() === option.value"
                (cdkMenuItemTriggered)="chosen.emit(option.value)"
              >
                {{ option.label }}
              </button>
            }
          </div>
          @if (canDelete()) {
            <div class="separator" role="separator"></div>
            <button
              type="button"
              cdkMenuItem
              appMenuItem
              tone="danger"
              [cdkMenuItemDisabled]="deleteHeld()"
              (cdkMenuItemTriggered)="remove.emit()"
              i18n
            >
              Delete issue…
            </button>
          }
        </div>
      </div>
    </ng-template>
    <button
      type="button"
      class="icon"
      appButton="ghost"
      size="md"
      aria-label="Close the preview"
      i18n-aria-label
      [attr.aria-keyshortcuts]="'Escape'"
      (click)="dismissed.emit()"
    >
      <app-icon name="close" [size]="16" />
    </button>
  `,
  styles: `
    :host {
      --preview-head: calc(var(--control-xxl) + var(--space-8));
      --preview-head-rule: inset 0 -1px 0 var(--hairline);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: var(--space-8);
      box-sizing: border-box;
      min-block-size: var(--preview-head);
      padding: 0 var(--space-10) 0 var(--space-20);
      box-shadow: var(--preview-head-rule);
    }
    .walk {
      display: inline-flex;
      align-items: center;
      gap: var(--space-4);
      margin-inline-end: auto;
      white-space: nowrap;
      /* A hint for the eye only: on a narrow head it clips before a button gives up its room. */
      min-inline-size: 0;
      overflow: hidden;
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .walk > span {
      margin-inline: var(--space-4) var(--space-8);
    }
    /* Only where a pointer hovers: a touch screen has no J and K at hand. */
    @media (hover: none) {
      .walk {
        display: none;
      }
    }
    .open {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .key {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
    }
    .icon {
      flex-shrink: 0;
      --button-width: var(--button-height);
      --button-pad: 0;
      color: var(--text2);
    }
    /* As the status's "Move to" panel: as wide as the panel's least width, its heading in the caption's quiet type. */
    .choice {
      max-inline-size: var(--menu-min-width);
    }
    .intro {
      padding: var(--space-4) var(--space-10) var(--space-6);
    }
    .heading,
    .note {
      margin: 0;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .heading {
      font-weight: var(--fw-semibold);
    }
    /* The account menu's rule between the setting and the issue's own item. */
    .separator {
      --separator-width: 1px;
      block-size: var(--separator-width);
      margin: var(--space-4) var(--space-2);
      background: var(--hairline2);
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
  `,
})
export class PreviewHead {
  readonly key = input.required<string>();
  /** The view walks while the frame is open: the J K hint is drawn. */
  readonly walk = input(false);
  /** The board's modal: ← → cross the lanes, said beside J K (design, "The modal on the board"). */
  readonly lanes = input(false);
  /** An idea (Ideas' pane): Open reads "Open the idea", the Ideas list speaking in words (design call 13). */
  readonly idea = input(false);
  /** Open is offered (not in the missing state, where there is no page to open). */
  readonly open = input(true);
  /** The person's "A click on an issue" now. */
  readonly click = input<ClickChoiceValue>('preview');
  /** The issue offers Delete issue… (the page's rule: a project Admin, a live issue, a project not archived): drawn after the setting. */
  readonly canDelete = input(false);
  /** The delete is not to be asked now (the seed's header stands, or a delete runs): the item is drawn unavailable. */
  readonly deleteHeld = input(false);
  /** Delete issue… was chosen; the frame's container asks the confirm. */
  readonly remove = output<void>();
  readonly toPage = output<void>();
  /** The person chose a value in the menu (the frame keeps it and says so). */
  readonly chosen = output<ClickChoiceValue>();
  readonly dismissed = output<void>();
  protected readonly positions = MENU_POSITIONS;
  protected readonly headingId = `preview-click-${++heads}`;
  private readonly more = viewChild.required<ElementRef<HTMLButtonElement>>('more');

  /** "More for the preview", where the confirm of its Delete issue… hands focus back. */
  moreElement(): HTMLElement {
    return this.more().nativeElement;
  }
  protected readonly options: readonly { value: ClickChoiceValue; label: string }[] = [
    { value: 'preview', label: $localize`Shows a preview` },
    { value: 'page', label: $localize`Opens the page` },
  ];
}
