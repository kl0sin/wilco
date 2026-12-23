import {
  Component,
  LOCALE_ID,
  PendingTasks,
  computed,
  effect,
  forwardRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { portalMessageSchema, portalRequestSchema, type PortalRequest } from '@wilco/contracts';
import { trackPending } from '../api/pending';
import {
  FileViewer,
  VIEWER_FILES,
  type ViewerFile,
  type ViewerFiles,
} from '../attachments/file-viewer';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { ProjectTile } from '../ui/atoms/project-tile';
import { formatDay } from '../ui/atoms/sprint-meter';
import { PROSE_STYLES } from '../ui/atoms/prose-styles';
import { calendarDays, lastChange } from '../ui/format/last-change';
import { NOW } from '../ui/format/now';
import { PageState } from '../ui/molecules/page-state';
import {
  MessageEntry,
  PortalFiles,
  portalLook,
  type PortalFileLine,
  type PortalOpen,
} from './message-entry';
import { portalMarkdown } from './portal-markdown';
import { initials } from './portal-marks';
import { PortalClient } from './portal.client';
import { PortalStore } from './portal.store';
import { ProductFacts } from './product-card';
import { ReplyBox } from './reply-box';
import { StateWords, stopped } from './state-words';

/** A request's page (Customer Service design, "The portal"; customer-service prototype screen 4): "Request 14" in the crumb, never a key; the title, the state in words and who opened it when; the conversation oldest first; the reply box while the request is not finished, else "Need more help with this? Raise a new request". Beside it, the product and who sees the request. Read-only in a team member's preview: no box, no Raise a new request. */
@Component({
  selector: 'app-portal-request-page',
  providers: [{ provide: VIEWER_FILES, useExisting: forwardRef(() => PortalRequestPage) }],
  imports: [
    FileViewer,
    Icon,
    LinkDirective,
    MessageEntry,
    PageState,
    PortalFiles,
    ProductFacts,
    ProjectTile,
    ReplyBox,
    RouterLink,
    StateWords,
  ],
  template: `
    @if (request(); as request) {
      @let me = store.me()!;
      <nav class="crumbs" aria-label="Breadcrumb" i18n-aria-label>
        <a appLink tone="crumb" routerLink="/support">{{ back() }}</a>
        <app-icon name="chevron-right" [size]="10" />
        <span [attr.aria-current]="'page'" i18n>Request {{ request.number }}</span>
      </nav>
      <div class="two">
        <div class="main">
          <h1 class="wl-page-title">{{ request.title }}</h1>
          <p class="line">
            <span class="state"><app-state-words [state]="request.state" /></span>
            <span
              >{{ opened() }}
              @if (request.follows !== null) {
                ·
                <a appLink [routerLink]="['/support/requests', request.follows]" i18n
                  >follows request {{ request.follows }}</a
                >
              }
            </span>
          </p>
          <section class="wl-card talk" aria-label="Conversation" i18n-aria-label>
            <ol>
              @for (message of request.messages; track message.id) {
                <li>
                  <app-message-entry
                    [message]="message"
                    [organisation]="me.organisation.name"
                    [company]="me.company.name"
                    [fileUrl]="fileUrl"
                    (open)="show($event)"
                  >
                    @if (uploadsOf(message.id, $first).length) {
                      <app-portal-files
                        [files]="uploadsOf(message.id, $first)"
                        [label]="sendingLabel"
                        (retry)="store.retry(+$event)"
                        (remove)="store.dropUpload(+$event)"
                      />
                    }
                  </app-message-entry>
                </li>
              }
            </ol>
            @if (done()) {
              <div class="foot done">
                @if (late()) {
                  <p class="wl-error" role="alert" i18n>
                    The request was finished before your message went. It was not sent.
                  </p>
                }
                <p class="said">{{ finishedWords() }}</p>
                @if (store.mayWrite()) {
                  <p class="more">
                    <ng-container i18n>Need more help with this?</ng-container>&ngsp;<a
                      appLink
                      [routerLink]="['/support/new']"
                      [queryParams]="{ product: request.project.id, follows: request.number }"
                      i18n
                      >Raise a new request</a
                    >
                  </p>
                }
              </div>
            } @else {
              @if (fixedWords(); as fixed) {
                <p class="on-way">
                  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
                    <circle cx="7" cy="7" r="5.6"></circle>
                    <path d="M4.6 7.1 6.3 8.8 9.5 5.4" class="tick"></path>
                  </svg>
                  <span>{{ fixed }}</span>
                </p>
              } @else if (weekWords(); as week) {
                <p class="on-way week">{{ week }}</p>
              }
              @if (store.mayWrite()) {
                <app-reply-box
                  class="foot"
                  [class.under]="fixedWords() !== null || weekWords() !== null"
                  [say]="say()"
                  [busy]="sending()"
                  [refusal]="refusal()"
                  [keep]="keep()"
                  [maxBytes]="store.maxBytes()"
                  (sent)="reply($event)"
                />
              } @else if (until() !== null) {
                <!-- View as customer: the week's words, without the box (design "The portal (Lena P.)"). -->
                <p class="foot more" [class.under]="weekWords() !== null">{{ say() }}</p>
              }
            }
          </section>
        </div>
        <aside>
          <section class="wl-card side" aria-labelledby="portal-product">
            <div class="name">
              <app-project-tile [project]="tile()" [size]="28" />
              <h2 id="portal-product">{{ request.project.name }}</h2>
            </div>
            @if (product(); as product) {
              @if (product.info.trim() && prose()) {
                <div class="prose info" [innerHTML]="info()"></div>
              }
              <app-product-facts [product]="product" />
            }
          </section>
          <section class="wl-card side" aria-labelledby="portal-who">
            <h2 id="portal-who" i18n>Who sees this</h2>
            <p class="names">
              @if (store.alone()) {
                <ng-container i18n>Only you and {{ me.organisation.name }}.</ng-container>
              } @else {
                <!-- The organisation first, so the people's list keeps the sentence's only "and" (design review minor 7). -->
                <ng-container i18n
                  >{{ me.organisation.name }} and everyone at {{ me.company.name }}:
                  <b>{{ stopped(store.people()) }}</b></ng-container
                >
              }
            </p>
          </section>
        </aside>
      </div>
      <app-file-viewer />
    } @else if (state() === 'missing') {
      <app-page-state
        kind="missing"
        heading="Request not found"
        i18n-heading
        message="There is no request with this number, or it is no longer yours to see."
        i18n-message
      >
        <a action appLink routerLink="/support" i18n>All requests</a>
      </app-page-state>
    } @else if (state() === 'failed') {
      <app-page-state
        kind="failed"
        heading="Request"
        i18n-heading
        message="The request could not be loaded."
        i18n-message
        (retry)="load()"
      />
    } @else {
      <app-page-state
        kind="loading"
        heading="Request"
        i18n-heading
        message="Loading the request…"
        i18n-message
      />
    }
  `,
  styles: `
    :host {
      --page-title-size: var(--fs-display-reading);
      --page-title-line: var(--lh-display-reading);
      display: block;
    }
    /* On a phone the section size, as every reading page takes there (app-page) and the prototype draws it: a long title leaves the conversation in the first screen. */
    @media (width < 640px) {
      :host {
        --page-title-size: var(--fs-display-section);
        --page-title-line: var(--lh-display-section);
      }
    }
    .crumbs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6);
      margin-block-end: var(--space-16);
      font-size: var(--fs-small);
      color: var(--text2);
    }
    [aria-current] {
      color: var(--text);
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
      gap: var(--space-32);
      align-items: start;
    }
    .main {
      min-inline-size: 0;
    }
    h1 {
      margin-block-end: var(--space-12);
      text-wrap: balance;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-16);
      margin: 0 0 var(--space-28);
      color: var(--text2);
    }
    .state {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-md);
      padding: 0 var(--space-14) 0 var(--space-12);
      border-radius: var(--radius-pill);
      box-shadow: var(--ring-control);
      font-weight: var(--fw-semibold);
      color: var(--text);
    }
    ol {
      margin: 0;
      padding: 0 var(--space-28);
      list-style: none;
    }
    li {
      padding-block: var(--space-24);
    }
    li + li {
      box-shadow: var(--divider);
    }
    .foot {
      display: flex;
      flex-direction: column;
      gap: var(--space-12);
      padding: var(--space-24) var(--space-28) var(--space-28);
      box-shadow: var(--divider);
    }
    .done {
      gap: var(--space-6);
    }
    .said {
      margin: 0;
      font-weight: var(--fw-semibold);
    }
    .more {
      margin: 0;
      color: var(--text2);
    }
    /* While its fix is on its way (solved-when-shipped design; cs-loops prototype option B): one bold sentence with the fixed glyph over the reply box, which then has no divider of its own. */
    .on-way {
      display: flex;
      gap: var(--space-8);
      margin: 0;
      padding: var(--space-20) var(--space-28) 0;
      box-shadow: var(--divider);
      font-weight: var(--fw-semibold);
      line-height: var(--lh-long);
    }
    .on-way:last-child {
      padding-block-end: var(--space-28);
    }
    .foot.more {
      margin: 0;
    }
    .on-way svg {
      flex: none;
      block-size: 1lh;
      fill: none;
      stroke: var(--st-done);
      stroke-width: 1.5;
    }
    .on-way .tick {
      stroke-width: 1.6;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .foot.under {
      box-shadow: none;
      padding-block-start: var(--space-16);
    }
    aside {
      display: flex;
      flex-direction: column;
      gap: var(--space-20);
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--space-14);
      padding: var(--space-24);
    }
    .side h2 {
      margin: 0;
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      font-weight: var(--fw-strong);
    }
    .name {
      display: flex;
      align-items: center;
      gap: var(--space-12);
    }
    .info {
      color: var(--text2);
    }
    .names {
      margin: 0;
      font-size: var(--fs-small);
      color: var(--text2);
    }
    .names b {
      font-weight: var(--fw-medium);
      color: var(--text);
    }
    @container sheet (width < 1000px) {
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (width < 640px) {
      ol {
        padding-inline: var(--space-16);
      }
      .foot {
        padding: var(--space-20) var(--space-16);
      }
      .on-way {
        padding-inline: var(--space-16);
      }
    }
  `,
})
export class PortalRequestPage implements ViewerFiles {
  protected readonly store = inject(PortalStore);
  private readonly client = inject(PortalClient);
  private readonly tasks = inject(PendingTasks);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  protected readonly prose = inject(PROSE_STYLES)();
  /** The route's `:number`. */
  protected readonly number = toSignal(
    inject(ActivatedRoute).paramMap.pipe(map((params) => params.get('number') ?? '')),
    { initialValue: '' },
  );
  protected readonly request = signal<PortalRequest | null>(null);
  protected readonly state = signal<'loading' | 'missing' | 'failed'>('loading');
  protected readonly sending = signal(false);
  protected readonly refusal = signal<string | null>(null);
  /** The request was finished while the customer wrote. */
  protected readonly late = signal(false);
  protected readonly sendingLabel = $localize`Files on their way`;
  protected readonly stopped = stopped;
  private readonly box = viewChild(ReplyBox);
  /** The reply's draft: the signed-in customer's, for this request (customer review I1). */
  protected readonly keep = computed(
    () => {
      const person = this.store.preview() === null ? this.store.me()?.person?.id : null;
      const number = this.request()?.number;
      return person && number !== undefined
        ? ([person, `portal-request-${number}`] as const)
        : null;
    },
    { equal: (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1] },
  );
  protected readonly fileUrl = (id: string, part?: 'thumb') => this.client.fileUrl(id, part);
  /** The viewer (the team's, attachments design "The viewer"), fed with the portal's own addresses: no Copy link, no Delete. */
  readonly viewing = signal<{ id: string; opener: HTMLElement | null } | null>(null);
  /** ← → walk the conversation's pictures, PDFs and videos in its order. */
  readonly walk = computed<ViewerFile[]>(() =>
    (this.request()?.messages ?? []).flatMap((message) =>
      message.files
        .map((file) => ({ file, look: portalLook(file.name) }))
        .filter(({ look }) => look !== 'file')
        .map(({ file, look }) => ({
          id: file.id,
          name: file.name,
          look,
          size: file.size,
          uploader: { name: message.by.you ? $localize`You` : message.by.name },
          addedAt: message.at,
        })),
    ),
  );
  readonly path = (id: string) => this.client.fileUrl(id);
  readonly download = (id: string) => this.client.fileUrl(id, 'download');
  /** Finished for its customer and its week to answer over: told it is solved or closed (the stamp, not the state word, which says With the team while a message after Done waits) more than a week ago. */
  protected readonly done = computed(
    () => !!this.request()?.finishedAt && this.request()?.writeUntil === null,
  );
  /** The last day the customer can still write on a finished request, "Thu 31 Dec", as the server names it (the request's zone, never the reader's), with no-break spaces so it never wraps inside itself; null outside the week (solved-when-shipped design, decision 3). */
  protected readonly until = computed(() => {
    const request = this.request();
    return request?.finishedAt && request.writeUntil
      ? formatDay(request.writeUntil, this.locale).replaceAll(' ', '\u00a0')
      : null;
  });
  protected readonly product = computed(
    () => this.store.projects().find((each) => each.id === this.request()?.project.id) ?? null,
  );
  protected readonly info = computed(() => portalMarkdown(this.product()?.info ?? ''));
  protected readonly tile = computed(() => ({
    id: this.request()?.project.id ?? '',
    key: initials(this.request()?.project.name ?? ''),
  }));
  /** The crumb back: Requests, or the product's name where the company has one product. */
  protected readonly back = computed(() =>
    this.store.projects().length === 1 ? this.store.projects()[0]!.name : $localize`Requests`,
  );
  /** "Something is broken · opened by Marek D. on Mon 14 Dec" (the kind first while one names it; "you" for the person's own), "… today at 23:05" or "… yesterday" while it is recent: the page's one way of writing a time, as its messages write theirs (`lastChange`; design review minor 7). */
  protected readonly opened = computed(() => {
    const request = this.request();
    const first = request?.messages[0];
    if (!request || !first) return '';
    const at = new Date(first.at);
    const now = this.now();
    const by = request.raisedByYou ? $localize`you` : request.raisedBy;
    const head = request.kind
      ? $localize`${request.kind}:kind: · opened by ${by}:name:`
      : $localize`Opened by ${by}:name:`;
    const days = calendarDays(at, now);
    const pad = (value: number) => String(value).padStart(2, '0');
    const when =
      days <= 0
        ? $localize`today at ${`${pad(at.getHours())}:${pad(at.getMinutes())}`}:time:`
        : days === 1
          ? $localize`yesterday`
          : $localize`on ${lastChange(at, now, this.locale)}:day:`;
    return `${head} ${when}`;
  });
  /** "Solved today.", "Closed yesterday.", "Solved on Mon 14 Dec.": when it was finished, in the viewer's days. */
  protected readonly finishedWords = computed(() => {
    const request = this.request();
    if (!request) return '';
    const solved = !request.closed;
    const at = request.finishedAt ? new Date(request.finishedAt) : null;
    if (!at) return solved ? $localize`Solved.` : $localize`Closed.`;
    const now = this.now();
    const days = calendarDays(at, now);
    if (days <= 0) return solved ? $localize`Solved today.` : $localize`Closed today.`;
    if (days === 1) return solved ? $localize`Solved yesterday.` : $localize`Closed yesterday.`;
    const day = lastChange(at, now, this.locale);
    return solved ? $localize`Solved on ${day}:day:.` : $localize`Closed on ${day}:day:.`;
  });
  /** "The team fixed it on Tue 22 Dec. It reaches you with the next update. We email you then." ("… update." alone on an install that sends no mail): while its fix is on its way, never which release or when (solved-when-shipped design, "The portal"); null otherwise. */
  protected readonly fixedWords = computed(() => {
    const fixedAt = this.request()?.fixedAt;
    if (!fixedAt) return null;
    const at = new Date(fixedAt);
    const now = this.now();
    const days = calendarDays(at, now);
    const fixed =
      days <= 0
        ? $localize`The team fixed it today.`
        : days === 1
          ? $localize`The team fixed it yesterday.`
          : $localize`The team fixed it on ${lastChange(at, now, this.locale)}:day:.`;
    // No email promised on an install that sends none (CS D2 review, I1).
    return `${fixed} ${
      this.store.mail()
        ? $localize`It reaches you with the next update. We email you then.`
        : $localize`It reaches you with the next update.`
    }`;
  });
  /** Within the week, over the box: "Solved on Mon 14 Dec. The fix came with that day’s update." ("… today’s update" when told today), the update only when a ship told it; none once the customer wrote again, as the prototype's step 4 draws it. */
  protected readonly weekWords = computed(() => {
    const request = this.request();
    if (this.until() === null || !request?.finishedAt || request.state === 'with_team') return null;
    if (!request.withUpdate) return this.finishedWords();
    const days = calendarDays(new Date(request.finishedAt), this.now());
    const update =
      days <= 0
        ? $localize`The fix came with today’s update.`
        : days === 1
          ? $localize`The fix came with yesterday’s update.`
          : $localize`The fix came with that day’s update.`;
    return `${this.finishedWords()} ${update}`;
  });
  /** Where the request stands, over the box: who of the team replied, or that the team has the last message, "your" only when the reader wrote it (customer review M5); within the week after it was finished, until when the customer can write. */
  protected readonly say = computed(() => {
    const messages = this.request()?.messages ?? [];
    const lastTeam = [...messages].reverse().find((message) => message.by.team);
    const state = this.request()?.state;
    const until = this.until();
    if (until !== null) {
      const last = messages.at(-1);
      if (state === 'with_team')
        return !last || last.by.you || last.by.team
          ? $localize`The team has your message. You can write here until ${until}:day:.`
          : $localize`The team has ${last.by.name}:name:’s message. You can write here until ${until}:day:.`;
      return this.request()?.closed
        ? $localize`Questions about it? Tell us here until ${until}:day:.`
        : $localize`Still something wrong? Tell us here until ${until}:day:. The team gets it back.`;
    }
    if ((state === 'team_replied' || state === 'fixed') && lastTeam)
      return $localize`${lastTeam.by.name}:name: replied. Write here if you need anything else.`;
    const last = messages.at(-1);
    return !last || last.by.you || last.by.team
      ? $localize`The team has your last message. Add anything that helps.`
      : $localize`The team has ${last.by.name}:name:’s last message. Add anything that helps.`;
  });

  constructor() {
    effect(() => {
      this.number();
      this.store.filesSent();
      untracked(() => void this.load());
    });
  }

  protected show({ id, opener }: PortalOpen): void {
    this.viewing.set({ id, opener });
  }

  /** The files on their way to a message: those named for it, and for the first message those named for the request itself. */
  protected uploadsOf(message: string, first: boolean): PortalFileLine[] {
    const number = this.request()?.number;
    return this.store
      .uploads()
      .filter(
        (each) =>
          each.number === number && (each.message === message || (first && each.message === null)),
      )
      .map((each) => ({
        key: String(each.key),
        name: each.file.name,
        size: each.file.size,
        href: null,
        progress: each.state === 'failed' ? null : each.progress,
        problem: each.reason,
        again: each.again,
        removable: each.state === 'failed',
      }));
  }

  protected load(): Promise<void> {
    const number = this.number();
    if (!/^\d{1,9}$/.test(number)) {
      this.state.set('missing');
      return Promise.resolve();
    }
    if (this.request() === null) this.state.set('loading');
    return trackPending(this.tasks, async () => {
      const answer = await this.client.get(`/requests/${number}`, portalRequestSchema);
      if (number !== this.number()) return;
      if (answer.ok) this.request.set(answer.data);
      else if (this.request() === null)
        this.state.set(answer.status === 404 ? 'missing' : 'failed');
    });
  }

  protected async reply({ text, files }: { text: string; files: File[] }): Promise<void> {
    const request = this.request();
    if (!request || this.sending()) return;
    this.sending.set(true);
    this.refusal.set(null);
    const answer = await trackPending(this.tasks, () =>
      this.client.post(`/requests/${request.number}/replies`, { text }, portalMessageSchema),
    );
    this.sending.set(false);
    if (answer.ok) {
      this.box()?.clear();
      this.store.upload(request.number, files, answer.data.id);
      await this.load();
      void this.store.refresh();
      return;
    }
    if (answer.error.code === 'request_solved') {
      this.late.set(true);
      await this.load();
      return;
    }
    this.refusal.set($localize`Your message could not be sent. Try again.`);
  }
}
