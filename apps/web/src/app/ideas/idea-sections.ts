import {
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
} from '@angular/core';
import {
  type BoardField,
  type CustomValue,
  type FieldRole,
  type IdeaState,
  type Issue,
} from '@wilco/contracts';
import { Lexer, type Token } from 'marked';
import { ButtonDirective } from '../ui/atoms/button';
import { Face } from '../ui/atoms/face';
import { Health, type HealthMark } from '../ui/atoms/health';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { NOW } from '../ui/format/now';
import { PageState } from '../ui/molecules/page-state';
import { dayWords, updateWords } from './idea-words';
import { ID_PREFIX } from '../issues/id-prefix';
import { DeliveredBy } from './delivered-by';
import { IdeaPageState } from './idea-page-state';

export { IdeaPageState };
import { HEALTH_WORDS, UpdateStream } from './update-stream';

/** One row of an idea's Details, in the design's order by role (ideas design, "The web: the idea's page", Details). The issue page's rail draws them; a field row names a field the project shows. */
export type IdeaRailRow =
  | 'health'
  | 'stage'
  | 'owner'
  | 'raised'
  | 'key'
  | { field: string; readOnly: boolean; scale?: boolean; shared?: boolean };

/** What the idea's part tells the issue page once it is read: the kicker after the stage, the description after its pitch ("Why it matters, and for whom"), Details' rows in their groups. Until `ready` the page keeps the body and the rail out of sight, so nothing moves when they come. */
export interface IdeaParts {
  ready: boolean;
  kicker: string | null;
  why: string;
  rail: IdeaRailRow[][];
  /** How many of those groups stand in the left column when Details is two columns (a sheet 640 to 960 wide): who and what; the plan, the dates and Key stand on the right. */
  railLeft: number;
  /** "Post an update…" in the command menu: the caret in the composer; null when this person may not post one. */
  compose: (() => void) | null;
  /** A move saved on the page, before its panel closes: the idea's state read again, so the panel's close and the done form are one change. */
  settle: (issue: Issue) => Promise<void>;
}

/** The description split at its first top-level block (ideas design, "The idea's own fields"): the pitch, that block's text with its marks dropped when it is a paragraph ('' otherwise), and the Markdown after it. Read with the lexer the description is drawn with. */
export function splitPitch(description: string): { pitch: string; why: string } {
  const tokens = Lexer.lex(description);
  const at = tokens.findIndex((token) => token.type !== 'space');
  const first = tokens[at];
  if (first?.type !== 'paragraph') return { pitch: '', why: description.trim() };
  const used = tokens.slice(0, at + 1).reduce((sum, token) => sum + token.raw.length, 0);
  const plain = (list: readonly Token[]): string =>
    list
      .map((token) =>
        'tokens' in token && token.tokens ? plain(token.tokens) : 'text' in token ? token.text : '',
      )
      .join('');
  return {
    pitch: plain(first.tokens ?? [])
      .replace(/\s+/g, ' ')
      .trim(),
    why: description.slice(used).trim(),
  };
}

/** Details' role groups, hairline to hairline, Health, Stage, Owner and Raised by in their places; Key closes. */
const ROLE_GROUPS: readonly (readonly (FieldRole | 'health' | 'stage' | 'owner' | 'raised')[])[] = [
  ['health', 'stage', 'horizon', 'owner', 'raised'],
  ['impact', 'effort', 'category', 'confidence'],
  ['goal', 'area', 'segments', 'customers'],
  ['start', 'target'],
];

const empty = (value: CustomValue | null | undefined) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

/** "By the end of January, in two months" (the prototype's target words): early, mid or by the end of the month, and how far off it is, in weeks up to eight, then months up to six. */
export function targetWords(day: string, now: Date, locale = 'en-US'): string {
  const [year, month, date] = day.split('-').map(Number);
  if (!year || !month || !date) return '';
  const target = new Date(year, month - 1, date);
  const name = new Intl.DateTimeFormat(locale, { month: 'long' }).format(target);
  const part =
    date <= 10
      ? $localize`Early in ${name}:month:`
      : date <= 20
        ? $localize`Mid ${name}:month:`
        : $localize`By the end of ${name}:month:`;
  const weeks = Math.round((target.getTime() - now.getTime()) / (7 * 864e5));
  const months = Math.round(weeks / 4.3);
  const away =
    weeks < 0
      ? null
      : weeks <= 1
        ? $localize`next week`
        : weeks < 9
          ? IN_WEEKS[weeks - 2]?.()
          : months <= 6
            ? (IN_MONTHS[months - 2]?.() ?? $localize`in a month`)
            : null;
  return away ? `${part}, ${away}` : part;
}
const IN_WEEKS = [
  () => $localize`in two weeks`,
  () => $localize`in three weeks`,
  () => $localize`in four weeks`,
  () => $localize`in five weeks`,
  () => $localize`in six weeks`,
  () => $localize`in seven weeks`,
  () => $localize`in eight weeks`,
];
const IN_MONTHS = [
  () => $localize`in two months`,
  () => $localize`in three months`,
  () => $localize`in four months`,
  () => $localize`in five months`,
  () => $localize`in six months`,
];

/** The share's words on the page (ideas design, "The share"). */
function shareWords(share: IdeaState['delivery']): string {
  if (share.empty || (share.done === 0 && share.inProgress === 0)) return $localize`Not started`;
  if (share.done === 100) return $localize`Delivered`;
  return share.done === 0 ? $localize`Started` : $localize`${share.done}:percent:% done`;
}

/**
 * The idea's own part of its header (ideas design, "The web: the idea's page", Header; plan task 4.1), loaded with `@defer` only on an idea's page, in one chunk with the rest of the idea's sections; its host class is the chunk's marker for `scripts/initial-bundle.mjs`. Under the title: the pitch at 17.5/28; "Raised by … for parcel carriers." when nothing follows the pitch; a hairline and the share as the epic page draws it, with "20% in progress · from 27% a week ago · by the end of January, in two months" under it, or "Not in delivery yet…"; then the latest update signed (a Shipped idea's note with its mark), or "No update yet."; a Not doing idea's reason signed instead; the not-on-board line for a reader. It reads the idea and the board, and tells the page the kicker, the description after the pitch and Details' rows (`parts`).
 */
@Component({
  selector: 'app-idea-head',
  imports: [ButtonDirective, Face, Health, PageState],
  host: { class: 'wl-idea-sections', '[class.shown]': 'ready()' },
  template: `
    @if (ready()) {
      @if (split().pitch; as pitch) {
        <p class="pitch">{{ pitch }}</p>
      }
      @if (raised(); as line) {
        <p class="raised">{{ line }}</p>
      }
      @if (unread()) {
        <!-- A move saved and its state not read again: the page's ordinary failed state for the idea's part, never the old stage's form. -->
        <app-page-state
          class="unread"
          kind="failed"
          message="The idea could not be read."
          i18n-message
          [busy]="retry.busy()"
          (retry)="tryAgain()"
        />
      }
      @if (share(); as shown) {
        <div class="share-block">
          <span class="share" role="img" [attr.aria-label]="shown.label">
            <span
              class="bar"
              aria-hidden="true"
              [style.--done]="shown.done / 100"
              [style.--moving]="shown.moving / 100"
              ><i class="done"></i><i class="moving"></i
            ></span>
            <span class="percent" aria-hidden="true">{{ shown.words }}</span>
          </span>
          @if (shown.line.length) {
            <p class="share-line">
              @for (bit of shown.line; track bit.text; let last = $last) {
                <span [attr.title]="bit.title">{{ bit.text }}</span>
                @if (!last) {
                  <span aria-hidden="true">&ngsp;·&ngsp;</span>
                }
              }
            </p>
          }
        </div>
      } @else if (notYet()) {
        <p class="not-yet" i18n>
          Not in delivery yet: someone on the board attaches the work that builds it.
        </p>
      }
      @if (latest(); as line) {
        <div class="now">
          @if (line.mark) {
            <app-health [health]="line.mark" />
          }
          @if (line.signer; as signer) {
            <span class="signature">
              <app-face [person]="signer.person" [size]="16" decorative />
              <span class="who">{{ signer.person.name }}</span>
              <span class="day">{{ signer.day }}</span>
              @if (signer.edited) {
                <span i18n>edited</span>
              }
            </span>
          }
          @if (line.say; as say) {
            <p class="say" [class.bare]="say.bare" [class.alone]="!line.signer">{{ say.text }}</p>
          }
          @if (mayPost()) {
            <button
              type="button"
              class="post"
              appButton="ghost"
              size="sm"
              (click)="page.focusComposer()"
            >
              @if (line.signer) {
                <ng-container i18n>Post an update</ng-container>
              } @else {
                <ng-container i18n>Post the first update</ng-container>
              }
            </button>
          }
        </div>
      } @else if (reason(); as line) {
        <div class="reason">
          <span class="signature">
            <app-face [person]="line.person" [size]="16" decorative />
            <span class="who">{{ line.person.name }}</span>
            <span class="day">{{ line.day }}</span>
          </span>
          @if (line.note) {
            <p class="say">{{ line.note }}</p>
          }
        </div>
      }
      @if (reader()) {
        <p class="reader" i18n>
          You can read everything here; anyone on the board can add you to change it.
        </p>
      }
    }
  `,
  styles: `
    /* The prototype's idea header (.ipitch, .shareb, .nowl): the pitch 12 under the title, the share 22 under the pitch over a hairline 18 above it, the latest update 16 under it. The share is the epic page's part at its size. */
    :host {
      --pitch-size: calc(var(--fs-lead) + var(--space-6) / 4);
      --pitch-line: calc(var(--lh-lead) + var(--space-4));
      --quiet-size: calc((var(--fs-small) + var(--fs-body)) / 2);
      --sign-size: calc((var(--fs-caption) + var(--fs-small)) / 2);
      --share-bar: 220px;
      --share-bar-narrow: 140px;
      --share-line: 4px;
      --say-line: calc(var(--lh-long) + 1px);
      --share-line-height: calc(var(--lh-small) + 1px);
      display: block;
      min-inline-size: 0;
    }
    :host(.shown) {
      animation: wl-fade-in var(--dur-slow) var(--curve-out) both;
    }
    p {
      margin: 0;
    }
    .pitch {
      margin-block-start: var(--space-12);
      max-inline-size: 62ch;
      font-size: var(--pitch-size);
      line-height: var(--pitch-line);
      color: var(--text2);
      text-wrap: pretty;
    }
    .raised {
      margin-block-start: var(--space-10);
      font-size: var(--quiet-size);
      color: var(--text3);
    }
    /* The failed state takes the share's place, at its distance under the pitch and over the same hairline. */
    .unread {
      display: block;
      margin-block-start: calc(var(--space-20) + var(--space-2));
      padding-block-start: var(--space-18);
      box-shadow: var(--divider);
    }
    .share-block {
      margin-block-start: calc(var(--space-20) + var(--space-2));
      padding-block-start: var(--space-18);
      box-shadow: var(--divider);
    }
    .share {
      display: inline-flex;
      align-items: center;
      gap: var(--space-8);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .bar {
      position: relative;
      inline-size: var(--share-bar);
      block-size: var(--share-line);
      border-radius: var(--share-line);
      background: var(--strip-track);
      overflow: hidden;
    }
    .bar i {
      position: absolute;
      inset: 0;
      transform-origin: left;
      transition: transform var(--dur-slow) var(--curve-move);
    }
    .done {
      background: var(--st-done);
      transform: scaleX(var(--done));
    }
    .moving {
      background: var(--st-progress);
      transform: translateX(calc(var(--done) * 100%)) scaleX(var(--moving));
    }
    .share-line {
      margin-block-start: var(--space-6);
      font-size: var(--fs-small);
      line-height: var(--share-line-height);
      color: var(--text2);
    }
    .not-yet {
      margin-block-start: var(--space-14);
      font-size: var(--quiet-size);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .now,
    .reason {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-6) var(--space-16);
      margin-block-start: var(--space-16);
      font-size: var(--fs-body);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    .signature {
      display: inline-flex;
      align-items: center;
      gap: calc(var(--space-14) / 2);
      font-size: var(--sign-size);
      line-height: var(--lh-small);
      white-space: nowrap;
    }
    .who {
      font-weight: var(--fw-ui);
      color: var(--text2);
    }
    .say {
      flex-basis: 100%;
      max-inline-size: 64ch;
      font-size: var(--fs-emphasis);
      line-height: var(--say-line);
      color: var(--text2);
      text-wrap: pretty;
      white-space: pre-line;
    }
    .say.bare {
      color: var(--text3);
    }
    /* "Post an update" ends the signed line, the sentence under both; "No update yet." stays on the line with "Post the first update". */
    .now .say {
      order: 2;
    }
    .now .say.alone {
      flex-basis: auto;
      order: 0;
    }
    /* The prototype's .postlink: 12.5 px at 550 in --text3, 2/6 in, so the line keeps its height. */
    .post {
      order: 1;
      block-size: auto;
      min-block-size: 0;
      margin-inline-start: auto;
      padding: var(--space-2) var(--space-6);
      border-radius: var(--radius-sm);
      font-size: var(--sign-size);
      font-weight: var(--fw-ui);
      line-height: var(--lh-caption);
      color: var(--text3);
    }
    .reader {
      margin-block-start: var(--space-16);
      font-size: var(--fs-small);
      line-height: var(--lh-body);
      color: var(--text3);
    }
    @media (width < 640px) {
      :host {
        --pitch-size: var(--fs-lead);
        --pitch-line: calc(var(--lh-lead) + 1px);
        --share-bar: var(--share-bar-narrow);
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      :host {
        --pitch-size: var(--fs-lead);
        --pitch-line: calc(var(--lh-lead) + 1px);
        --share-bar: var(--share-bar-narrow);
      }
    }
  `,
})
export class IdeaHead {
  readonly issue = input.required<Issue>();
  /** On the board (the page's `canUpdate()`, the one source for every part of the idea's page): no empty field, nothing to post, otherwise. */
  readonly onBoard = input(false);
  /** The not-on-board line: a person who may not change a live idea on a live board (an archived board and a deleted idea say so in the page's banners). */
  readonly reader = input(false);
  readonly parts = output<IdeaParts>();
  protected readonly page = inject(IdeaPageState);
  private readonly now = inject(NOW);
  private readonly locale = inject(LOCALE_ID);
  private readonly key = computed(() => this.issue().key);
  private readonly state = computed(() => this.page.stateOf(this.key()));
  /** The board's fields by role, empty when the board could not be read (Details then keeps the project's order). */
  private readonly roles = computed(() => {
    const byRole = new Map<FieldRole, BoardField>();
    for (const field of this.page.board()?.fields ?? [])
      if (field.role) byRole.set(field.role, field);
    return byRole;
  });
  protected readonly ready = computed(() => this.state() !== undefined);
  /** The state was not read again after a move saved on this page (`IdeaPageState.refresh`). */
  protected readonly unread = computed(
    () => this.state() === null && this.page.stageOf(this.key()) !== undefined,
  );
  protected readonly retry = new Retry();
  protected tryAgain(): void {
    void this.retry.again(() => this.page.refresh(this.key()));
  }
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly split = computed(() => splitPitch(this.issue().description));
  /** The stage the state was read with (`IdeaPageState.stageOf`). */
  private readonly stage = computed(() => this.page.stageOf(this.key()) ?? this.issue().status);
  private readonly done = computed(() => this.stage().category === 'done');
  /** On the board, and an idea that takes an update: "Post an update" here, Details' Health and the command menu lead to the composer. */
  protected readonly mayPost = computed(() => this.onBoard() && !this.done());
  /** A done idea in the board's first done status is Shipped; any other done one is Not doing (as the list says it). */
  private readonly shipped = computed(() => {
    const statuses = this.page.board()?.statuses ?? [];
    const first = statuses.find((status) => status.category === 'done');
    return this.done() && (first ? first.id === this.stage().id : true);
  });
  private readonly words = (role: FieldRole): string[] => {
    const field = this.roles().get(role);
    const value = field ? this.issue().customValues[field.id] : undefined;
    if (!field || empty(value)) return [];
    const ids = Array.isArray(value) ? value : [value];
    return ids.map(
      (each) => field.options.find((option) => option.id === each)?.label ?? String(each),
    );
  };
  protected readonly raised = computed(() => {
    if (this.split().why) return null;
    const name = this.issue().reporter.name;
    const segments = this.words('segments')
      .map((word) => word.toLowerCase())
      .join($localize` and `);
    const line = segments
      ? $localize`Raised by ${name}:name: for ${segments}:segments:.`
      : $localize`Raised by ${name}:name:.`;
    // "Anna K." ends the sentence itself.
    return line.replace(/\.\.$/, '.');
  });
  protected readonly share = computed(() => {
    const delivery = this.state()?.delivery;
    if (!delivery?.attached) return null;
    const moving = delivery.done < 100 ? delivery.inProgress : 0;
    const line: { text: string; title: string | null }[] = [];
    if (moving) line.push({ text: $localize`${moving}:percent:% in progress`, title: null });
    if (delivery.doneWeekAgo > 0 && delivery.doneWeekAgo < delivery.done)
      line.push({
        text: $localize`from ${delivery.doneWeekAgo}:percent:% a week ago`,
        title: $localize`Of the work attached today, ${delivery.doneWeekAgo}:percent:% was done a week ago.`,
      });
    const target = this.words('target')[0];
    if (target) {
      const said = targetWords(target, this.now(), this.locale);
      if (said) line.push({ text: said.charAt(0).toLowerCase() + said.slice(1), title: null });
    }
    return {
      done: delivery.done,
      moving,
      words: shareWords(delivery),
      label: $localize`${delivery.done}:done:% done, ${delivery.inProgress}:inProgress:% in progress`,
      line,
    };
  });
  protected readonly notYet = computed(
    () => !this.done() && this.state()?.delivery.attached === false,
  );
  protected readonly latest = computed(() => {
    const state = this.state();
    if (!state || (this.done() && !this.shipped())) return null;
    const day = (iso: string) => dayWords(iso, this.now(), this.locale);
    if (this.done()) {
      const words = state.doneWords;
      return {
        mark: 'shipped' as HealthMark,
        signer: words && { person: words.by, day: day(words.at), edited: false },
        say: words?.note ? { text: words.note, bare: false } : null,
      };
    }
    const update = state.latestUpdate;
    if (!update)
      return { mark: null, signer: null, say: { text: $localize`No update yet.`, bare: true } };
    return {
      mark: update.health as HealthMark,
      signer: {
        person: update.author,
        day: day(update.occurredAt),
        edited: update.editedAt !== null,
      },
      say: update.body
        ? { text: updateWords(update.body), bare: false }
        : { text: $localize`Set to ${HEALTH_WORDS[update.health]()}:health:`, bare: true },
    };
  });
  protected readonly reason = computed(() => {
    const words = this.done() && !this.shipped() ? this.state()?.doneWords : null;
    return words
      ? { person: words.by, day: dayWords(words.at, this.now(), this.locale), note: words.note }
      : null;
  });

  constructor() {
    // Read at last (Try again, or the window focused again while Try again held focus): the failed state leaves with its button, so focus goes to the page's title, never the body.
    let unread = false;
    effect(() => {
      const now = this.unread();
      if (unread && !now)
        afterNextRender(
          () => {
            if (document.activeElement === document.body) focusHeading(this.host);
          },
          { injector: this.injector },
        );
      unread = now;
    });
    effect(() => {
      const key = this.key();
      untracked(() => void this.page.open(key, this.issue().status));
    });
    // A stage changed on this page (the move panel): what the header says of the end, the reason or the shipping note, is the idea's state's, so it is read again, the header kept meanwhile. Only once the server has answered the move (a new version): the pill shows the new stage before that. A move saved through the page's move panel is read again by `settle`, which the page waits for before the panel closes; a stage changed otherwise, here.
    effect(() => {
      const issue = this.issue();
      untracked(() => void this.readAfter(issue));
    });
    effect(() => {
      if (!this.ready()) return;
      const kicker = this.words('area')[0] ?? null;
      const compose = this.mayPost() ? () => this.page.focusComposer() : null;
      this.parts.emit({
        ready: true,
        kicker,
        why: this.split().why,
        ...this.rail(),
        compose,
        settle: this.settle,
      });
    });
  }

  /** The idea's stage and version last seen, and the read of its state that a stage change started. */
  private read: { key: string; stage: string; version: number } | null = null;
  private reading: Promise<void> = Promise.resolve();

  /** A new version of the idea with another stage: its state read again with that stage. Answers that read (settling whether it succeeds or not), whether this call or an earlier one for the same version started it. */
  private readAfter({ key, status, version }: Issue): Promise<void> {
    const read = this.read;
    if (read?.key !== key) this.read = { key, stage: status.id, version };
    else if (version !== read.version) {
      if (status.id !== read.stage) this.reading = this.page.refresh(key, status);
      this.read = { key, stage: status.id, version };
    }
    return this.reading;
  }

  /** A move saved on this page: the page waits for the idea's state read with the new stage before the move panel closes, so the panel's close and the done form are one change. */
  private readonly settle = (issue: Issue): Promise<void> => this.readAfter(issue);

  /** Details' rows (ideas design, "Details"): the role groups in their order, a role field left out when the project does not show it, any further board field after them in the board's view's order, Key last; for a reader, and for a row nobody may change (Horizon on a done idea), no empty field. Without the board's roles, the project's fields in its order. */
  private rail(): { rail: IdeaRailRow[][]; railLeft: number } {
    const issue = this.issue();
    const board = this.page.board();
    // A scale (Impact, Effort) is drawn as its ticks with the word, as the list's rows draw it.
    const scale = (id: string) =>
      board?.fields.some((field) => field.id === id && field.look === 'scale') === true;
    // A field set up in another project too: its options are changed there, not in Columns › Options.
    const shared = (id: string) =>
      board?.fields.some((field) => field.id === id && field.shared) === true;
    const shown = (id: string, readOnly = false) =>
      (this.onBoard() && !readOnly) || !empty(issue.customValues[id])
        ? [
            {
              field: id,
              readOnly,
              ...(scale(id) ? { scale: true } : {}),
              ...(shared(id) ? { shared: true } : {}),
            },
          ]
        : [];
    if (!board) return { rail: [['health', 'stage', 'owner', 'raised'], ['key']], railLeft: 1 };
    const used = new Set<string>();
    const groups = ROLE_GROUPS.map((group) =>
      group.flatMap((role): IdeaRailRow[] => {
        if (role === 'health' || role === 'stage' || role === 'owner' || role === 'raised')
          return [role];
        const field = this.roles().get(role);
        if (!field) return [];
        used.add(field.id);
        return shown(field.id, role === 'horizon' && this.done());
      }),
    );
    const order = board.view.columns
      .filter((column) => column.startsWith('field:'))
      .map((column) => column.slice('field:'.length));
    const further = board.fields
      .filter((field) => !used.has(field.id))
      .sort((a, b) => rank(order, a.id) - rank(order, b.id))
      .flatMap((field) => shown(field.id));
    return {
      rail: [...groups, further, ['key' as const]].filter((group) => group.length > 0),
      // Who (never empty: Health, Stage, Owner, Raised by) and what, when it shows a row.
      railLeft: groups.slice(0, 2).filter((group) => group.length > 0).length,
    };
  }
}

const rank = (order: readonly string[], id: string) => {
  const at = order.indexOf(id);
  return at < 0 ? order.length : at;
};

/** Details' Health on an idea (ideas design, "Details"): the health part, read-only, a click putting the caret in the composer for people on the board (`onBoard`, the page's `canUpdate()`); a Shipped or Not doing idea shows its end, as the list does. */
@Component({
  selector: 'app-idea-health',
  imports: [Health],
  template: `
    @if (mayPost()) {
      <button
        type="button"
        class="wl-prop"
        [attr.aria-label]="name()"
        (click)="page.focusComposer()"
      >
        <app-health [health]="mark()" />
      </button>
    } @else {
      <app-health [health]="mark()" />
    }
  `,
  styles: `
    /* The rail pads a read-only value 8 (its .value); the button is a property control, padded 8 itself, so it starts 8 out, where the rail's selects start, and its glyph is on the values' line. */
    .wl-prop {
      inline-size: auto;
      margin-inline-start: calc(-1 * var(--space-8));
    }
  `,
})
export class IdeaHealth {
  readonly issue = input.required<Issue>();
  readonly onBoard = input(false);
  protected readonly page = inject(IdeaPageState);
  private readonly stage = computed(
    () => this.page.stageOf(this.issue().key) ?? this.issue().status,
  );
  /** On the board, and the idea not done: a click opens the composer (ideas design, "Details"). */
  protected readonly mayPost = computed(() => this.onBoard() && this.stage().category !== 'done');
  protected readonly name = computed(() => {
    const health = this.mark();
    const word =
      health === 'on_track' || health === 'at_risk' || health === 'off_track'
        ? HEALTH_WORDS[health]()
        : $localize`No update yet`;
    return $localize`Health: ${word}:health:. Post an update`;
  });
  protected readonly mark = computed<HealthMark>(() => {
    const stage = this.stage();
    if (stage.category === 'done') {
      const first = this.page.board()?.statuses.find((status) => status.category === 'done');
      return !first || first.id === stage.id ? 'shipped' : 'not_doing';
    }
    return this.page.stateOf(this.issue().key)?.latestUpdate?.health ?? null;
  });
}

/** The idea's sections in the page's body (ideas design, "The web: the idea's page"): Status updates, its heading, its lead and one card whose body is `app-update-stream` (the composer and the stream), left out on a done idea nobody posted on; then Delivered by (task 4.4). */
@Component({
  selector: 'app-idea-body',
  imports: [UpdateStream, DeliveredBy],
  template: `
    @if (!quiet()) {
      <section [attr.aria-labelledby]="ids() + 'idea-updates-heading'">
        <div class="head"><h2 [id]="ids() + 'idea-updates-heading'" i18n>Status updates</h2></div>
        <p class="lead" i18n>
          Anyone on the board posts one: the health now, and a sentence or two if there is something
          to say. The newest is what the list shows.
        </p>
        <div class="wl-card card">
          <app-update-stream
            [key]="issue().key"
            [title]="issue().title"
            [latest]="state()?.latestUpdate ?? null"
            [onBoard]="onBoard()"
            [mayPost]="onBoard() && stage().category !== 'done'"
          />
        </div>
      </section>
    }
    <app-delivered-by [issue]="issue()" [onBoard]="onBoard()" />
  `,
  styles: `
    /* As Linked issues and Activity head their sections: the h2, the lead under it, the card 16 under the lead; Delivered by under Status updates at the body column’s gap (28). */
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-28);
      min-inline-size: 0;
    }
    .head {
      display: flex;
      align-items: center;
      min-block-size: var(--control-sm);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-name);
      line-height: var(--lh-name);
      font-weight: var(--fw-semibold);
    }
    .lead {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .card {
      margin-block-start: var(--space-16);
    }
  `,
})
export class IdeaBody {
  /** Before each fixed id (`issues/id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly issue = input.required<Issue>();
  readonly onBoard = input(false);
  private readonly page = inject(IdeaPageState);
  protected readonly state = computed(() => this.page.stateOf(this.issue().key));
  protected readonly stage = computed(
    () => this.page.stageOf(this.issue().key) ?? this.issue().status,
  );
  /** A Shipped or Not doing idea that nobody posted on: no Status updates at all, since no one can post now and the note is signed under the header. Decided on the first state that arrives for its key (read before the body shows), and once shown the section stays for the visit: a move to Not doing or Shipped made on this page keeps its heading and stream, the composer leaving with the rest of the done form at the move's answer, in one frame. A quiet idea moved back to an open stage on the page gets the section, so "Post the first update" has its composer. An idea whose only updates were deleted counts as none; the history keeps the deletes. */
  protected readonly quiet = linkedSignal<
    { key: string; state: IdeaState | null | undefined; done: boolean },
    boolean | undefined
  >({
    source: () => ({
      key: this.issue().key,
      state: this.state(),
      done: this.stage().category === 'done',
    }),
    computation: (now, before) =>
      before?.value === false && before.source.key === now.key
        ? false
        : now.state === undefined
          ? undefined
          : now.done && now.state !== null && now.state.latestUpdate === null,
  });
}
