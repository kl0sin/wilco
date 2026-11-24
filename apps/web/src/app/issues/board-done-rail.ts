import { Component, input, output } from '@angular/core';
import { Icon } from '../ui/atoms/icon';
import { StatusGlyph } from '../ui/atoms/status-glyph';

const FOLDED_KEY = 'wilco.board-done';

/** Whether the person folded the board's Done column to a rail in this browser; nothing stored, or storage blocked, is open. */
export function readDoneFolded(): boolean {
  try {
    return localStorage.getItem(FOLDED_KEY) === 'folded';
  } catch {
    return false;
  }
}

export function storeDoneFolded(folded: boolean): void {
  try {
    if (folded) localStorage.setItem(FOLDED_KEY, 'folded');
    else localStorage.removeItem(FOLDED_KEY);
  } catch {
    // Blocked storage: the fold lasts for this visit.
  }
}

/** The board's Done column, open (the done panel it wraps, 320 wide, with a button that folds it) or folded to a 52 px rail that opens it again (design 2026-11-23, d-beacon-signal board). The page keeps the state and remembers it per browser. */
@Component({
  selector: 'app-board-done-rail',
  imports: [Icon, StatusGlyph],
  template: `
    @if (folded()) {
      <button
        type="button"
        class="rail"
        aria-expanded="false"
        aria-label="Show the Done column"
        i18n-aria-label
        (click)="fold.emit(false)"
      >
        <app-status-glyph color="st-done" /><span class="word" i18n>Done</span>
      </button>
    } @else {
      <ng-content />
      <button
        type="button"
        class="fold wl-icon-button"
        aria-expanded="true"
        aria-label="Fold the Done column"
        i18n-aria-label
        (click)="fold.emit(true)"
      >
        <app-icon name="chevron-right" [size]="12" />
      </button>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      align-self: stretch;
    }
    .fold {
      position: absolute;
      inset-block-start: var(--space-6);
      inset-inline-end: calc(var(--board-gutter) + var(--space-6));
    }
    .rail {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: var(--space-10);
      inline-size: var(--done-rail);
      margin: 0 var(--board-gutter) var(--board-foot) 0;
      padding: var(--space-14) 0;
      border: 0;
      border-radius: var(--radius-lane);
      background: var(--panel);
      box-shadow: var(--panel-shadow);
      color: var(--text);
      font: inherit;
      font-weight: var(--fw-strong);
      cursor: pointer;
      transition: var(--transition-colors);
    }
    .rail:hover {
      box-shadow: var(--card-shadow);
      background: var(--hover);
    }
    .word {
      writing-mode: vertical-rl;
    }
  `,
})
export class BoardDoneRail {
  readonly folded = input(false);
  readonly fold = output<boolean>();
}
