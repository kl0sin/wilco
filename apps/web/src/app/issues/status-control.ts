import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, ElementRef, inject, input, output, viewChild } from '@angular/core';
import type { Status, Transition } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { MENU_POSITIONS_START, MenuHeld, MenuItem, MenuPanel } from '../ui/atoms/menu';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { StatusLabel } from '../ui/atoms/status-label';
import { ID_PREFIX } from './id-prefix';

let controls = 0;

/** The issue's status (issue-c frames 01, 10 and 11): a 32 px pill named by the status alone (its chevron hidden) that opens the menu of the moves the workflow allows, headed "Move to", each move with its target's glyph (moves are actions, wave C decision 4); glyph and name without a ring for a person who may not move it, or when no move is left. Emits the chosen target; the page opens the move panel. */
@Component({
  selector: 'app-status-control',
  imports: [
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
    ButtonDirective,
    Icon,
    MenuHeld,
    MenuItem,
    MenuPanel,
    StatusGlyph,
    StatusLabel,
  ],
  template: `
    @if (canMove() && transitions().length) {
      <button
        #pill
        [id]="ids() + 'status-button'"
        type="button"
        class="pill"
        appButton="line"
        size="md"
        [cdkMenuTriggerFor]="statusMenu"
        [cdkMenuPosition]="positions"
        [appMenuHeld]="held()"
        [unavailable]="held()"
      >
        <app-status-glyph [color]="status().color" />{{ status().name }}
        <app-icon name="chevron-down" [size]="10" />
      </button>
      <ng-template #statusMenu>
        <div appMenuPanel class="moves">
          <p class="heading" [id]="headingId" i18n>Move to</p>
          <div cdkMenu class="items" [attr.aria-labelledby]="headingId">
            @for (transition of transitions(); track transition.id) {
              @if (statusOf(transition.toStatusId); as target) {
                <button
                  type="button"
                  appMenuItem
                  cdkMenuItem
                  (cdkMenuItemTriggered)="picked.emit(target)"
                >
                  <span class="move"
                    ><app-status-glyph [color]="target.color" /><span>{{
                      transition.name
                    }}</span></span
                  >
                </button>
              }
            }
          </div>
        </div>
      </ng-template>
    } @else {
      <span class="read-only"><app-status-label [status]="status()" /></span>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    /* 13 px 550 with the glyph, the name and a 10 px chevron in --text3 that turns up while the menu is open (issue-c frames 01 and 11). */
    .pill {
      --button-pad: var(--space-12);
      --button-font: var(--fs-small);
    }
    .pill app-icon {
      color: var(--text3);
      transition: transform var(--dur-fast) var(--curve-out);
    }
    .pill[aria-expanded='true'] app-icon {
      color: var(--text);
      transform: rotate(180deg);
    }
    /* The status for a person who cannot move it: glyph and name as the Details rail draws them, no ring, so it does not read as a control (app-designed, issue-c frame 11). */
    .read-only {
      display: inline-flex;
      align-items: center;
      min-inline-size: 0;
      min-block-size: var(--control-md);
      font-size: var(--fs-small);
      font-weight: var(--fw-ui);
    }
    /* As wide as the select's panel: the panel's own minimum width is its width too, so a long move wraps instead of widening it. */
    .moves {
      max-inline-size: var(--menu-min-width);
    }
    .heading {
      margin: 0;
      padding: var(--space-4) var(--space-10) var(--space-6);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    .items {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
    }
    .move {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      padding-block: var(--space-6);
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    .move app-status-glyph {
      margin-block-start: var(--space-2);
    }
  `,
})
export class StatusControl {
  /** Before each fixed id (`id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly status = input.required<Status>();
  readonly transitions = input.required<readonly Transition[]>();
  /** The project's statuses: where each transition leads. */
  readonly statuses = input.required<readonly Status[]>();
  readonly canMove = input(false);
  /** The header is drawn from a seed while the issue is read: the pill keeps its box, unavailable, and opens nothing. */
  readonly held = input(false);
  readonly picked = output<Status>();
  protected readonly positions = MENU_POSITIONS_START;
  protected readonly headingId = `status-moves-${++controls}`;
  private readonly pill = viewChild<ElementRef<HTMLButtonElement>>('pill');
  private readonly trigger = viewChild(CdkMenuTrigger);

  protected statusOf(id: string): Status | null {
    return this.statuses().find((status) => status.id === id) ?? null;
  }

  /** Opens the menu of moves with its first move focused, as a key press on the pill would (a request's Reopen); false when there is no pill. */
  open(): boolean {
    const trigger = this.trigger();
    if (!trigger || !this.focus()) return false;
    trigger.open();
    trigger.getMenu()?.focusFirstItem('keyboard');
    return true;
  }

  /** Focuses the pill; false when there is none (read-only, or no move left), so the page puts focus elsewhere. */
  focus(): boolean {
    this.pill()?.nativeElement.focus();
    return !!this.pill();
  }
}
