import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { BoardCard, Status } from '@wilco/contracts';
import { Icon } from '../ui/atoms/icon';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { WidthGrip } from '../ui/atoms/width-grip';

const FOLDED_KEY = 'wilco.board-done';
const WIDTH_KEY = 'wilco.board-done-width:';

/** The open Done column's width (the owner, 2026-12-13): 320 at first and at the least, a person's own up to 560 by its grip, in steps of 16 from the keys, never so wide that less than a lane and a half fit beside it. */
export const DONE_WIDTH = { min: 320, max: 560, step: 16 } as const;

/** What the board is made of, in px: a lane, the gap after it, the open Done column, each side of the sheet. */
export interface BoardSizes {
  lane: number;
  gap: number;
  done: number;
  side: number;
}
const SIZES: BoardSizes = { lane: 314, gap: 16, done: DONE_WIDTH.min, side: 28 };

/** The open column's width for `wanted` on a board `width` px wide: within `DONE_WIDTH`, and leaving a lane and a half beside it (`lanesFit`); at its least where even that is too wide. Nothing laid out (tests): only `DONE_WIDTH`. */
export function fitDoneWidth(wanted: number, width: number, size: BoardSizes = SIZES): number {
  const room = width ? width - 1.5 * (size.lane + size.gap) - 2 * size.side : DONE_WIDTH.max;
  const most = Math.max(DONE_WIDTH.min, Math.min(DONE_WIDTH.max, room));
  return Math.round(Math.min(most, Math.max(DONE_WIDTH.min, wanted)));
}

/** The width this person last gave the open column in this browser (`wilco.board-done-width:<person id>`), else the least; blocked storage reads the least. */
export function readDoneWidth(person: string | null | undefined): number {
  try {
    const kept = person ? Number(localStorage.getItem(WIDTH_KEY + person)) : 0;
    return kept >= DONE_WIDTH.min && kept <= DONE_WIDTH.max ? kept : DONE_WIDTH.min;
  } catch {
    return DONE_WIDTH.min;
  }
}

export function storeDoneWidth(person: string | null | undefined, width: number): void {
  if (!person) return;
  try {
    localStorage.setItem(WIDTH_KEY + person, String(width));
  } catch {
    // Blocked storage: the width lasts for this visit.
  }
}

/** What the person chose for the board's Done column in this browser: folded, open, or nothing yet (also when storage is blocked). */
export function readDoneChoice(): 'folded' | 'open' | null {
  try {
    const stored = localStorage.getItem(FOLDED_KEY);
    return stored === 'folded' || stored === 'open' ? stored : null;
  } catch {
    return null;
  }
}

/** Whether every one of `lanes` fits beside the open Done column on a board `width` px wide: the lanes, a gap after each (between them, and to the column), the column and the sheet's two sides. True where nothing is laid out (tests) or no lane is known yet. */
export function lanesFit(width: number, lanes: number, size: BoardSizes = SIZES): boolean {
  if (!width || !lanes) return true;
  return width >= lanes * (size.lane + size.gap) + size.done + 2 * size.side;
}

/** The room beside the open Done column: `all` the open lanes fit (`lanesFit`), `some` a lane and half of the next, `none` less (the help docked, a narrow window). */
export type DoneRoom = 'all' | 'some' | 'none';

/** Whether the Done column is folded for the room the board has: without a choice, open only where every lane fits beside it, so it never covers a lane (the owner, 2026-12-04); opened by the person, open unless it would leave less than a lane and a half; folded by the person, folded. */
export function foldedFor(choice: 'folded' | 'open' | null, room: DoneRoom): boolean {
  if (choice === 'folded') return true;
  return choice === 'open' ? room === 'none' : room !== 'all';
}

export function storeDoneFolded(folded: boolean): void {
  try {
    localStorage.setItem(FOLDED_KEY, folded ? 'folded' : 'open');
  } catch {
    // Blocked storage: the fold lasts for this visit.
  }
}

/** The board's Done column, open (`app-board-done-panel` inside it, 320 wide, with a button that folds it) or folded to a 52 px rail that opens it again (design 2026-11-23, d-beacon-signal board). The page keeps the state and remembers it per browser. Folded, the rail shows the glyph and name of the first done status (`statuses`; Done without any) and is a lane of the board's drag for it: once the strip stands at its end (while it can still move, the rail is part of the push and takes nothing: the drag's `pushes`), it lights in that status's colour while a card is over it, says "Lands in Done" on its top edge, and takes the drop, which the page writes as a drop on that section of the open column; a card the workflow keeps out dims it from pick-up, and the pointer over it shows the lanes' sentence beside it. Its zone stays empty and unseen (the drop's preview is laid out there, at the rail's head, where the card shrinks and fades on release), and it stays folded. */
@Component({
  selector: 'app-board-done-rail',
  imports: [Icon, StatusGlyph, WidthGrip],
  host: {
    '[attr.data-lane]': "folded() ? '' : null",
    '[class.refused]': 'folded() && refused()',
    '[class.wl-opens]': 'pressed() === false && !folded()',
    '[class.wl-folds]': 'pressed() === true && folded()',
    '(animationend)': 'played($event)',
    '(animationcancel)': 'played($event)',
    '[style.--st]': "target() ? 'var(--' + target()?.color + ', var(--st-done))' : null",
  },
  template: `
    @if (folded()) {
      @if (refused()) {
        <span class="refusal"
          ><app-icon name="warning" [size]="14" /><ng-container i18n
            >The workflow does not go here from {{ dragged()?.status?.name }}.</ng-container
          ></span
        >
      }
      @if (dragged() && !refused() && target(); as to) {
        <span class="lands" i18n>Lands in {{ to.name }}</span>
      }
      <ul
        class="zone"
        aria-hidden="true"
        [attr.data-zone]="target()?.id ?? ''"
        [attr.data-sorting]="'off'"
      ></ul>
      <button
        type="button"
        class="rail"
        data-lane-focus
        aria-expanded="false"
        [attr.aria-label]="railLabel()"
        (click)="toggle(false)"
      >
        @if (target(); as to) {
          <app-status-glyph [color]="to.color" /><span class="word">{{ to.name }}</span>
        } @else {
          <app-status-glyph color="st-done" /><span class="word" i18n>Done</span>
        }
      </button>
    } @else {
      <ng-content />
      @if (most() > least) {
        <app-width-grip
          class="grip"
          aria-label="Width of the Done column"
          i18n-aria-label
          [value]="width()"
          [min]="least"
          [max]="most()"
          [step]="step"
          (wanted)="wanted.emit($event)"
          (settled)="settled.emit()"
        />
      }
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
      --wl-ring: 1.5px;
      --wl-glow: 4px;
      position: relative;
      display: flex;
      align-self: stretch;
    }
    /* Folded, only the drawn rail takes a card: a release in the gutter beside it or the foot below it is outside every lane, and the card goes home (flow scan 2026-12-18). */
    :host([data-lane]) {
      pointer-events: none;
    }
    :host([data-lane]) .rail {
      pointer-events: auto;
    }
    /* Lit and refused as a lane (board-drag.css), on the rail's own surface. */
    :host(.wl-lit) .rail {
      background: color-mix(in srgb, var(--st) 10%, var(--lane));
      box-shadow:
        inset 0 0 0 var(--wl-ring) color-mix(in srgb, var(--st) 75%, transparent),
        0 0 0 var(--wl-glow) color-mix(in srgb, var(--st) 14%, transparent);
    }
    :host(.refused) .rail {
      background: var(--refused-surface);
      box-shadow: inset 0 0 0 var(--wl-ring) var(--hairline2);
    }
    /* Where the drop's preview is laid out, unseen: the rail's head, where the card shrinks and fades on release. */
    .zone {
      position: absolute;
      inset: var(--space-14) var(--board-gutter) auto 0;
      margin: 0;
      padding: 0;
      list-style: none;
      opacity: 0;
      overflow: hidden;
      pointer-events: none;
    }
    /* The lanes' sentence, beside the rail rather than in it (52 px holds no line), only while the pointer is over it: from pick-up it would cover the last column's cards. */
    .refusal {
      position: absolute;
      inset-block-start: var(--space-6);
      inset-inline-end: calc(100% + var(--space-6));
      z-index: var(--z-sticky);
      display: none;
      align-items: center;
      gap: var(--space-8);
      inline-size: max-content;
      /* A lane's width, and never wider than a narrow window leaves beside the rail (the styleguide's sample at 390 px). */
      max-inline-size: min(var(--board-column), calc(100vw - var(--space-72) * 2));
      text-wrap: balance;
      padding: var(--space-8) var(--space-10);
      border-radius: var(--radius-tile);
      background: var(--card);
      box-shadow:
        0 0 0 var(--space-2) var(--text2),
        var(--menu-shadow);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-medium);
      color: var(--text);
      /* Over the last column: the pointer on it is on that column, never trapped in the rail. */
      pointer-events: none;
    }
    :host(.wl-over) .refusal {
      display: flex;
      animation: wl-fade var(--dur-base) var(--curve-out);
    }
    @keyframes wl-fade {
      from {
        opacity: 0;
      }
    }
    /* Where the card lands, the drop's orange tag on the rail's top edge, as board-drag-copy.css's .wl-lands stands on a preview's, only while the drag lights the rail: once the strip stands at its end (the owner, 2026-12-24). A long name runs left over the gap above the lanes, never over a column's name or its cards (review M6). */
    .lands {
      --wl-tag-h: 18px;
      position: absolute;
      inset-block-start: calc(var(--wl-tag-h) / -2);
      inset-inline-end: calc(100% - var(--done-rail) + var(--space-10));
      z-index: var(--z-sticky);
      display: none;
      block-size: var(--wl-tag-h);
      padding: 0 var(--space-6);
      border-radius: var(--radius-key);
      background: var(--accent);
      color: var(--on-accent);
      font-size: var(--fs-caption);
      font-weight: var(--fw-strong);
      line-height: var(--wl-tag-h);
      white-space: nowrap;
    }
    :host(.wl-lit) .lands {
      display: block;
      animation: wl-fade var(--dur-base) var(--curve-out);
    }
    /* Open and fold (the owner, 2026-12-13): after a press (only then: the class goes when its motion ends), what arrives comes a small step from where the column went and fades in, the open column from the right, the rail from the left; the lanes beside it take their new width at once. Never as the board first draws it. */
    :host(.wl-opens) {
      animation: wl-done-open var(--dur-base) var(--curve-out);
    }
    :host(.wl-folds) {
      animation: wl-done-fold var(--dur-base) var(--curve-out);
    }
    @keyframes wl-done-open {
      from {
        opacity: 0;
        transform: translateX(var(--shift-md));
      }
    }
    @keyframes wl-done-fold {
      from {
        opacity: 0;
        transform: translateX(calc(var(--shift-md) * -1));
      }
    }
    /* The preview pane's grip (ui/atoms/width-grip.ts) on the open column's left edge: 24 wide over the gap before it and the column's own edge, clear of the strip's scroll bar and of the rows; its handle stands in the gap. */
    .grip {
      position: absolute;
      inset-block: var(--space-14) calc(var(--board-foot) + var(--space-14));
      inset-inline-start: calc(var(--board-gap) * -1);
      inline-size: var(--space-24);
    }
    :host(:hover) {
      --grip-shown: 1;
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
      transition:
        background-color var(--dur-base) var(--curve-out),
        box-shadow var(--dur-base) var(--curve-out);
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
  /** The done statuses in the project's order: a drop on the rail goes to the first, as the rail's glyph and word say. */
  readonly statuses = input<readonly Status[]>([]);
  /** The card being dragged anywhere on the board, and the workflow's targets (the page's). */
  readonly dragged = input<BoardCard | null>(null);
  readonly accepts = input<(card: BoardCard, to: Status) => boolean>(() => true);
  protected readonly target = computed(() => this.statuses()[0] ?? null);
  /** The button's name holds the word the folded rail shows, so speech input finds it by what it says. */
  protected readonly railLabel = computed(
    () => $localize`Show the ${this.target()?.name ?? $localize`Done`}:status: column`,
  );
  protected readonly refused = computed(() => {
    const card = this.dragged();
    const to = this.target();
    return !!card && !!to && card.status.id !== to.id && !this.accepts()(card, to);
  });
  readonly fold = output<boolean>();
  /** Open: its width, and the widest the board allows (the page's `fitDoneWidth`); no grip where that is the least. */
  readonly width = input<number>(DONE_WIDTH.min);
  readonly most = input<number>(DONE_WIDTH.min);
  /** The grip asks for a width, and is done (a drag let go, a key). */
  readonly wanted = output<number>();
  readonly settled = output<void>();
  protected readonly least = DONE_WIDTH.min;
  protected readonly step = DONE_WIDTH.step;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  /** What a press asked for (folded or open), until its motion has played: a fold or an open the window causes moves nothing. */
  protected readonly pressed = signal<boolean | null>(null);

  /** Folds or opens; the button that replaces the one pressed takes the focus, so it never drops to the page. A press the page did not follow plays nothing later. */
  protected toggle(folded: boolean): void {
    this.pressed.set(folded);
    this.fold.emit(folded);
    afterNextRender(
      () => {
        if (this.folded() !== folded) this.pressed.set(null);
        this.host.querySelector<HTMLElement>(folded ? '.rail' : '.fold')?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The motion of the press ended, or was cut. A child's (the refusal's fade) says nothing, nor does the last press's motion, cut by a press made before it had played. */
  protected played(event: AnimationEvent): void {
    const motion = this.pressed() ? 'wl-done-fold' : 'wl-done-open';
    if (event.target === this.host && event.animationName.endsWith(motion)) this.pressed.set(null);
  }
}
