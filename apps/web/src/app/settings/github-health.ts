import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import type { CodeDelivery, CodeGithubHealth } from '@wilco/contracts';
import { ButtonDirective } from '../ui/atoms/button';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { formatDate } from '../ui/format/date';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { relativeTime } from '../ui/format/relative-time';

/** The health as Organisation › GitHub holds it: `undefined` while it is read, `null` when the read failed. */
export type HealthRead = CodeGithubHealth | null | undefined;

/** The newest deliveries shown before "Show older deliveries". */
const FIRST = 10;

/** A first letter in capitals, for words that stand alone ("Timed out", "Just now"). */
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** What GitHub got, in GitHub's own words: "200 OK"; "Invalid HTTP Response: 502", which says its code already; "Timed out" when it got no answer (code 0). */
export function said(d: Pick<CodeDelivery, 'statusCode' | 'status'>): string {
  return d.statusCode && !d.status.includes(String(d.statusCode))
    ? `${d.statusCode} ${d.status}`
    : capital(d.status);
}

/** When, in the viewer's zone: "Today, 11:58", else "Fri 11 Dec, 16:12". */
function when(iso: string, now: Date, locale: string): string {
  const at = new Date(iso);
  return calendarDays(at, now) === 0
    ? lastChange(at, now, locale)
    : formatDate(at, 'EEE d MMM, HH:mm', locale);
}

/** The health part's dials (`ui/atoms/health.ts`): `off` a failure, in --danger-text; `risk` a doubt, in --st-progress. Hidden from screen readers: the words say it. */
const DIALS = `
  [data-dial] {
    flex-shrink: 0;
  }
  [data-dial] .ring {
    fill: none;
    stroke: var(--st-progress);
  }
  [data-dial='risk'] .fill {
    fill: var(--st-progress);
  }
  [data-dial='off'] .fill {
    fill: var(--danger-text);
  }
  [data-dial='off'] .mark {
    stroke: var(--card);
  }
`;

/** Organisation › GitHub's two facts under the connection (next-020 prototype, set 1, option B, the owner's pick of 2026-12-12): Last heard, wilco's own record ("2 minutes ago", "Never"), and Last failed, from GitHub's deliveries: the newest that failed and was not redelivered since, in --danger-text with the failure dial ("Today, 10:42 · Invalid HTTP Response: 502"), "None recently", or "Not known now" when GitHub could not be read. While the health is read, Last failed waits empty, so nothing moves when it comes. */
@Component({
  selector: 'app-github-facts',
  template: `
    <dl>
      <div>
        <dt i18n>Last heard</dt>
        <dd>
          @if (lastHeardAt(); as at) {
            <time [attr.datetime]="at">{{ heard() }}</time>
          } @else {
            <span class="nil" i18n>Never</span>
          }
        </dd>
      </div>
      <div>
        <dt i18n>Last failed</dt>
        <dd>
          @let read = health();
          @if (read === undefined) {
            <!-- Read on its way: nothing yet, so nothing moves when it comes. -->
          } @else if (read === null || read.state !== 'ok') {
            <span class="nil" i18n>Not known now</span>
          } @else if (read?.lastFailed; as failed) {
            <span class="bad">
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
                [attr.data-dial]="'off'"
              >
                <circle class="fill" cx="7" cy="7" r="6.2"></circle>
                <path class="mark" d="M4.2 7h5.6" stroke-width="1.8" stroke-linecap="round"></path>
              </svg>
              <span
                ><time [attr.datetime]="failed.deliveredAt">{{ when(failed.deliveredAt) }}</time> ·
                {{ said(failed) }}</span
              >
            </span>
          } @else {
            <span class="nil" i18n>None recently</span>
          }
        </dd>
      </div>
    </dl>
  `,
  styles: `
    :host {
      /* The facts' term column, as the prototype's; the dial's size, to centre it on the first line. */
      --facts-label: 110px;
      --dial: 14px;
      display: block;
      padding-block-end: var(--space-20);
      box-shadow: var(--divider-below);
    }
    dl {
      display: grid;
      gap: var(--space-6);
      margin: 0;
    }
    dl > div {
      display: grid;
      grid-template-columns: var(--facts-label) minmax(0, 1fr);
      gap: var(--space-12);
    }
    dt {
      color: var(--text3);
    }
    dd {
      margin: 0;
      color: var(--text);
      font-weight: var(--fw-medium);
    }
    /* A block, not inline: an inline box on the line's baseline would make the row 2 px taller when the failure comes. */
    .bad {
      display: flex;
      align-items: flex-start;
      gap: var(--space-6);
      color: var(--danger-text);
      font-weight: var(--fw-semibold);
    }
    .bad svg {
      margin-block-start: calc((var(--lh-body) - var(--dial)) / 2);
    }
    .nil {
      color: var(--text3);
      font-weight: var(--fw-regular);
    }
    ${DIALS}
  `,
})
export class GithubFacts {
  readonly lastHeardAt = input.required<string | null>();
  readonly health = input.required<HealthRead>();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly said = said;

  protected readonly heard = computed(() => {
    const at = this.lastHeardAt();
    return at ? capital(relativeTime(new Date(at), this.now(), this.locale)) : '';
  });

  protected when(iso: string): string {
    return when(iso, this.now(), this.locale);
  }
}

/** Organisation › GitHub's Recent deliveries (next-020 prototype, set 1, option B, the owner's pick of 2026-12-12): what GitHub sent and what it got back, newest first, as a real table: When, Event (the event in mono and its action, "redelivery" quiet after it), GitHub got (a failure in --danger-text with the failure dial, never orange or a tint), and the delivery's id as a link to the App's deliveries on GitHub. The newest 10, then "Show older deliveries" for the rest (focus goes to the first of them). Redeliver is GitHub's own button: a hint and a link, never an action here. Narrower than 600 px each row takes two lines: when and what GitHub got, then the event and the delivery. When GitHub did not answer or refused, or the read failed, one sentence and Try again; `ok` with nothing sent, one quiet line. */
@Component({
  selector: 'app-github-deliveries',
  imports: [ButtonDirective, Icon, LinkDirective, NgTemplateOutlet],
  template: `
    <h3 id="github-deliveries-heading" tabindex="-1" i18n>Recent deliveries</h3>
    <p class="lead" i18n>
      What GitHub sent to wilco and what it got back, newest first. GitHub keeps these, not wilco.
    </p>
    @let read = health();
    @if (read && read.state === 'ok' && read.deliveries.length) {
      <div class="wl-card table">
        <table aria-labelledby="github-deliveries-heading">
          <thead>
            <tr>
              <th i18n>When</th>
              <th i18n>Event</th>
              <th i18n>GitHub got</th>
              <th i18n>Delivery</th>
            </tr>
          </thead>
          <tbody>
            @for (d of shown(); track d.id) {
              <tr [class.failed]="!d.ok">
                <td>
                  <time [attr.datetime]="d.deliveredAt">{{ when(d.deliveredAt) }}</time>
                </td>
                <td class="event">
                  <span class="mono">{{ d.event }}</span>
                  @if (d.action) {
                    &ngsp;{{ action(d.action) }}
                  }
                  @if (d.redelivery) {
                    &ngsp;<span class="re" i18n>redelivery</span>
                  }
                </td>
                <td class="got">
                  <span class="said">
                    @if (!d.ok) {
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 14 14"
                        aria-hidden="true"
                        [attr.data-dial]="'off'"
                      >
                        <circle class="fill" cx="7" cy="7" r="6.2"></circle>
                        <path
                          class="mark"
                          d="M4.2 7h5.6"
                          stroke-width="1.8"
                          stroke-linecap="round"
                        ></path>
                      </svg>
                    }
                    {{ said(d) }}
                  </span>
                </td>
                <td class="delivery">
                  @if (read.redeliverUrl; as url) {
                    <a
                      appLink
                      [href]="url"
                      target="_blank"
                      [attr.rel]="'noopener noreferrer'"
                      [attr.aria-label]="deliveryLabel(d.id)"
                      ><span class="mono">{{ d.id }}</span
                      ><app-icon name="external" [size]="12"
                    /></a>
                  } @else {
                    <span class="mono">{{ d.id }}</span>
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
        @if (!older() && read.deliveries.length > first) {
          <button
            type="button"
            class="older"
            appButton="ghost"
            size="sm"
            (click)="showOlder()"
            i18n
          >
            Show older deliveries
          </button>
        }
      </div>
      @if (read.redeliverUrl; as url) {
        <p class="hint">
          <span i18n>To send a delivery again, open it on GitHub and choose Redeliver.</span>&ngsp;
          <a appLink [href]="url" target="_blank" [attr.rel]="'noopener noreferrer'"
            ><ng-container i18n>Recent deliveries on GitHub</ng-container
            ><app-icon name="external" [size]="12"
          /></a>
        </p>
      }
    } @else if (read) {
      <div class="wl-card says">
        @if (read.state === 'ok') {
          <p class="quiet" i18n>GitHub has sent nothing to wilco yet.</p>
        } @else {
          <p class="sentence" [class.bad]="read.state === 'refused'">
            @if (read.state === 'refused') {
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
                [attr.data-dial]="'off'"
              >
                <circle class="fill" cx="7" cy="7" r="6.2"></circle>
                <path class="mark" d="M4.2 7h5.6" stroke-width="1.8" stroke-linecap="round"></path>
              </svg>
              <span
                ><ng-container i18n
                  ><b>GitHub refused wilco’s app,</b> so its deliveries cannot be shown. The app may
                  have been removed on GitHub, or its key changed.</ng-container
                >
                @if (heard(); as ago) {
                  &ngsp;<ng-container i18n>Last heard from GitHub {{ ago }}.</ng-container>
                }
              </span>
            } @else {
              <svg
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
                [attr.data-dial]="'risk'"
              >
                <circle class="ring" cx="7" cy="7" r="5.4" stroke-width="1.5"></circle>
                <path class="fill" d="M3.4 7a3.6 3.6 0 0 0 7.2 0Z"></path>
              </svg>
              <span
                ><ng-container i18n
                  ><b>GitHub did not answer,</b> so its deliveries cannot be shown
                  now.</ng-container
                >
                @if (heard(); as ago) {
                  &ngsp;<ng-container i18n>Last heard from GitHub {{ ago }}.</ng-container>
                }
              </span>
            }
          </p>
          <ng-container [ngTemplateOutlet]="again" />
        }
      </div>
    } @else if (read === undefined) {
      <p class="wait" role="status" i18n>Reading GitHub’s deliveries…</p>
    } @else {
      <div class="wl-card says">
        <p class="quiet" i18n>The deliveries could not be loaded.</p>
        <ng-container [ngTemplateOutlet]="again" />
      </div>
    }
    <ng-template #again>
      <button
        type="button"
        appButton="line"
        size="sm"
        [busy]="busy()"
        busyLabel="Reading GitHub’s deliveries…"
        i18n-busyLabel
        (click)="retry.emit()"
        i18n
      >
        Try again
      </button>
    </ng-template>
  `,
  styles: `
    :host {
      --dial: 14px;
      /* The first page of deliveries' height under the lead: one-line rows; two-line rows below 600 px (set below). ponytail: measured, not derived; measure again if a row's spacing changes. */
      --first-page: 478px;
      display: block;
      container: deliveries / inline-size;
    }
    h3 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-strong);
    }
    .lead {
      margin: var(--space-4) 0 var(--space-16);
      color: var(--text2);
    }
    .table {
      padding: var(--space-6) var(--space-12) var(--space-8);
    }
    .says {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--space-12);
      padding: var(--space-20) var(--space-24);
    }
    .says p {
      margin: 0;
    }
    .quiet {
      color: var(--text2);
    }
    /* Said at once, in sight once the wait has lasted, as the app's other busy lines. */
    .wait {
      margin: 0;
      color: var(--text2);
      animation: wl-fade-in var(--dur-base) var(--curve-out) var(--delay-busy) both;
    }
    /* Where the page's aside follows the section (Split, under 900 px), the wait keeps the room of the first page of deliveries, the usual answer, so the aside does not drop when they come; a shorter answer lets it rise. Measured: 10 rows, Show older deliveries and the hint. */
    @media (width < 900px) {
      .wait {
        min-block-size: var(--first-page);
      }
    }
    @container sheet (width < 960px) {
      .wait {
        min-block-size: var(--first-page);
      }
    }
    .sentence {
      display: flex;
      align-items: flex-start;
      gap: var(--space-8);
      color: var(--text2);
    }
    .sentence svg {
      margin-block-start: calc((var(--lh-body) - var(--dial)) / 2);
    }
    .sentence b {
      font-weight: var(--fw-semibold);
      color: var(--chip-warn);
    }
    .sentence.bad b {
      color: var(--danger-text);
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
    }
    th {
      padding: var(--space-10) var(--space-12);
      font-size: var(--fs-caption);
      line-height: var(--lh-caption);
      font-weight: var(--fw-semibold);
      color: var(--text3);
      text-align: start;
      white-space: nowrap;
    }
    td {
      padding: var(--space-6) var(--space-12);
      color: var(--text2);
      box-shadow: var(--divider);
    }
    time {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-xs);
      color: var(--text3);
      white-space: nowrap;
    }
    .mono {
      font-family: var(--font-mono);
      font-stretch: var(--stretch-mono);
      font-size: var(--fs-mono-sm);
    }
    .event {
      overflow-wrap: anywhere;
      color: var(--text);
    }
    .re {
      font-size: var(--fs-caption);
      color: var(--text3);
      white-space: nowrap;
    }
    .said {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
      overflow-wrap: anywhere;
    }
    .failed .said {
      color: var(--danger-text);
      font-weight: var(--fw-semibold);
    }
    .delivery a {
      color: var(--text2);
      font-weight: var(--fw-medium);
    }
    .failed .delivery a {
      color: var(--text);
      font-weight: var(--fw-semibold);
    }
    .older {
      margin: var(--space-4) 0 0 var(--space-4);
    }
    .hint {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0 var(--space-8);
      margin: var(--space-12) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    ${DIALS}
    /* Narrow, a row is two lines: when and what GitHub got, then the event and the delivery. The header row is kept for screen readers only. */
    @container deliveries (width < 600px) {
      .wait {
        --first-page: 745px;
      }
      thead {
        position: absolute;
        clip-path: inset(50%);
      }
      table,
      tbody {
        display: block;
      }
      tr {
        display: grid;
        /* GitHub's words may be long ("We couldn't deliver this payload: …"): they wrap within at most half the row. */
        grid-template-columns: minmax(0, 1fr) fit-content(50%);
        gap: var(--space-2) var(--space-12);
        align-items: center;
        padding: var(--space-8) var(--space-4);
        box-shadow: var(--divider);
      }
      tbody tr:first-child {
        box-shadow: none;
      }
      td {
        display: block;
        padding: 0;
        box-shadow: none;
      }
      .got {
        grid-area: 1 / 2;
        justify-self: end;
        text-align: end;
      }
      .event {
        grid-area: 2 / 1;
      }
      .delivery {
        grid-area: 2 / 2;
        justify-self: end;
      }
    }
  `,
})
export class GithubDeliveries {
  readonly health = input.required<HealthRead>();
  readonly lastHeardAt = input.required<string | null>();
  /** Try again is on its way. */
  readonly busy = input(false);
  readonly retry = output();
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly first = FIRST;
  protected readonly said = said;
  protected readonly older = signal(false);

  protected readonly shown = computed(() => {
    const read = this.health();
    const list = read?.deliveries ?? [];
    return this.older() ? list : list.slice(0, FIRST);
  });

  protected readonly heard = computed(() => {
    const at = this.lastHeardAt();
    return at ? relativeTime(new Date(at), this.now(), this.locale) : '';
  });

  protected when(iso: string): string {
    return when(iso, this.now(), this.locale);
  }

  /** GitHub's action words: "ready_for_review" reads "ready for review". */
  protected action(words: string): string {
    return words.replace(/_/g, ' ');
  }

  protected deliveryLabel(id: string): string {
    return $localize`Delivery ${id}:id: on GitHub`;
  }

  /** The button goes with the click: focus moves to the first older delivery's link. */
  protected showOlder(): void {
    this.older.set(true);
    afterNextRender(
      () => this.host.querySelector<HTMLElement>(`tbody tr:nth-child(${FIRST + 1}) a`)?.focus(),
      { injector: this.injector },
    );
  }
}
