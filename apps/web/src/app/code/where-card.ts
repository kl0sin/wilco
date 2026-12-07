import { CdkConnectedOverlay, CdkOverlayOrigin } from '@angular/cdk/overlay';
import {
  Component,
  LOCALE_ID,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { CodeIssueEnvironments } from '@wilco/contracts';
import { MENU_POSITIONS_START, MENU_POSITIONS } from '../ui/atoms/menu';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { CodeGlyph } from './code-glyph';
import { CodeStore } from './code.store';
import { codeTime, names } from './code-words';

/** The furthest environment the issue reached, and when. */
export function furthest(where: CodeIssueEnvironments) {
  for (let i = where.environments.length - 1; i >= 0; i--) {
    const one = where.environments[i]!;
    if (one.reached) return { index: i, name: one.name, at: one.reached.at };
  }
  return null;
}

/** The Details row's quiet words after the name: "just now", "since today", "since yesterday", "since Tue", "since 16 Nov" (round 2's `sinceShort`). */
export function sinceDay(at: Date, now: Date, locale = 'en-US'): string {
  if (Math.abs(now.getTime() - at.getTime()) < 60_000) return $localize`just now`;
  const days = calendarDays(at, now);
  if (days === 0) return $localize`since today`;
  if (days === 1) return $localize`since yesterday`;
  const day =
    days > 1 && days <= 6
      ? new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(at)
      : lastChange(at, now, locale);
  return $localize`since ${day}:day:`;
}

export interface WhereCardRow {
  name: string;
  branch: string;
  right: string;
  sub: string | null;
  reached: boolean;
  current: boolean;
}

/** The hover card's words (design, "The hover card"): the head, one row per environment in order (when it arrived, "next", "next, with 2.4" or "not yet", and under a reached one its pull request, commit and who), then a line per open pull request. */
export function whereCard(where: CodeIssueEnvironments, now: Date, locale = 'en-US') {
  const far = furthest(where);
  const time = (iso: string) => codeTime(new Date(iso), now, locale);
  let head = $localize`Not on any environment yet`;
  if (far) {
    const at = new Date(far.at);
    head =
      Math.abs(now.getTime() - at.getTime()) < 60_000
        ? $localize`On ${far.name}:name: just now`
        : $localize`On ${far.name}:name: since ${time(far.at)}:time:`;
  }
  const last = where.environments.length - 1;
  const rows: WhereCardRow[] = where.environments.map((one, i) => {
    const reached = one.reached;
    let right = $localize`not yet`;
    if (reached) right = time(reached.at);
    else if (i === (far?.index ?? -1) + 1)
      right =
        where.release?.state === 'open' && i === last
          ? $localize`next, with ${where.release.name}:release:`
          : $localize`next`;
    let sub: string | null = null;
    if (reached) {
      const parts = [
        ...(reached.pullRequest ? [`#${reached.pullRequest.number}`] : []),
        reached.sha.slice(0, 7),
      ];
      if (reached.by)
        parts.push(
          i > 0
            ? $localize`promoted by ${reached.by.name}:name:`
            : reached.pullRequest
              ? $localize`merged by ${reached.by.name}:name:`
              : $localize`pushed by ${reached.by.name}:name:`,
        );
      sub = parts.join(' · ');
    }
    return {
      name: one.name,
      branch: one.branch,
      right,
      sub,
      reached: !!reached,
      current: i === far?.index,
    };
  });
  const open = where.openPullRequests.map((pr) =>
    pr.waitingFor.length
      ? $localize`#${pr.number}:number: open, not merged, waiting for ${names(pr.waitingFor, locale)}:names:`
      : $localize`#${pr.number}:number: open, not merged`,
  );
  return { head, rows, open };
}

let cards = 0;

/**
 * Where an issue's code is (code-and-releases design, "The hover card"; round 2's `factb` and `whereTip`): a quiet word with a dotted underline ("more on hover"; a solid one says "link"), the one card behind it opened on hover or focus, or a tap at 390, the same on the Details row, Releases' rows and the release's rows. The card enters with the app's menu motion (`wl-menu-panel`: opacity and a small drop) and holds no control, so it is a tooltip; the word carries its words as its description (`aria-description`), so a screen reader hears them with the word; Escape, leaving or a press elsewhere closes it, and an open card takes that Escape before a preview does (`data-takes-escape`). Given the issue's environments (the Details row reads them with the page), or reading them once on the first opening (a list's row; cached in the code store for the page). `after` is the quiet part after the dotted word ("since yesterday"), `row` the Details look (the whole value is the button; only the word is dotted).
 */
@Component({
  selector: 'app-where-card',
  host: { '[class.wl-where-row]': 'row()' },
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CodeGlyph],
  template: `
    <button
      type="button"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      [class.row]="row()"
      [attr.aria-description]="sentence()"
      [attr.data-takes-escape]="open() || null"
      (pointerenter)="point($event, true)"
      (pointerleave)="point($event, false)"
      (focus)="show()"
      (blur)="open.set(false)"
      (click)="show()"
      (keydown.escape)="open.set(false)"
    >
      <span class="word">{{ words() }}</span>
      @if (after(); as quiet) {
        <span class="after">&nbsp;·&nbsp;{{ quiet }}</span>
      }
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open() && !!card()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayPush]="true"
      [cdkConnectedOverlayViewportMargin]="8"
      (overlayOutsideClick)="open.set(false)"
      (detach)="open.set(false)"
    >
      @if (card(); as card) {
        <div class="wl-menu-panel card" role="tooltip" [id]="id">
          <p class="head">{{ card.head }}</p>
          <ul>
            @for (one of card.rows; track one.name) {
              <li [class.on]="one.reached" [class.current]="one.current">
                <b>{{ one.name }}</b><span class="branch">{{ one.branch }}</span
                ><span class="right">{{ one.right }}</span>
                @if (one.sub; as sub) {
                  <span class="sub">{{ sub }}</span>
                }
              </li>
            }
          </ul>
          @for (line of card.open; track line) {
            <p class="open"><app-code-glyph name="open" />{{ line }}</p>
          }
        </div>
      }
    </ng-template>
  `,
  styles: `
    /* The dotted underline: "more on hover" (round 2), thinner and further from the word than a link's. */
    :host {
      --where-line: 1.5px;
      --where-offset: 4px;
      display: inline-flex;
      min-inline-size: 0;
    }
    button {
      display: inline-flex;
      align-items: baseline;
      min-inline-size: 0;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: start;
      border-radius: var(--radius-md);
      cursor: default;
    }
    /* In a list's row, a 24 px target (WCAG 2.5.8), as the rows' titles: padded and pulled back by the same, so the row keeps its height. */
    :host(:not(.wl-where-row)) button {
      --where-pad: calc((var(--space-24) - 1lh) / 2);
      padding-block: var(--where-pad);
      margin-block: calc(-1 * var(--where-pad));
    }
    /* The Details row: the whole value is the button, tinted on hover as the rail's other rows are; only the word is dotted. */
    :host(.wl-where-row) {
      display: flex;
      inline-size: 100%;
    }
    .row {
      flex: 1;
      align-items: center;
      min-block-size: var(--rail-row, var(--control-sm));
      margin-inline: calc(-1 * var(--space-8));
      padding-inline: var(--space-8);
      transition: background-color var(--dur-fast) var(--curve-out);
    }
    @media (hover: hover) {
      .row:hover {
        background: var(--hover);
      }
    }
    .word {
      text-decoration: underline dotted var(--control-ring);
      text-decoration-thickness: var(--where-line);
      text-underline-offset: var(--where-offset);
      transition: text-decoration-color var(--dur-fast) var(--curve-out);
    }
    button:hover .word,
    button:focus-visible .word {
      text-decoration-color: var(--text2);
    }
    .row .word {
      color: var(--text);
    }
    .after {
      color: var(--text3);
      font-weight: var(--fw-medium);
      white-space: nowrap;
    }
    .card {
      --menu-min-width: 260px;
      gap: var(--space-6);
      max-inline-size: calc(var(--space-48) * 7);
      padding: var(--space-12) var(--space-14);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    p {
      margin: 0;
    }
    .head {
      font-weight: var(--fw-semibold);
    }
    ul {
      display: flex;
      flex-direction: column;
      gap: var(--space-6);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      column-gap: var(--space-8);
      align-items: baseline;
      color: var(--text3);
    }
    b {
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .on b {
      color: var(--text);
    }
    .current b {
      font-weight: var(--fw-strong);
    }
    .branch {
      overflow-wrap: anywhere;
      font: var(--fw-regular) var(--fs-mono-xs) / var(--lh-caption) var(--font-mono);
      font-stretch: var(--stretch-mono);
    }
    .right {
      white-space: nowrap;
    }
    .on .right {
      color: var(--text2);
    }
    .sub {
      grid-column: 1 / -1;
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
    }
    .open {
      display: flex;
      align-items: baseline;
      gap: var(--space-6);
      color: var(--text2);
    }
    @media (width < 640px) {
      .card {
        --menu-min-width: 0;
      }
    }
  `,
})
export class WhereCard {
  /** The issue whose code it is. */
  readonly issueKey = input.required<string>();
  /** The dotted word ("staging", "yesterday 09:40", "on staging"). */
  readonly words = input.required<string>();
  readonly after = input<string | null>(null);
  readonly row = input(false, { transform: booleanAttribute });
  /** Given by the Details row; read from the code store otherwise. */
  readonly where = input<CodeIssueEnvironments | null | undefined>(undefined);
  private readonly store = inject(CodeStore);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly id = `wl-where-${++cards}`;
  protected readonly open = signal(false);
  protected readonly positions = [...MENU_POSITIONS_START, ...MENU_POSITIONS];
  private readonly shown = computed(() => this.where() ?? this.store.environments(this.issueKey()));
  protected readonly card = computed(() => {
    const where = this.shown();
    return where && where.environments.length ? whereCard(where, this.now(), this.locale) : null;
  });
  /** The card in one description, so a screen reader hears it with the word, open or not. */
  protected readonly sentence = computed(() => {
    const card = this.card();
    if (!card) return null;
    const rows = card.rows.map((row) =>
      [`${row.name} ${row.branch}: ${row.right}`, row.sub].filter(Boolean).join(', '),
    );
    return [card.head, ...rows, ...card.open].join('. ');
  });

  constructor() {
    // A list's row reads the issue's environments on its first opening; the store keeps them for the page.
    effect(() => {
      if (!this.open() || this.where() !== undefined) return;
      const key = this.issueKey();
      untracked(() => void this.store.loadEnvironments(key, true));
    });
  }

  protected show(): void {
    this.open.set(true);
  }

  /** A mouse opens it on entering and closes it on leaving; a finger's tap is the click. */
  protected point(event: PointerEvent, entering: boolean): void {
    if (event.pointerType === 'mouse') this.open.set(entering);
  }
}
