import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ForYouItem, ForYouWorkGroup } from '@wilco/contracts';
import {
  faceOf,
  planLine,
  reasonOf,
  releaseWords,
  requestBig,
  standsLine,
  waitingOf,
  type RequestDue,
} from '../session/for-you-words';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { Mark } from '../ui/atoms/mark';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { formatDay } from '../ui/atoms/sprint-meter';
import { calendarDays } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { relativeTime, sentenceTime } from '../ui/format/relative-time';
import { requestSentence, VIEWER_ZONE, whenWords } from '../ui/format/request-time';
import { ListRow } from '../ui/molecules/list-row';

/** The groups a row of the desk stands in. */
export type DeskGroup = 'needs' | ForYouWorkGroup | 'follow';

/** An ISO time's day in the viewer's zone, as `YYYY-MM-DD`, for `formatDay`. */
function localDay(iso: string): string {
  const at = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/**
 * One row of For you's desk (2026-12-21 For you home design, "The columns"), on the host `tr` of the desk's table: Status (the glyph and the status's name; an idea's Ideas glyph and stage), Issue (the key and the title as the row's stretched link, `/issues/<key>`, an opener of the issue preview; a request's company mark, an idea's place; under 1000 px of desk the plan under it), Where it stands (the acts told on the row with the last actor's face, then the fact line), Plan (the sprint, the release, a request's due time, late in the danger red) and Last move (the newest act's time, else the day the issue reached its status). A Needs-you row not opened, or whose mention waits, has its title at 600; an opened one is quiet; every row of my work 400 in `--text`; Done lately and Moved 400 in `--text2`, the status name too. No mark, band or tint. Under 720 px of desk the cells stack: the title line, the status and the time, the reason, the fact, the plan. Words wrap whole, never cut.
 */
@Component({
  // eslint-disable-next-line @angular-eslint/component-selector
  selector: 'tr[appDeskRow]',
  imports: [
    RouterLink,
    ListRow,
    CustomerFace,
    Face,
    Icon,
    IssueKey,
    Mark,
    StatusGlyph,
    TypeIcon,
    LinkDirective,
  ],
  host: {
    class: 'wl-row',
    role: 'row',
    '[class.unread]': 'unread()',
    '[class.faded]': 'faded()',
    '[class.quiet]': 'quiet()',
    '[attr.data-for-you]': 'item().issue.key',
  },
  templateUrl: './desk-row.html',
  styleUrl: './desk-row.css',
})
export class DeskRow {
  readonly item = input.required<ForYouItem>();
  /** The person looking: their own token's acts read "You …, over MCP". */
  readonly me = input.required<string>();
  /** The group the row stands in. */
  readonly group = input.required<DeskGroup>();
  /** The pane shows this row's issue: its link is current. */
  readonly open = input(false);
  /** Opened during the visit (the pane, a walk): quiet in place, whatever the read said. */
  readonly opened = input(false);
  /** What the person did on it in the pane ("You commented at 09:41"), over the reason. */
  readonly acted = input<string | null>(null);
  /** What the person did with F on the row ("You stopped following it"), over the reason. */
  readonly said = input<string | null>(null);
  /** An idea's place, when the person reads more than one Ideas. */
  readonly place = input<string | null>(null);
  /** The status the pane last saved: said in place, no move. */
  readonly status = input<{ name: string; color: string } | null>(null);
  /** "Nothing to answer" pressed on the row. */
  readonly release = output<string>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly nothing = releaseWords.button;
  protected readonly xKey = 'X';
  protected readonly line = computed(() => this.said() ?? this.acted());
  /** A mention still waits on the person: none once they acted on the row during the visit. */
  private readonly waiting = computed(() => this.item().waits !== null && this.acted() === null);
  /** Opened and still waiting: the reason says since when, with Nothing to answer. */
  protected readonly asking = computed(
    () => this.waiting() && (this.item().opened || this.opened()),
  );
  /** A Needs-you row not opened since its newest act, or whose mention waits: the title at 600. */
  protected readonly unread = computed(
    () => this.group() === 'needs' && (!(this.item().opened || this.opened()) || this.waiting()),
  );
  /** A Needs-you row opened: its title quiet, as today's row. */
  protected readonly faded = computed(() => this.group() === 'needs' && !this.unread());
  /** Done lately and Moved on what you follow: title and status in `--text2`. */
  protected readonly quiet = computed(() => this.group() === 'done' || this.group() === 'follow');
  /** The row tells acts (Needs you, Moved, a move by someone else on my work). */
  protected readonly tells = computed(() => this.item().acts.length > 0);
  protected readonly statusShown = computed(() => this.status() ?? this.item().issue.status);
  protected readonly reason = computed(() => {
    const since = this.item().waits?.since;
    if (this.asking() && since) {
      const at = new Date(since);
      const now = this.now();
      const pad = (value: number) => String(value).padStart(2, '0');
      // "since 08:52" today; "since yesterday", "since Fri 27 Nov" before.
      const time =
        calendarDays(at, now) === 0
          ? `${pad(at.getHours())}:${pad(at.getMinutes())}`
          : relativeTime(at, now, this.locale);
      return waitingOf(this.item(), this.me(), time) ?? reasonOf(this.item(), this.me());
    }
    return reasonOf(this.item(), this.me());
  });
  protected readonly face = computed(() => faceOf(this.item()));
  /** The fact line, its key drawn as a key: the parts before and after it. */
  protected readonly fact = computed(() => {
    const stands = this.item().stands;
    if (!stands) return null;
    const moved = stands.kind === 'moved_back' ? new Date(stands.at) : null;
    const text = standsLine(stands, moved && sentenceTime(moved, this.now(), this.locale));
    const key =
      stands.kind === 'blocked' ? stands.blocker.key : stands.kind === 'built' ? stands.key : null;
    const at = key === null ? -1 : text.indexOf(key);
    return at < 0
      ? [{ text, key: null }]
      : [
          { text: text.slice(0, at), key: null },
          { text: key!, key },
          { text: text.slice(at + key!.length), key: null },
        ];
  });
  /** A request's due time, as a time in the viewer's zone ("13:00", "Tue 14:00"), late once passed. */
  private readonly due = computed((): RequestDue | null => {
    const clock = this.item().issue.request?.clock;
    if (clock?.kind !== 'due') return null;
    const at = new Date(clock.at);
    const now = this.now();
    return {
      target: clock.target,
      when: whenWords(at, now, VIEWER_ZONE, this.locale),
      late: at.getTime() <= now.getTime(),
    };
  });
  /** The Plan column: the sprint and the release, then the due time (late in the danger red). */
  protected readonly plan = computed(() => {
    const due = this.due();
    const held = this.item().plan ? planLine(this.item().plan!, null) : null;
    return {
      held,
      due: due && { text: requestBig(due), late: due.late },
      any: held !== null || due !== null,
    };
  });
  /** Last move: the newest act's time on a row that tells acts, else the day it reached its status ("Wed 16 Dec"), also after the person's own act in the pane. */
  protected readonly when = computed(() => {
    const at = this.item().at;
    return this.tells()
      ? relativeTime(new Date(at), this.now(), this.locale)
      : formatDay(localDay(at), this.locale);
  });
  protected readonly company = computed(() => this.item().issue.customer ?? null);
  protected readonly requestWords = computed(() => {
    const request = this.item().issue.request;
    return request
      ? requestSentence(request, this.now(), this.locale)
      : this.company() && $localize`Request of ${this.company()}:company:.`;
  });
  protected readonly ids = computed(() => {
    const base = `wl-fy-${this.item().issue.key}`;
    const ids = {
      key: `${base}-key`,
      status: `${base}-status`,
      request: `${base}-request`,
      place: `${base}-place`,
      why: `${base}-why`,
      fact: `${base}-fact`,
      plan: `${base}-plan`,
      when: `${base}-when`,
    };
    const all = [
      ids.key,
      ids.status,
      this.company() ? ids.request : null,
      this.place() ? ids.place : null,
      this.tells() || this.line() ? ids.why : null,
      this.fact() ? ids.fact : null,
      this.plan().any ? ids.plan : null,
      ids.when,
    ];
    return { ...ids, all: all.filter((id) => id !== null).join(' ') };
  });
}
