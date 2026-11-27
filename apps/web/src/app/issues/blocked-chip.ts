import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import { Component, ElementRef, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Blocker } from '@wilco/contracts';
import { Chip } from '../ui/atoms/chip';
import { IssueKey } from '../ui/atoms/issue-key';
import { MENU_POSITIONS, MENU_POSITIONS_START } from '../ui/atoms/menu';
import { StatusGlyph } from '../ui/atoms/status-glyph';

/** What the card's link says for its open blockers, all of them: "Blocked by DSP-212, Keep the active route…, In progress; DPF-41, …, To do." (links design, "Out of the Tab order"). */
export const blockedSentence = (blockers: readonly Blocker[]): string =>
  $localize`Blocked by ${blockers
    .map((one) => $localize`${one.key}:key:, ${one.title}:title:, ${one.status.name}:status:`)
    .join('; ')}:blockers:.`;

/** A board card's open blockers on its chip line (links design, "The blocked chip"): the danger chip with the blocked glyph (an arrow stopped at a bar, drawn here so the main chunk does not grow), "Blocked by", the first blocker's key and "+N" for the others, never a total. A pointer shortcut, as the label chips are: hidden from screen readers and out of the tab order, since the card's link says every blocker (`blockedSentence`) and the keyboard reaches them on the issue page; a press never takes focus, and one that travels is the card's drag (`data-lifts`). A click or a tap opens the blockers in the label popover's panel: the heading, each blocker as a link to its issue (status, key, title, then its status and assignee), and a note; Escape or a press outside closes it. */
@Component({
  selector: 'app-blocked-chip',
  host: { 'aria-hidden': 'true', '(mousedown)': 'hold($event)' },
  imports: [Chip, IssueKey, StatusGlyph, RouterLink, CdkConnectedOverlay, CdkOverlayOrigin],
  template: `
    @let all = blockers();
    @let more = all.length - 1;
    <button
      type="button"
      tabindex="-1"
      data-lifts
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <app-chip tone="danger"
        ><svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2 8h7.2M6.6 5.2 9.4 8l-2.8 2.8M12.8 3v10" /></svg
        >{{ heading }}&ngsp;<span class="key">{{ all[0]?.key }}</span>
        @if (more > 0) {
          &ngsp;<ng-container i18n>{more, plural, other {+{{ more }}}}</ng-container>
        }
      </app-chip>
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      (overlayOutsideClick)="close($event)"
      (overlayKeydown)="key($event)"
      (detach)="open.set(false)"
    >
      <div class="wl-menu-panel wl-blocked-pop" aria-hidden="true" (mousedown)="hold($event)">
        <p class="head">{{ heading }}</p>
        @for (one of all; track one.key) {
          <a tabindex="-1" [routerLink]="['/issues', one.key]" (click)="open.set(false)">
            <app-status-glyph [color]="one.status.color" />
            <span class="name"
              ><app-issue-key size="sm" [key]="one.key" />&ngsp;{{ one.title }}</span
            >
            <small>
              @if (one.assignee; as who) {
                <ng-container i18n>{{ one.status.name }}, {{ who.name }}</ng-container>
              } @else {
                <ng-container i18n>{{ one.status.name }}, Unassigned</ng-container>
              }
            </small>
          </a>
        }
        <p i18n>A blocker stops showing here once it is done.</p>
      </div>
    </ng-template>
  `,
  styles: `
    /* First on the card's chip line and always whole, raised over the card link's stretched hit area as the label chips are. */
    :host {
      position: relative;
      z-index: var(--z-content);
      display: flex;
      flex: none;
    }
    button {
      position: relative;
      display: flex;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill);
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    /* Open, the chip takes its open look (a step past hover in light, the hover look in dark), so open reads apart from closed as the labels' "+N" does. */
    @media (hover: hover) {
      button[aria-expanded='true'] app-chip {
        filter: var(--chip-danger-open);
      }
    }
    /* A finger's chip reaches into the gaps round it, as the label chips beside it do (their --label-reach), so a tap just under it does not open the issue. */
    @media (pointer: coarse) {
      button::after {
        content: '';
        position: absolute;
        inset: calc(var(--space-2) * -1);
      }
    }
    svg {
      --glyph: 12px;
      flex: none;
      inline-size: var(--glyph);
      block-size: var(--glyph);
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .key {
      font-family: var(--font-mono);
      font-size: var(--fs-mono-xs);
      font-stretch: var(--stretch-mono);
      font-weight: var(--fw-semibold);
    }
    /* The popover: the menu panel, as the label popover is. */
    .wl-blocked-pop {
      --menu-min-width: 0;
      --blocked-pop-max: 300px;
      max-inline-size: var(--blocked-pop-max);
      /* Many blockers on a short window: the overlay holds the panel to the window, and the panel scrolls inside it rather than cutting off its last blockers and note. */
      overflow-y: auto;
    }
    p {
      margin: 0 var(--space-8);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .head {
      margin-block-end: var(--space-4);
      font-weight: var(--fw-strong);
    }
    p:last-child {
      margin-block-start: var(--space-6);
    }
    a {
      display: grid;
      grid-template-columns: var(--space-14) minmax(0, 1fr);
      column-gap: var(--space-8);
      align-items: start;
      padding: var(--space-6) var(--space-8);
      border-radius: var(--radius-md);
      color: var(--text);
      text-decoration: none;
      transition: background-color var(--dur-fast) var(--curve-out);
    }
    @media (hover: hover) {
      a:hover {
        background: var(--hover);
      }
    }
    app-status-glyph {
      margin-block-start: var(--space-2);
    }
    .name {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      font-size: var(--fs-body);
      line-height: var(--lh-small);
      font-weight: var(--fw-medium);
    }
    small {
      grid-column: 2;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
  `,
})
export class BlockedChip {
  /** The card's open blockers the viewer may see, oldest link first; the card draws no chip without one. */
  readonly blockers = input.required<readonly Blocker[]>();
  /** The links section's group label: the same text, so the same message id as `LINK_GROUPS.blocked_by`, without importing the issue page's words into the board's chunk (they cost it a 13.7 kB shared chunk). */
  protected readonly heading = $localize`Blocked by`;
  protected readonly open = signal(false);
  /** Under the chip from its start, or from its end where the window has no room on that side (a narrow screen). */
  protected readonly positions = [...MENU_POSITIONS_START, ...MENU_POSITIONS];
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    // A press anywhere else (a card picked up, a scroll bar) closes the popover; the press on the chip is its own toggle.
    const press = (event: PointerEvent) => {
      const at = event.target as Element | null;
      if (!at?.closest('.wl-blocked-pop') && !this.host.contains(at)) this.open.set(false);
    };
    effect((cleanup) => {
      if (!this.open()) return;
      document.addEventListener('pointerdown', press, { capture: true });
      cleanup(() => document.removeEventListener('pointerdown', press, { capture: true }));
    });
  }

  /** A press never moves focus to the chip or a blocker, which screen readers do not see. */
  protected hold(event: MouseEvent): void {
    if ((event.target as Element | null)?.closest('button, a')) event.preventDefault();
  }

  protected close(event: MouseEvent): void {
    if (!this.host.contains(event.target as Node)) this.open.set(false);
  }

  protected key(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    this.open.set(false);
  }
}
