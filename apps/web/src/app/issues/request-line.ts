import {
  Component,
  LOCALE_ID,
  booleanAttribute,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FixRelease, IssueRequest } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { RequestTime, type RequestTimeWords } from '../ui/atoms/request-time';
import { WholeKeys } from '../ui/atoms/whole-keys';
import { formatDay } from '../ui/atoms/sprint-meter';
import { NOW } from '../ui/format/now';
import { durationWords } from '../ui/format/pace';
import {
  VIEWER_ZONE,
  clockWords,
  dayWords,
  nearDay,
  requestTimeWords,
  waitWords,
} from '../ui/format/request-time';

/** One part of the targets line: its words, the chip's tone when it is the request's time now, and the first words drawn in ink (`lead`, a start of `text`). */
export interface TargetPart {
  text: string;
  tone: RequestTimeWords['tone'] | null;
  lead?: string;
}

/** "Wed 23 Dec, 15:20" in the viewer's zone. */
function dayAndTime(at: string, locale: string): string {
  return `${dayWords(at, VIEWER_ZONE, locale)}, ${clockWords(at, VIEWER_ZONE, locale)}`;
}

/**
 * The targets line of a request (Customer Service plan, Task 7): "First reply due in 40 min · Solve by Wed 23 Dec, 15:20", the part that is the request's time now a chip (orange in its last quarter, the danger tint once late: "First reply 2 h late"); after the first reply "Replied in 2 h, target 4 h · Solve by …", and while the customer waits again "Replied in 1 h 25 min, target 4 h · Waiting 1 h, since Lena P.’s message at 07:50 · Solve by …" (solved-when-shipped design); once Done "Solved in 2 days, target 2 days" and nothing due or late, its fix shipped or not, and while its customer waits after Done "Solved in 3 days, target 5 days · Waiting 1 h, since Lena P.’s message at 08:15"; without targets how long the customer has waited ("Waiting 19 h"); nothing once the request is no longer live or nothing is due and nobody waits.
 */
export function targetParts(
  request: IssueRequest,
  now: Date,
  locale: string,
  closed = false,
): TargetPart[] {
  if (!request.live) return [];
  // Done: nothing is due any more and nothing is late (team review I2), whether its customer has heard yet or not.
  const finished = request.done;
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
  // How long the customer has waited since their message: once the first reply is in (before it, "First reply due in …" says the same), and on a done request whose customer wrote after Done, after its solve time. `requestClock` answers null once Done, so this reads the wait itself.
  const wait =
    request.waitingSince &&
    (finished ? request.state === 'with_team' : request.firstRepliedAt !== null)
      ? {
          ...waitWords(request.waitingSince, request.waitingBy, now, VIEWER_ZONE, locale),
          tone: null,
        }
      : null;
  if (wait && !finished) parts.push(wait);
  // Closed: nothing of the solve, also once its customer wrote on it (the state then says With the team; `closed` is the issue's resolution).
  if (finished && request.state !== 'closed' && !closed && request.solveMinutes !== null) {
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
  if (wait && finished) parts.push(wait);
  if (!parts.length && !finished && clock?.kind === 'waiting' && time)
    parts.push({ text: time.text, tone: null });
  return parts;
}

/** A piece of a follow-up line: words, or a readable request's key, drawn as a link to it. */
export interface FollowPart {
  text: string;
  key: string | null;
}

/**
 * The follow-up lines of a request (solved-when-shipped design, "The request page"): "Follows request 10, DSP-54 “Wrong depot on van WX 4420”, solved Tue 15 Dec." and "Followed by request 12, DSP-57 “Wrong depot is back on van WX 4420” and request 13."; a key and title only when the reader sees that project (the read leaves them out otherwise), "solved …" once the earlier one is. Null when there is none.
 */
export function followWords(
  request: IssueRequest,
  locale: string,
): { follows: FollowPart[] | null; followedBy: FollowPart[] | null } {
  const words = (text: string): FollowPart => ({ text, key: null });
  const named = (r: { number: number; key: string | null; title: string | null }) =>
    r.key === null
      ? [words($localize`request ${r.number}:number:`)]
      : [
          words($localize`request ${r.number}:number:, `),
          { text: r.key, key: r.key },
          words(` “${r.title ?? ''}”`),
        ];
  const follows = request.follows;
  const after = request.followedBy;
  return {
    follows:
      follows === null
        ? null
        : [
            words($localize`Follows `),
            ...named(follows),
            ...(follows.key !== null && follows.solvedAt !== null
              ? [words($localize`, solved ${dayWords(follows.solvedAt, VIEWER_ZONE, locale)}:day:`)]
              : []),
            words('.'),
          ],
    followedBy: after.length
      ? [
          words($localize`Followed by `),
          ...after.flatMap((r, at) => [
            ...(at === 0 ? [] : [words(at === after.length - 1 ? $localize` and ` : ', ')]),
            ...named(r),
          ]),
          words('.'),
        ]
      : null,
  };
}

/** A release that holds a request's fix by the name the team reads: "1.1", "Depot floor 2.0" for another project's; null for one the reader cannot read. */
function releaseName(release: FixRelease): string | null {
  if ('hidden' in release) return null;
  return release.project === null ? release.name : `${release.project} ${release.name}`;
}

/** What the reader cannot read, wherever it would be named (solved-when-shipped design, settled 4). */
const elsewhere = () => $localize`work in another project`;

/** The readable releases that hold a request's fix, each with its target and the keys of its issues there; whether a part of the fix is work the reader cannot read; and the readable blockers open again since its Done (`again`), which hold it until they are Done again. */
function holders(fix: IssueRequest['fix']) {
  const releases = new Map<string, { name: string; target: string | null; keys: string[] }>();
  const again: string[] = [];
  let hidden = false;
  for (const issue of fix) {
    if ('hidden' in issue) hidden = true;
    else if (issue.reopened) again.push(issue.key);
    else if (issue.release) {
      const name = releaseName(issue.release);
      if (name === null || 'hidden' in issue.release) hidden = true;
      else {
        const held = releases.get(name) ?? { name, target: issue.release.target, keys: [] };
        held.keys.push(issue.key);
        releases.set(name, held);
      }
    }
  }
  return { releases: [...releases.values()], hidden, again };
}

/** Who gets the request's mail, by its own rule: "Lena P." and the verb for one or more, or null when nobody is left to mail. */
function mailed(request: IssueRequest): { who: string; one: boolean } | null {
  const names = request.emailed.map((person) => person.name);
  return names.length ? { who: namesWords(names), one: names.length === 1 } : null;
}

/** By the company's short name, as the queue's company cell says it. */
const nobody = (request: IssueRequest) =>
  $localize`No one at ${request.company.mark}:company: gets the email.`;
const UNTIL = () => $localize`Until then the portal says “Fixed, on its way”.`;

/** A told time: "Thu 16:00" within six days, else "Tue 1 Dec, 16:00". */
function toldWhen(at: string, now: Date, locale: string): string {
  const day = nearDay(at, now, VIEWER_ZONE, locale);
  const time = clockWords(at, VIEWER_ZONE, locale);
  return day.includes(' ') ? `${day}, ${time}` : `${day} ${time}`;
}

/**
 * When the customer hears (solved-when-shipped design, "The request page"), one line with the mail glyph; the names are the mail's own (`emailed`), once told the told row's (`toldTo`). Open: "Lena P. hears it is solved when its fix ships. DSP-55 is in 1.1, target Thu 24 Dec." (the second sentence while a release holds its fix), or "… when it is Done." by the project's setting; held: "Lena P. hears it is solved when 1.1 ships, Thu 24 Dec. Until then the portal says “Fixed, on its way”."; told: "Lena P. heard it is solved Thu 16:00, when 1.1 shipped." or "… Tue 14:40."; "Lena P. hears when work in another project ships." when only what the reader cannot read holds it; "Lena P. hears it is solved when DSP-55 is done again and ships." (or "… when 1.1 ships and DSP-55 is done again.") while a blocker open again since its Done holds it; "No one at Northwind gets the email." ("… got the email." once told to nobody); null once the request is not live, and on a told one its customer wrote on after (delivery 4 says that one).
 */
export function hearWords(
  request: IssueRequest,
  now: Date,
  locale: string,
  closed = false,
): string | null {
  if (!request.live) return null;
  // Written after "solved" (a week to answer): who wrote, and until when they still can.
  const wrote = wroteAfter(request);
  if (wrote !== null) {
    // The day the server names, in the request's zone, never converted into the reader's.
    const until = request.writeUntil ? formatDay(request.writeUntil, locale) : null;
    if (request.after === 'closed')
      return until === null
        ? $localize`${wrote}:name: wrote after it was closed.`
        : $localize`${wrote}:name: wrote after it was closed and can write until ${until}:day:.`;
    return until === null
      ? $localize`${wrote}:name: wrote after it was solved.`
      : $localize`${wrote}:name: wrote after it was solved and can write until ${until}:day:.`;
  }
  if (request.done && request.toldAt !== null) {
    const when = toldWhen(request.toldAt, now, locale);
    // A message written while held, then told: the state says With the team; the tell stands.
    const isClosed = request.state === 'closed' || (request.state === 'with_team' && closed);
    if (!isClosed && request.state !== 'solved' && request.state !== 'with_team') return null;
    // Who got the email then, as the told row says it, whatever the mail can do now (CS D2 review, minor 1).
    if (!request.toldTo.length)
      return $localize`No one at ${request.company.mark}:company: got the email.`;
    const who = namesWords(request.toldTo);
    if (isClosed) return $localize`${who}:names: heard it is closed ${when}:when:.`;
    if (request.toldWith === null)
      return $localize`${who}:names: heard it is solved ${when}:when:.`;
    const release = releaseName(request.toldWith) ?? elsewhere();
    return $localize`${who}:names: heard it is solved ${when}:when:, when ${release}:release: shipped.`;
  }
  const to = mailed(request);
  if (!to) return nobody(request);
  const { who } = to;
  const hear = to.one ? $localize`hears` : $localize`hear`;
  const { releases, hidden, again } = holders(request.fix);
  if (request.done) {
    // Held: a closed request is told at once, so a done one not told waits for its fix.
    const names = [...releases.map((release) => release.name), ...(hidden ? [elsewhere()] : [])];
    if (again.length) {
      // A blocker open again since its Done holds it until it is Done again (owner, 2026-12-22).
      const keys = namesWords(again);
      const be = again.length === 1 ? $localize`is` : $localize`are`;
      const ship = (many: boolean) => (many ? $localize`ship` : $localize`ships`);
      const head = names.length
        ? $localize`${who}:names: ${hear}:hear: it is solved when ${namesWords(names)}:releases: ${ship(names.length > 1)}:ship: and ${keys}:keys: ${be}:be: done again.`
        : $localize`${who}:names: ${hear}:hear: it is solved when ${keys}:keys: ${be}:be: done again and ${ship(again.length > 1)}:ship:.`;
      return request.state === 'fixed' ? `${head} ${UNTIL()}` : head;
    }
    if (!releases.length && hidden)
      return $localize`${who}:names: ${hear}:hear: when work in another project ships.`;
    const one = names.length === 1 ? releases[0]! : null;
    const head = !names.length
      ? $localize`${who}:names: ${hear}:hear: it is solved when its fix ships.`
      : one?.target
        ? $localize`${who}:names: ${hear}:hear: it is solved when ${one.name}:release: ships, ${formatDay(one.target, locale)}:target:.`
        : one
          ? $localize`${who}:names: ${hear}:hear: it is solved when ${one.name}:release: ships.`
          : $localize`${who}:names: ${hear}:hear: it is solved when ${namesWords(names)}:releases: ship.`;
    // A customer who wrote while held sees "With the team" on the portal, not "Fixed, on its way".
    return request.state === 'fixed' ? `${head} ${UNTIL()}` : head;
  }
  if (request.solvedWhen === 'done')
    return $localize`${who}:names: ${hear}:hear: it is solved when it is Done.`;
  return [
    $localize`${who}:names: ${hear}:hear: it is solved when its fix ships.`,
    ...releases.map((release) => {
      const keys = namesWords(release.keys);
      const be = release.keys.length === 1 ? $localize`is` : $localize`are`;
      return release.target
        ? $localize`${keys}:keys: ${be}:be: in ${release.name}:release:, target ${formatDay(release.target, locale)}:target:.`
        : $localize`${keys}:keys: ${be}:be: in ${release.name}:release:.`;
    }),
  ].join(' ');
}

/** Who wrote on a done request after its customer was told, while that message waits for the team, by the read's `after` (the queue's note says the same); null otherwise (a message written while held, before the tell, is answered by the tell's own words). */
function wroteAfter(request: IssueRequest): string | null {
  if (!request.done || (request.after !== 'solved' && request.after !== 'closed')) return null;
  return request.waitingBy ?? request.requester?.name ?? request.company.name;
}

/** Whether a move to a done status would hold the request until its fix ships (the read answers its fix as if the request were Done): its project says "When its fix ships", the move does not close it, and something of its fix is on its way. */
export function holdsAtDone(request: IssueRequest, closed: boolean): boolean {
  return !closed && !request.done && request.solvedWhen === 'ships' && request.fix.length > 0;
}

/**
 * The Move panel's line on a move to a done status (solved-when-shipped design, support F8): "Lena P. hears request 14 is solved when 1.1 ships, the release with its fix DSP-55 (target Thu 24 Dec). Until then the portal says “Fixed, on its way”." while something would hold it; "Lena P. gets an email now that request 14 is solved." when nothing would, "… is closed." to a status that closes it; "No one at Northwind gets the email."; null once not live, or on a done request the move tells nothing new.
 */
export function moveHearWords(
  request: IssueRequest,
  closed: boolean,
  locale = 'en-US',
): string | null {
  if (!request.live) return null;
  // Already Done: only closing one still held tells anything.
  if (request.done && (!closed || request.toldAt !== null)) return null;
  const to = mailed(request);
  if (!to) return nobody(request);
  const { who } = to;
  const n = request.number;
  if (!holdsAtDone(request, closed)) {
    const get = to.one ? $localize`gets` : $localize`get`;
    return closed
      ? $localize`${who}:names: ${get}:get: an email now that request ${n}:number: is closed.`
      : $localize`${who}:names: ${get}:get: an email now that request ${n}:number: is solved.`;
  }
  const hear = to.one ? $localize`hears` : $localize`hear`;
  const { releases, hidden } = holders(request.fix);
  const names = [...releases.map((release) => release.name), ...(hidden ? [elsewhere()] : [])];
  const one = names.length === 1 && releases.length === 1 ? releases[0]! : null;
  const head = one
    ? one.target
      ? $localize`${who}:names: ${hear}:hear: request ${n}:number: is solved when ${one.name}:release: ships, the release with its fix ${namesWords(one.keys)}:keys: (target ${formatDay(one.target, locale)}:target:).`
      : $localize`${who}:names: ${hear}:hear: request ${n}:number: is solved when ${one.name}:release: ships, the release with its fix ${namesWords(one.keys)}:keys:.`
    : names.length === 1
      ? $localize`${who}:names: ${hear}:hear: request ${n}:number: is solved when ${names[0]}:release: ships.`
      : names.length
        ? $localize`${who}:names: ${hear}:hear: request ${n}:number: is solved when ${namesWords(names)}:releases: ship.`
        : $localize`${who}:names: ${hear}:hear: request ${n}:number: is solved when its fix ships.`;
  return `${head} ${UNTIL()}`;
}

/** "Lena P.", "Lena P. and Marek D.", "Lena P., Marek D. and Ola S.". */
export function namesWords(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return $localize`${names.slice(0, -1).join(', ')}:names: and ${names.at(-1)}:last:`;
}

/** Who reads a request in the portal (the Details rail's "Visible to", details-request option A): everyone at its company while it is live, by its short name, never names or a count; nobody yet while the company has nobody active; once it is not live, only the team. */
export function seenByWords(request: IssueRequest): string {
  if (!request.live) return $localize`Only the team`;
  return request.seenBy.length
    ? $localize`Everyone at ${request.company.mark}:company:`
    : $localize`Nobody at ${request.company.mark}:company: yet`;
}

/** The portal's preview of this request, as its company and the person who raised it see it (team review I3, as the prototype opens it). */
export function previewOf(request: IssueRequest): string {
  const person = request.requester ? `&person=${encodeURIComponent(request.requester.id)}` : '';
  return `/support/requests/${request.number}?preview=${encodeURIComponent(request.company.id)}${person}`;
}

/** Under a request's title (Customer Service design, "The issue page of a request"): who raised it, for which company, through support; its follow-ups; its targets line; then when its customer hears (solved-when-shipped design). "View as customer" is in the Details rail, with the request's rows. */
@Component({
  selector: 'app-request-line',
  imports: [ButtonDirective, CustomerFace, Icon, LinkDirective, RequestTime, RouterLink, WholeKeys],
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
    @for (line of follow(); track $index) {
      <p class="follow">
        <app-icon name="link" [size]="14" />
        <span class="words">
          @for (part of line; track $index) {
            @if (part.key) {
              <a appLink [routerLink]="['/issues', part.key]">{{ part.text }}</a>
            } @else {
              <span>{{ part.text }}</span>
            }
          }
        </span>
      </p>
    }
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
            } @else if (part.lead && part.text.startsWith(part.lead)) {
              <span
                ><b>{{ part.lead }}</b
                >{{ part.text.slice(part.lead.length) }}</span
              >
            } @else {
              <span>{{ part.text }}</span>
            }
          </span>
        }
      </p>
    }
    @if (hear(); as hear) {
      <p class="hear">
        <app-icon name="mail" [size]="14" />
        <span class="words"><app-whole-keys [text]="hear" /></span>
      </p>
      @if (acts(); as by) {
        <!-- A done request whose customer waits (solved-when-shipped design, "The request page"): the team replies, reopens it or says there is nothing to answer. -->
        <p class="acts">
          <button type="button" appButton="line" size="sm" (click)="reply.emit()" i18n>
            Reply to {{ by }}
          </button>
          @if (reopens()) {
            <button type="button" appButton="line" size="sm" (click)="reopen.emit()" i18n>
              Reopen
            </button>
          }
          <button type="button" appButton="line" size="sm" (click)="settle.emit()" i18n>
            Nothing to answer
          </button>
        </p>
      }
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
    /* The clock hangs in the line's start, so a line that wraps starts under the words, not under the glyph (CS D1 review). */
    .targets:has(> app-icon) {
      padding-inline-start: calc(var(--space-14) + var(--space-8));
    }
    .targets > app-icon {
      margin-inline-start: calc(-1 * (var(--space-14) + var(--space-8)));
    }
    /* A follow-up, and when the customer hears: one quiet line each, the glyph beside words that wrap under themselves (as the customer line). */
    .follow,
    .hear {
      flex-wrap: nowrap;
      align-items: start;
    }
    .follow app-icon,
    .hear app-icon {
      flex: none;
      margin-block-start: var(--space-2);
      color: var(--text3);
    }
    /* The three answers under the hear line's words, wrapping under each other at 390. */
    .acts {
      gap: var(--space-6);
      padding-inline-start: calc(var(--space-14) + var(--space-8));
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
      .targets:has(> app-icon) {
        padding-inline-start: 0;
      }
      .targets > app-icon {
        margin-inline-start: 0;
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
      .targets:has(> app-icon) {
        padding-inline-start: 0;
      }
      .targets > app-icon {
        margin-inline-start: 0;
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
  /** The issue has a won't-do resolution: closed, whatever the state word says once its customer wrote. */
  readonly closed = input(false, { transform: booleanAttribute });
  /** The reader may reply to the customer and change the issue (`mayWork`): the answers are drawn. */
  readonly may = input(false, { transform: booleanAttribute });
  /** The status pill is there to open (a move out of done is allowed): Reopen is drawn. */
  readonly reopens = input(false, { transform: booleanAttribute });
  /** Reply to the customer: the composer in Reply mode, focused. */
  readonly reply = output<void>();
  /** Reopen: the status menu, open. */
  readonly reopen = output<void>();
  /** Nothing to answer. */
  readonly settle = output<void>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly parts = computed(() =>
    targetParts(this.request(), this.now(), this.locale, this.closed()),
  );
  protected readonly follow = computed(() => {
    const { follows, followedBy } = followWords(this.request(), this.locale);
    return [follows, followedBy].filter((line) => line !== null);
  });
  protected readonly hear = computed(() =>
    hearWords(this.request(), this.now(), this.locale, this.closed()),
  );
  /** Whose message waits on a done request, for "Reply to Lena P."; null when nothing waits or the reader may not answer. */
  protected readonly acts = computed(() => {
    const request = this.request();
    if (!this.may() || !request.live || !request.done || request.state !== 'with_team') return null;
    return request.waitingBy ?? request.requester?.name ?? request.company.name;
  });
  /** A part drawn as the request's time chip, with its own clock. */
  protected readonly chip = (part: TargetPart) => !!part.tone && part.tone !== 'plain';
}
