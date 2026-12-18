import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { IssueRequest } from '@wilco/contracts';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { RequestTime, type RequestTimeWords } from '../ui/atoms/request-time';
import { NOW } from '../ui/format/now';
import { durationWords } from '../ui/format/pace';
import { VIEWER_ZONE, requestTimeWords } from '../ui/format/request-time';

/** One part of the targets line: its words, and the chip's tone when it is the request's time now. */
export interface TargetPart {
  text: string;
  tone: RequestTimeWords['tone'] | null;
}

/** "Wed 23 Dec, 15:20" in the viewer's zone. */
function dayAndTime(at: string, locale: string): string {
  const date = new Date(at);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { timeZone: VIEWER_ZONE, ...options }).format(date);
  return `${part({ weekday: 'short' })} ${part({ day: 'numeric' })} ${part({ month: 'short' })}, ${part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
}

/**
 * The targets line of a request (Customer Service plan, Task 7): "First reply due in 40 min · Solve by Wed 23 Dec, 15:20", the part that is the request's time now a chip (orange in its last quarter, the danger tint once late: "First reply 2 h late"); after the first reply "Replied in 2 h, target 4 h · Solve by …"; once solved "Solved in 2 days, target 2 days" and nothing due or late; without targets how long the customer has waited ("Waiting 19 h"); nothing once the request is no longer live or nothing is due and nobody waits.
 */
export function targetParts(request: IssueRequest, now: Date, locale: string): TargetPart[] {
  if (!request.live) return [];
  // Solved or closed: nothing is due any more and nothing is late (team review I2).
  const finished = request.state === 'solved' || request.state === 'closed';
  const clock = request.clock;
  // The request's one time is told by `requestTimeWords`, as on every row and card: its tone here too. A target already past is late whichever target the clock shows.
  const time = clock ? requestTimeWords(clock, now, VIEWER_ZONE, locale) : null;
  const toneOf = (target: 'reply' | 'solve', at: string): TargetPart['tone'] => {
    if (now.getTime() >= new Date(at).getTime()) return 'late';
    return clock?.kind === 'due' && clock.target === target ? (time?.tone ?? null) : null;
  };
  const parts: TargetPart[] = [];
  const day = request.dayMinutes;
  if (request.firstRepliedAt && request.firstReplyMinutes !== null) {
    const took = durationWords(request.firstReplyMinutes, day);
    parts.push({
      text:
        request.firstReplyTargetMinutes === null
          ? $localize`Replied in ${took}:time:`
          : $localize`Replied in ${took}:time:, target ${durationWords(request.firstReplyTargetMinutes, day)}:target:`,
      tone: null,
    });
  } else if (request.firstReplyDueAt && !finished) {
    const left = (new Date(request.firstReplyDueAt).getTime() - now.getTime()) / 60_000;
    parts.push({
      text:
        left <= 0
          ? $localize`First reply ${durationWords(-left)}:time: late`
          : $localize`First reply due in ${durationWords(left)}:time:`,
      tone: toneOf('reply', request.firstReplyDueAt),
    });
  }
  if (request.state === 'solved' && request.solveMinutes !== null) {
    const took = durationWords(request.solveMinutes, day);
    parts.push({
      text:
        request.solveTargetMinutes === null
          ? $localize`Solved in ${took}:time:`
          : $localize`Solved in ${took}:time:, target ${durationWords(request.solveTargetMinutes, day)}:target:`,
      tone: null,
    });
  } else if (request.solveDueAt && !finished) {
    const left = (new Date(request.solveDueAt).getTime() - now.getTime()) / 60_000;
    parts.push({
      text:
        left <= 0
          ? $localize`Solve ${durationWords(-left)}:time: late`
          : $localize`Solve by ${dayAndTime(request.solveDueAt, locale)}:when:`,
      tone: toneOf('solve', request.solveDueAt),
    });
  }
  if (!parts.length && !finished && clock?.kind === 'waiting' && time)
    parts.push({ text: time.text, tone: null });
  return parts;
}

/** "Lena P.", "Lena P. and Marek D.", "Lena P., Marek D. and Ola S.". */
export function namesWords(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return $localize`${names.slice(0, -1).join(', ')}:names: and ${names.at(-1)}:last:`;
}

/** Who reads a request in the portal (the Details rail's "Who sees it"): its company's people by name, past three "and the rest of <company>", never a number; once it is not live, only the team. */
export function seenByWords(request: IssueRequest): string {
  if (!request.live) return $localize`Only the team`;
  const names = request.seenBy.map((person) => person.name);
  if (names.length > 3)
    return $localize`${names.slice(0, 3).join(', ')}:names: and the rest of ${request.company.name}:company:`;
  return names.length
    ? namesWords(names)
    : $localize`Nobody at ${request.company.name}:company: yet`;
}

/** The portal's preview of this request, as its company and the person who raised it see it (team review I3, as the prototype opens it). */
export function previewOf(request: IssueRequest): string {
  const person = request.requester ? `&person=${encodeURIComponent(request.requester.id)}` : '';
  return `/support/requests/${request.number}?preview=${encodeURIComponent(request.company.id)}${person}`;
}

/** Under a request's title (Customer Service design, "The issue page of a request"): who raised it, for which company, through support; then its targets line. "View as customer" is in the Details rail, with the request's rows. */
@Component({
  selector: 'app-request-line',
  imports: [CustomerFace, Icon, RequestTime],
  template: `
    @let request = this.request();
    <p class="raised">
      <app-customer-face [name]="request.requester?.name ?? request.company.name" [size]="20" />
      <span class="words">
        @if (request.requester; as person) {
          <ng-container i18n
            >Raised by <b>{{ person.name }}</b>, {{ request.company.name }}, through
            support</ng-container
          >
        } @else {
          <ng-container i18n
            >Raised at <b>{{ request.company.name }}</b>, through support</ng-container
          >
        }
      </span>
    </p>
    @if (parts().length) {
      <p class="targets">
        <!-- A chip carries its own clock: the line's goes only before plain words, never two in a row (team review minor 12). -->
        @if (!chip(parts()[0]!)) {
          <app-icon name="clock" [size]="14" />
        }
        @for (part of parts(); track $index) {
          <!-- The dot goes with the part after it, so a line that wraps never ends in one (design review minor 10). -->
          <span class="part">
            @if (!$first) {
              <span class="dot" aria-hidden="true">·</span>
            }
            @if (chip(part)) {
              <app-request-time [time]="{ text: part.text, short: null, tone: part.tone! }" />
            } @else {
              <span>{{ part.text }}</span>
            }
          </span>
        }
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      margin-block-start: var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    p {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      margin: 0;
      min-inline-size: 0;
    }
    /* The face stays beside the words, which wrap under themselves at 390 (screen 8). */
    .raised {
      flex-wrap: nowrap;
      align-items: start;
    }
    .words {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    b {
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    .targets app-icon {
      color: var(--text3);
    }
    .part {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      min-inline-size: 0;
    }
    .dot {
      color: var(--text3);
    }
    @media (width < 640px) {
      .targets {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        justify-items: start;
        row-gap: var(--space-4);
      }
      .targets:not(:has(> app-icon)) {
        grid-template-columns: minmax(0, 1fr);
      }
      .part {
        grid-column: -2;
      }
      .dot {
        display: none;
      }
    }
    /* The same in a preview, by its frame's width (as the editor's toolbar does). */
    @container frame (width < 640px) {
      .targets {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        justify-items: start;
        row-gap: var(--space-4);
      }
      .targets:not(:has(> app-icon)) {
        grid-template-columns: minmax(0, 1fr);
      }
      .part {
        grid-column: -2;
      }
      .dot {
        display: none;
      }
    }
  `,
})
export class RequestLine {
  readonly request = input.required<IssueRequest>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly parts = computed(() => targetParts(this.request(), this.now(), this.locale));
  /** A part drawn as the request's time chip, with its own clock. */
  protected readonly chip = (part: TargetPart) => !!part.tone && part.tone !== 'plain';
}
