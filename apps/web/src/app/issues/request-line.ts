import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import type { IssueRequest } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { RequestTime, type RequestTimeWords } from '../ui/atoms/request-time';
import { NOW } from '../ui/format/now';
import { durationWords } from '../ui/format/pace';
import { VIEWER_ZONE } from '../ui/format/request-time';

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
 * The targets line of a request (Customer Service plan, Task 7): "First reply due in 40 min · Solve by Wed 23 Dec, 15:20", the part that is the request's time now a chip (orange in its last quarter, the danger tint once late: "First reply 2 h late"); after the first reply "Replied in 2 h, target 4 h · Solve by …"; without targets how long the customer has waited ("Waiting 19 h"); nothing once the request is no longer live or nothing is due and nobody waits.
 */
export function targetParts(request: IssueRequest, now: Date, locale: string): TargetPart[] {
  if (!request.live) return [];
  const clock = request.clock;
  const toneOf = (target: 'reply' | 'solve'): TargetPart['tone'] => {
    if (clock?.kind !== 'due' || clock.target !== target) return null;
    if (now.getTime() >= new Date(clock.at).getTime()) return 'late';
    return now.getTime() >= new Date(clock.soonAt).getTime() ? 'soon' : 'plain';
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
  } else if (request.firstReplyDueAt) {
    const left = (new Date(request.firstReplyDueAt).getTime() - now.getTime()) / 60_000;
    parts.push({
      text:
        left <= 0
          ? $localize`First reply ${durationWords(-left)}:time: late`
          : $localize`First reply due in ${durationWords(left)}:time:`,
      tone: toneOf('reply'),
    });
  }
  if (request.solveDueAt) {
    const left = (new Date(request.solveDueAt).getTime() - now.getTime()) / 60_000;
    parts.push({
      text:
        left <= 0
          ? $localize`Solve ${durationWords(-left)}:time: late`
          : $localize`Solve by ${dayAndTime(request.solveDueAt, locale)}:when:`,
      tone: toneOf('solve'),
    });
  }
  if (!parts.length && request.waitingSince) {
    const waited = (now.getTime() - new Date(request.waitingSince).getTime()) / 60_000;
    parts.push({ text: $localize`Waiting ${durationWords(waited)}:time:`, tone: null });
  }
  return parts;
}

/** Under a request's title (Customer Service design, "The issue page of a request"): who raised it, for which company, through support, with "View as customer" (the portal's preview as the person who raised it, in a new tab); then its targets line. */
@Component({
  selector: 'app-request-line',
  imports: [ButtonDirective, CustomerFace, Icon, RequestTime],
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
      <a appButton size="sm" target="_blank" [href]="preview()"
        ><app-icon name="eye" [size]="14" /><ng-container i18n>View as customer</ng-container></a
      >
    </p>
    @if (parts().length) {
      <p class="targets">
        <app-icon name="clock" [size]="14" />
        @for (part of parts(); track $index) {
          @if (!$first) {
            <span class="dot" aria-hidden="true">·</span>
          }
          @if (part.tone && part.tone !== 'plain') {
            <app-request-time [time]="{ text: part.text, short: null, tone: part.tone }" />
          } @else {
            <span>{{ part.text }}</span>
          }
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
    .dot {
      color: var(--text3);
    }
  `,
})
export class RequestLine {
  readonly request = input.required<IssueRequest>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly parts = computed(() => targetParts(this.request(), this.now(), this.locale));
  /** The portal's preview of the request's company, as the person who raised it when there is one. */
  protected readonly preview = computed(() => {
    const request = this.request();
    const person = request.requester ? `&person=${encodeURIComponent(request.requester.id)}` : '';
    return `/support?preview=${encodeURIComponent(request.company.id)}${person}`;
  });
}
