import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  output,
} from '@angular/core';
import { Icon } from '../ui/atoms/icon';
import { StatusGlyph } from '../ui/atoms/status-glyph';

const FOLDED_KEY = 'wilco.board-done';

/** What the person chose for the board's Done column in this browser: folded, open, or nothing yet (also when storage is blocked). */
export function readDoneChoice(): 'folded' | 'open' | null {
  try {
    const stored = localStorage.getItem(FOLDED_KEY);
    return stored === 'folded' || stored === 'open' ? stored : null;
  } catch {
    return null;
  }
}

/** Whether the Done column starts folded: the person's choice, or without one, whether the board's area is too narrow for two lanes beside the open Done column (`roomy` false). */
export function startsFolded(choice: 'folded' | 'open' | null, roomy: boolean): boolean {
  return choice === null ? !roomy : choice === 'folded';
}

export function storeDoneFolded(folded: boolean): void {
  try {
    localStorage.setItem(FOLDED_KEY, folded ? 'folded' : 'open');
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
        (click)="toggle(false)"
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
        (click)="toggle(true)"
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Folds or opens; the button that replaces the one pressed takes the focus, so it never drops to the page. */
  protected toggle(folded: boolean): void {
    this.fold.emit(folded);
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(folded ? '.rail' : '.fold')?.focus(),
      { injector: this.injector },
    );
  }
}
