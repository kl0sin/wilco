import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { QueueRow } from '@wilco/contracts';
import { mayWork } from '../session/project-role';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { CustomerFace } from '../ui/atoms/customer-face';
import { Face } from '../ui/atoms/face';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { LinkDirective } from '../ui/atoms/link';
import { RequestMark } from '../ui/atoms/request-mark';
import { RequestTime, type RequestTimeWords } from '../ui/atoms/request-time';
import { formatDay } from '../ui/atoms/sprint-meter';
import { DatePipe } from '../ui/format/date';
import { NOW } from '../ui/format/now';
import { paceWords } from '../ui/format/pace';
import {
  VIEWER_ZONE,
  dayWords,
  nearDay,
  requestTimeWords,
  waitWords,
} from '../ui/format/request-time';
import { Page } from '../ui/layout/page';
import { FilterMenu } from '../ui/molecules/filter-menu';
import { FilterPill } from '../ui/molecules/filter-pill';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { NotifyRequests } from './notify-requests';
import { namesWords } from './request-line';
import { RequestsStore } from './requests.store';
import { WholeKeys } from '../ui/atoms/whole-keys';

/**
 * Customer requests (Customer Service design, "The Customer requests queue"; prototype screen 13): the page a team opens in the morning. The header's context is the pace line; the filter line holds the company filter (in the address, `?company=<id>`) and "Notify me about requests". "Waiting for the team" in the API's order (late first, then the soonest due, then the longest waiting) and "The team replied" newest first, each a table of the key, title, company mark, who raised it, who has it and its time. Once the first reply is in, a waiting row shows "Waiting 1 h" beside its due time, the whole sentence its tip and name, and a quiet note under its title; between the two, "Fixed, not out yet": the held requests, with when each goes out (solved-when-shipped design, "The queue"). Solved requests are not here. No count anywhere. With Customer Service off the page is not found.
 */
@Component({
  selector: 'app-requests-page',
  imports: [
    ButtonDirective,
    CustomerFace,
    DatePipe,
    Face,
    FilterMenu,
    FilterPill,
    Icon,
    IssueKey,
    LinkDirective,
    NgTemplateOutlet,
    NotifyRequests,
    Page,
    PageHeader,
    PageState,
    RequestMark,
    WholeKeys,
    RequestTime,
    RouterLink,
  ],
  providers: [RequestsStore],
  template: `
    <app-page>
      @if (store.state() === 'missing') {
        <app-page-state
          kind="missing"
          heading="Customer requests not found"
          i18n-heading
          message="This project does not take customer requests, or you cannot see it."
          i18n-message
        >
          <a action appLink [routerLink]="['/projects', key(), 'issues']" i18n
            >The project’s issues</a
          >
        </app-page-state>
      } @else {
        @let queue = store.queue();
        <app-page-header heading="Customer requests" i18n-heading>
          @if (queue) {
            <span lead>{{ pace() }}</span>
          }
          <div filters class="filters">
            <app-filter-pill
              label="Company"
              i18n-label
              clearLabel="Clear the company filter"
              i18n-clearLabel
              [values]="companyName() ? [companyName()!] : []"
              [menu]="companyMenu.menu()"
              (cleared)="choose(null)"
            />
            <app-filter-menu
              #companyMenu
              label="Company"
              i18n-label
              single
              [options]="companies()"
              [values]="company() ? [company()!] : []"
              (valuesChange)="choose($event[0] ?? null)"
            />
            <app-notify-requests #notify class="notify" [projectKey]="key()" />
          </div>
        </app-page-header>
        @if (notify.nobody()) {
          <!-- Nobody would hear about a new or late request (team review I1): said, with the way to fix it. -->
          <p class="nobody" i18n>
            Nobody hears about new or late requests. Switch on Notify me about requests.
          </p>
        }
        @if (store.state() === 'failed') {
          <app-page-state
            kind="failed"
            message="The requests could not be loaded."
            i18n-message
            (retry)="load()"
          />
        } @else if (!queue) {
          <app-page-state kind="loading" message="Loading the requests…" i18n-message />
        } @else {
          <section aria-labelledby="requests-waiting">
            <!-- Focus comes here after Nothing to answer on the group's last row. -->
            <h2 id="requests-waiting" tabindex="-1" i18n>Waiting for the team</h2>
            @if (queue.waiting.length) {
              <ng-container
                *ngTemplateOutlet="
                  rows;
                  context: {
                    $implicit: queue.waiting,
                    label: 'requests-waiting',
                    head: waitingHead,
                  }
                "
              />
            } @else if (companyName(); as name) {
              <p class="none" i18n>Nothing from {{ name }} waits for the team.</p>
            } @else {
              <p class="none" i18n>Nothing waits for the team.</p>
            }
          </section>
          @if (queue.fixed.length) {
            <!-- Held requests (solved-when-shipped design, "The queue"): Done, their customer told when the fix ships; oldest Done first. -->
            <section aria-labelledby="requests-fixed">
              <h2 id="requests-fixed" i18n>Fixed, not out yet</h2>
              <p class="lead" i18n>
                Done, with a fix not shipped yet. The customer hears it is solved when the fix
                ships.
              </p>
              <ng-container
                *ngTemplateOutlet="
                  rows;
                  context: {
                    $implicit: queue.fixed,
                    label: 'requests-fixed',
                    head: goesOutHead,
                    fixed: true,
                  }
                "
              />
            </section>
          }
          <section aria-labelledby="requests-replied">
            <h2 id="requests-replied" i18n>The team replied</h2>
            @if (queue.replied.length) {
              <ng-container
                *ngTemplateOutlet="
                  rows;
                  context: { $implicit: queue.replied, label: 'requests-replied', head: dueHead }
                "
              />
            } @else {
              <p class="none" i18n>No reply waits for the customer.</p>
            }
          </section>
          <p class="hint" i18n>
            A message after “solved” brings a request back here for a week after it was solved.
            Solved requests leave this list. The issue list’s
            <a appLink [routerLink]="['/projects', key(), 'issues']" [queryParams]="{ customer: 1 }"
              >From customers</a
            >
            finds them.
          </p>
        }
      }
    </app-page>

    <ng-template #rows let-rows let-label="label" let-head="head" let-fixed="fixed">
      <div class="wl-card table">
        <table [attr.aria-labelledby]="label">
          <colgroup>
            <col class="w-key" />
            <col class="w-title" />
            <col class="w-company" />
            <col class="w-who" />
            <col class="w-who" />
            <col class="w-due" />
          </colgroup>
          <thead>
            <tr>
              <th i18n>Key</th>
              <th i18n>Title</th>
              <th i18n>Company</th>
              <th i18n>Raised by</th>
              <th i18n>Has it</th>
              <th class="due">{{ head }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of asRows(rows); track row.key) {
              <tr>
                <td class="key"><app-issue-key [key]="row.key" size="sm" /></td>
                <td class="title">
                  <a #link class="row-link" [routerLink]="['/issues', row.key]">{{ row.title }}</a>
                  @if (noteOf(row); as note) {
                    <span class="note">
                      @if (row.note?.kind === 'follows') {
                        <app-icon name="link" [size]="12" />
                      }
                      <app-whole-keys [text]="note"
                    /></span>
                  }
                </td>
                <td class="company"><app-request-mark [mark]="row.company.mark" /></td>
                <td>
                  @if (row.requester; as person) {
                    <!-- Without the column heads (below 1100 px) each name says what it is, so who raised it and who has it read apart (team review minor 10). -->
                    <span class="label" i18n>Raised by</span>
                    <span class="who"
                      ><app-customer-face [name]="person.name" [size]="20" />{{ person.name }}</span
                    >
                  }
                </td>
                <td>
                  @if (row.assignee; as person) {
                    <span class="label" i18n>Has it</span>
                    <span class="who"
                      ><app-face [person]="person" [size]="20" decorative />{{ person.name }}</span
                    >
                  } @else {
                    <span class="quiet" i18n>Nobody has it</span>
                  }
                </td>
                <td class="due">
                  @let time = timeOf(row);
                  @let wait = waitOf(row);
                  @if (fixed) {
                    @if (goesOutOf(row); as goes) {
                      <app-request-time
                        class="goes"
                        [time]="{ text: goes, short: null, tone: 'plain' }"
                      />
                    }
                  } @else if (time || wait) {
                    <span class="times">
                      @if (wait) {
                        <app-request-time
                          class="wait"
                          role="img"
                          [attr.aria-label]="wait.text"
                          [attr.title]="wait.text"
                          [time]="{ text: wait.lead, short: null, tone: 'plain' }"
                          (click)="link.click()"
                        />
                      }
                      @if (time) {
                        <app-request-time [time]="time" />
                      }
                      @if (row.done && mayWork()) {
                        <!-- A done request whose customer wrote after Done (solved-when-shipped design, decision 3): ends the wait with no mail, over the row's link. -->
                        <button
                          type="button"
                          class="settle"
                          appButton="line"
                          size="sm"
                          (click)="settle(row.key, $index)"
                          i18n
                        >
                          Nothing to answer
                        </button>
                      }
                    </span>
                  } @else {
                    <span class="quiet" i18n
                      >Replied {{ row.lastActivityAt | date: 'EEE d MMM' }}</span
                    >
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      --key-width: 7.5rem;
      /* Two chips side by side: "Waiting 3 days" and "Solve by Wed 23 Dec". */
      --due-width: 20rem;
      display: block;
    }
    .filters {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-12);
      inline-size: 100%;
    }
    .notify {
      margin-inline-start: auto;
    }
    section + section {
      margin-block-start: var(--space-32);
    }
    .lead {
      margin: calc(-1 * var(--space-6)) 0 var(--space-12);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    h2 {
      margin: 0 0 var(--space-12);
      font-size: var(--fs-emphasis);
      line-height: var(--lh-emphasis);
      font-weight: var(--fw-strong);
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .w-key {
      inline-size: var(--key-width);
    }
    .w-company,
    .w-who {
      inline-size: 11%;
    }
    .w-due {
      inline-size: var(--due-width);
    }
    th {
      block-size: var(--control-xl);
      padding: 0 var(--space-12);
      box-shadow: var(--divider-below);
      text-align: start;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      font-weight: var(--fw-semibold);
      color: var(--text3);
    }
    th:first-child,
    td:first-child {
      padding-inline-start: var(--space-20);
    }
    th:last-child,
    td:last-child {
      padding-inline-end: var(--space-20);
    }
    td {
      padding: var(--space-14) var(--space-12);
      vertical-align: middle;
      overflow-wrap: anywhere;
    }
    .due {
      text-align: end;
    }
    /* "Goes out with …" names releases and projects people typed: it wraps whole words, and a long release name (no spaces) anywhere, rather than run past the cell. */
    app-request-time.goes {
      padding-block: var(--space-4);
      white-space: normal;
      overflow-wrap: anywhere;
      text-align: start;
    }
    tbody tr {
      position: relative;
    }
    tbody tr + tr td {
      box-shadow: var(--divider);
    }
    @media (hover: hover) {
      tbody tr:hover {
        background: var(--hover-veil);
      }
    }
    .title a {
      color: var(--text);
      text-decoration: none;
    }
    /* A follow-up's note: one quiet line under the title (the row stays one link). */
    .note {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      margin-block-start: var(--space-2);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .note app-icon {
      flex: none;
      color: var(--text3);
    }
    .times {
      display: inline-flex;
      flex-wrap: wrap;
      justify-content: end;
      gap: var(--space-6);
    }
    /* The waiting chip in ink, as the request page bolds it; over the row's link so its tip shows on hover, and a click on it opens the row's request (review I2). On touch the tip never shows: the request it opens says the same sentence on its targets line. */
    .wait {
      position: relative;
      z-index: var(--z-content);
      cursor: pointer;
      color: var(--text);
    }
    .settle {
      position: relative;
      z-index: var(--z-content);
    }
    /* The whole row takes the click and the focus ring; the title is the link's only words. */
    .row-link::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    .row-link:focus-visible {
      outline: none;
    }
    tbody tr:has(.row-link:focus-visible) {
      outline: var(--focus-ring);
      outline-offset: var(--focus-offset-inset);
    }
    /* A company with no short name shows its whole name: it wraps in its column, never over the next. */
    .company app-request-mark {
      max-inline-size: 100%;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .who {
      display: inline-flex;
      align-items: center;
      gap: var(--space-6);
    }
    .quiet,
    .none {
      color: var(--text2);
    }
    .none {
      margin: 0;
    }
    .nobody {
      margin: 0 0 var(--space-16);
      color: var(--text2);
    }
    .hint {
      margin: var(--space-32) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .label {
      display: none;
    }
    /* Below 1100 px of sheet, where the other columns would leave a title a word or two a line, each request is a block: key and title, then the company, who raised it, who has it and its time on one wrapping line. */
    @container sheet (width < 1100px) {
      thead,
      colgroup {
        display: none;
      }
      table,
      tbody,
      tr {
        display: block;
      }
      tr {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-6) var(--space-12);
        padding: var(--space-14) var(--space-20);
      }
      tbody tr + tr {
        box-shadow: var(--divider);
      }
      tbody tr + tr td {
        box-shadow: none;
      }
      td,
      th:first-child,
      td:first-child,
      td:last-child {
        padding: 0;
      }
      td.title {
        flex: 1 1 100%;
        order: -1;
      }
      td.key {
        order: -2;
      }
      td.due {
        margin-inline-start: auto;
        text-align: start;
      }
      .times {
        justify-content: start;
      }
      td:has(> .label) {
        display: inline-flex;
        align-items: center;
        gap: var(--space-6);
      }
      .label {
        display: inline;
        color: var(--text3);
      }
    }
  `,
})
export class RequestsPage {
  protected readonly store = inject(RequestsStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly key = computed(() => this.params().get('key') ?? '');
  /** The company the address filters by, or null for every company. */
  protected readonly company = computed(() => this.query().get('company'));
  protected readonly companies = computed(() =>
    (this.store.queue()?.companies ?? []).map((company) => ({
      value: company.id,
      label: company.name,
    })),
  );
  protected readonly companyName = computed(() => {
    const id = this.company();
    if (!id) return null;
    return this.store.queue()?.companies.find((company) => company.id === id)?.name ?? null;
  });
  protected readonly pace = computed(() => paceWords(this.store.queue()?.pace ?? null));
  /** Whoever may change the project's issues may say a message needs no answer (the API's rule: update on the issue); a Viewer is never offered it. */
  protected readonly mayWork = computed(() => mayWork(this.store.project()));
  protected readonly waitingHead = $localize`Waiting and due`;
  protected readonly dueHead = $localize`Due`;
  protected readonly goesOutHead = $localize`Goes out`;

  constructor() {
    effect(() => {
      this.key();
      this.company();
      untracked(() => this.load());
    });
  }

  /** Nothing to answer on a waiting row: the toast with Undo, the queue read again, focus on the title of the row that took its place, or the group's heading when it was the last. Refused (someone answered first), said, and read again. */
  protected async settle(key: string, index: number): Promise<void> {
    const refused = await this.store.settle(key);
    await this.store.load(this.key(), this.company());
    if (refused !== null) {
      this.toasts.show(refused.text, refused.tone);
      return;
    }
    this.toasts.show($localize`Nothing to answer on ${key}:key:.`, 'done', undefined, {
      label: $localize`Undo`,
      run: () => void this.unsettle(key),
    });
    afterNextRender(
      () => {
        const links = this.host.querySelectorAll<HTMLElement>(
          'section[aria-labelledby="requests-waiting"] .row-link',
        );
        (links[index] ?? this.host.querySelector<HTMLElement>('#requests-waiting'))?.focus();
      },
      { injector: this.injector },
    );
  }

  /** The toast's Undo: the wait back, the queue read again, focus on the row's title. */
  private async unsettle(key: string): Promise<void> {
    const refused = await this.store.unsettle(key);
    await this.store.load(this.key(), this.company());
    if (refused !== null) {
      this.toasts.show(refused.text, refused.tone);
      return;
    }
    afterNextRender(
      () =>
        [...this.host.querySelectorAll<HTMLElement>('.row-link')]
          .find((link) => link.getAttribute('href') === `/issues/${key}`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected load(): void {
    void this.store.load(this.key(), this.company());
  }

  protected choose(company: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { company },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected asRows(rows: readonly QueueRow[]): readonly QueueRow[] {
    return rows;
  }

  /** How long the customer has waited and since whose message: once the first reply is in, and on a done request whose customer wrote after Done, first reply or not (its clock is gone); none while the clock already says it (no targets) or before the first reply ("Reply due in …" says it). */
  protected waitOf(row: QueueRow): { lead: string; text: string } | null {
    if (!row.waitingSince) return null;
    if (!row.done && (!row.replied || row.clock?.kind === 'waiting')) return null;
    return waitWords(row.waitingSince, row.waitingBy, this.now(), VIEWER_ZONE, this.locale);
  }

  /** The quiet line under the title, as the read chose it (solved-when-shipped design, "The queue"): "Wrote after it was solved: “…”", "Follows DSP-54, solved Tue 15 Dec" ("Follows request 10" when the reader cannot see its project), "Fixed by DSP-55, Done Tue" ("Fixed by work in another project, Done Tue" for what the reader cannot read, "Done Tue" when nothing else blocks it; a blocker open again is never named as the fix, the read leaves it out). */
  protected noteOf(row: QueueRow): string | null {
    const note = row.note;
    if (note === null) return null;
    if (note.kind === 'wrote') {
      const text = note.text;
      if (note.after === 'fixed')
        return $localize`Wrote while its fix is on its way: “${text}:text:”`;
      return note.after === 'closed'
        ? $localize`Wrote after it was closed: “${text}:text:”`
        : $localize`Wrote after it was solved: “${text}:text:”`;
    }
    if (note.kind === 'fixed') {
      const day = nearDay(note.doneAt, this.now(), VIEWER_ZONE, this.locale);
      // What blocks it in a project the reader cannot read is named only as such (settled 4).
      const by = note.hidden ? [...note.by, $localize`work in another project`] : note.by;
      return by.length
        ? $localize`Fixed by ${namesWords(by)}:keys:, Done ${day}:day:`
        : $localize`Done ${day}:day:`;
    }
    if (note.key === null) return $localize`Follows request ${note.number}:number:`;
    return note.solvedAt === null
      ? $localize`Follows ${note.key}:key:`
      : $localize`Follows ${note.key}:key:, solved ${dayWords(note.solvedAt, VIEWER_ZONE, this.locale)}:day:`;
  }

  /** In Fixed, not out yet: "Waits for DSP-55, open again" first, while a blocker open again since its Done holds it (owner, 2026-12-22); else "Goes out with 1.1, Thu 24 Dec" (its target, when it has one), "Goes out with 1.1 and 1.2", "Goes out with Depot floor 2.0", "Goes out with work in another project", "Its fix is on dev" when only an environment holds it. */
  protected goesOutOf(row: QueueRow): string | null {
    const goes = row.goesOut;
    if (!goes) return null;
    if (goes.reopened.length)
      return $localize`Waits for ${namesWords(goes.reopened)}:keys:, open again`;
    const names = goes.releases.map((release) =>
      'hidden' in release
        ? $localize`work in another project`
        : release.project === null
          ? release.name
          : `${release.project} ${release.name}`,
    );
    const [one] = goes.releases;
    if (names.length === 1 && one && !('hidden' in one) && one.target)
      return $localize`Goes out with ${names[0]}:release:, ${formatDay(one.target, this.locale)}:target:`;
    if (names.length) return $localize`Goes out with ${namesWords([...new Set(names)])}:releases:`;
    return goes.environment === null
      ? null
      : $localize`Its fix is on ${goes.environment}:environment:`;
  }

  /** The request's time in the viewer's zone; null for a replied one with nothing due, which says when the team replied instead. */
  protected timeOf(row: QueueRow): RequestTimeWords | null {
    return row.clock ? requestTimeWords(row.clock, this.now(), VIEWER_ZONE, this.locale) : null;
  }
}
