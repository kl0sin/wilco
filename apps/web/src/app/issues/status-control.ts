import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import type { Status, Transition } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { StatusGlyph } from '../ui/atoms/status-glyph';

/** The issue's status: a pill named by the status alone that opens the menu of the moves the workflow allows (actions, wave C decision 4), or glyph and name for a person who may not move it. Emits the chosen target; the page opens the move panel. */
@Component({
  selector: 'app-status-control',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItem, ButtonDirective, StatusGlyph],
  template: `
    @if (canMove()) {
      <button
        #pill
        id="status-button"
        type="button"
        appButton="line"
        size="md"
        [cdkMenuTriggerFor]="statusMenu"
      >
        <app-status-glyph [color]="status().color" />{{ status().name }}
      </button>
      <ng-template #statusMenu>
        <div cdkMenu class="menu-panel">
          @for (transition of transitions(); track transition.id) {
            @if (statusOf(transition.toStatusId); as target) {
              <button
                type="button"
                class="menu-item"
                cdkMenuItem
                (cdkMenuItemTriggered)="picked.emit(target)"
              >
                <app-status-glyph [color]="target.color" />{{ transition.name }}
              </button>
            }
          }
        </div>
      </ng-template>
    } @else {
      <span class="status"><app-status-glyph [color]="status().color" />{{ status().name }}</span>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    /* The status for a person who cannot move it: glyph and name as the Details rail draws them, no ring, so it does not read as a control (app-designed). */
    .status {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      min-block-size: var(--control-md);
      font-size: var(--fs-body);
      font-weight: var(--fw-semibold);
    }
  `,
})
export class StatusControl {
  readonly status = input.required<Status>();
  readonly transitions = input.required<readonly Transition[]>();
  /** The project's statuses: where each transition leads. */
  readonly statuses = input.required<readonly Status[]>();
  readonly canMove = input(false);
  readonly picked = output<Status>();
  private readonly pill = viewChild<ElementRef<HTMLButtonElement>>('pill');

  protected statusOf(id: string): Status | null {
    return this.statuses().find((status) => status.id === id) ?? null;
  }

  focus(): void {
    this.pill()?.nativeElement.focus();
  }
}
