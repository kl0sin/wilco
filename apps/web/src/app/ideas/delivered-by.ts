import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  Component,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  issueLinkSchema,
  projectListSchema,
  shareOf,
  type DeliveryItem,
  type Issue,
  type ProjectListItem,
} from '@wilco/contracts';
import { ApiClient, type Refusal } from '../api/api-client';
import { trackPending } from '../api/pending';
import { opensOnKey } from '../commands/page-keys';
import { ID_PREFIX } from '../issues/id-prefix';
import { readRecentIssues } from '../commands/recent-issues';
import { mayWork } from '../session/project-role';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { ButtonDirective } from '../ui/atoms/button';
import { EpicTag } from '../ui/atoms/epic-tag';
import { Icon } from '../ui/atoms/icon';
import { IssueKey } from '../ui/atoms/issue-key';
import { KeyCap } from '../ui/atoms/key-cap';
import { MENU_POSITIONS, MenuPanel, MenuItem } from '../ui/atoms/menu';
import { StatusGlyph } from '../ui/atoms/status-glyph';
import { TypeIcon } from '../ui/atoms/type-icon';
import { ListRow } from '../ui/molecules/list-row';
import { LinkPicker } from '../issues/link-picker';
import { LinkSearch } from '../issues/link-search';
import { IdeaPageState } from './idea-page-state';
import { Enter } from '../ui/atoms/enter-leave';

const UNDO = $localize`Undo`;
const now = (key: string) => $localize`${key}:key: now delivers this idea.`;
const gone = (key: string) => $localize`${key}:key: no longer delivers this idea.`;
type Visible = Extract<DeliveryItem, { visible: true }>;

/** Why an attach was refused, in the design's words where it gives them ("The web: the idea's page", Delivered by), else the link picker's; null for a failure the toast says. */
function refusedWords(key: string, error: Refusal): string | null {
  const idea = error.idea;
  if (error.code === 'delivers_another' && idea)
    return $localize`${key}:key: already delivers “${idea.title}:title:”. Detach it there first.`;
  if (error.fields?.['other'] === 'epic_delivers' && idea)
    return $localize`${key}:key: is in an epic that delivers “${idea.title}:title:”.`;
  // The other idea is one the person cannot open: the refusal leaves it out, and so do the words (Ideas per project design, leak 1).
  if (error.code === 'delivers_another')
    return $localize`${key}:key: already delivers an idea you cannot open.`;
  if (error.fields?.['other'] === 'epic_delivers')
    return $localize`${key}:key: is in an epic that delivers an idea you cannot open.`;
  switch (error.code) {
    case 'issue_not_found':
      return $localize`There is no such issue, or you cannot see it.`;
    case 'forbidden':
      return $localize`You cannot change both of these issues.`;
    case 'project_archived':
      return $localize`${key}:key:: its project is archived.`;
    case 'already_linked':
      return $localize`${key}:key: is already linked: delivered by.`;
    default:
      return null;
  }
}

/**
 * "Delivered by" on an idea's page (ideas design, "The web: the idea's page", Delivered by; plan task 4.4), in the idea's deferred chunk. The heading, the lead (its last sentence carrying the tooltip on how an issue counts) or, with nothing attached, the empty lead; one card: a row per visible item (an epic: its tag as the link to its page, the project, its share at row size; an issue: its status glyph, type, key and title as the link, the project, its status name), a hidden epic as the epic glyph and its title alone (the transparency exception: no key, link, colour, project, status or share), "and other work you cannot open" as the last row when hidden issues are attached. At the card's foot, for people on the board while the idea is not Not doing, "Attach an epic or issue" with A: the links' picker in the card (no wordings, the delivery projects only), Enter attaching as `delivered_by`, the toast with Undo. A row's "⋯" holds Detach where the person may change both ends, or the idea alone when the row's project is archived (rule 5), with the toast and Undo. After each change the idea's state is read again, so the header's share and these rows move together.
 */
@Component({
  selector: 'app-delivered-by',
  imports: [
    Enter,
    RouterLink,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    MenuPanel,
    MenuItem,
    ButtonDirective,
    EpicTag,
    Icon,
    IssueKey,
    KeyCap,
    ListRow,
    StatusGlyph,
    TypeIcon,
    LinkPicker,
  ],
  providers: [LinkSearch],
  host: { '(document:keydown)': 'shortcut($event)' },
  template: `
    <section [attr.aria-labelledby]="ids() + 'idea-delivery-heading'">
      <div class="head">
        <h2 [id]="ids() + 'idea-delivery-heading'" tabindex="-1" i18n>Delivered by</h2>
      </div>
      @if (attached()) {
        <p class="lead">
          <ng-container i18n
            >The share at the top counts every issue under these epics and every issue attached on
            its own, once each, in whichever project; an issue counts as done when it is in a done
            status.</ng-container
          >&ngsp;<span
            class="tip"
            title="An issue counts in this share once. If its epic delivers another idea too, it counts there as well."
            i18n-title
            i18n
            >It is rounded down, so 100% means everything is done.</span
          >
        </p>
      } @else {
        <p class="lead" i18n>The epics and issues of the delivery projects that build this idea.</p>
      }
      <div class="wl-card card">
        @if (rows().length || other()) {
          <!-- A reading place (issue preview plan, call 5): Space or Alt-click on a row previews it, J and K walk the rows as drawn. -->
          <ul
            class="wl-list items"
            data-peek-list
            [attr.aria-labelledby]="ids() + 'idea-delivery-heading'"
          >
            @for (row of rows(); track trackOf(row, $index)) {
              @if (row.visible) {
                <li class="wl-row item" [class.menu]="mayChange()" [appEnter]="entering()">
                  <span class="name">
                    @if (row.level === 'epic') {
                      <a
                        appListRow
                        class="epic"
                        [routerLink]="['/issues', row.issue.key]"
                        [attr.data-peek]="row.issue.key"
                        [attr.aria-label]="epicName(row)"
                        ><app-epic-tag [epic]="epicOf(row)" name="shown"
                      /></a>
                    } @else {
                      <app-status-glyph [color]="row.issue.status.color" />
                      <app-type-icon [icon]="row.issue.type.icon" [name]="row.issue.type.name" />
                      <app-issue-key size="sm" [key]="row.issue.key" />
                      <a
                        appListRow
                        class="title"
                        [routerLink]="['/issues', row.issue.key]"
                        [attr.data-peek]="row.issue.key"
                        >{{ row.issue.title }}</a
                      >
                    }
                    <span class="project">{{ row.project.name }}</span>
                  </span>
                  <span class="end">
                    @if (row.level === 'epic') {
                      @if (shareOf(row); as share) {
                        <span class="share" role="img" [attr.aria-label]="shareLabel(share)">
                          <span
                            class="bar"
                            aria-hidden="true"
                            [style.--done]="share.done / 100"
                            [style.--moving]="share.inProgress / 100"
                            ><i class="done"></i><i class="moving"></i
                          ></span>
                          <span class="percent" aria-hidden="true">{{ doneWords(share) }}</span>
                        </span>
                      } @else {
                        <span class="share none" i18n>No issues yet</span>
                      }
                    } @else {
                      {{ row.issue.status.name }}
                    }
                  </span>
                  @if (mayDetach(row)) {
                    <button
                      type="button"
                      class="more"
                      appButton="ghost"
                      size="sm"
                      [cdkMenuTriggerFor]="menu"
                      [cdkMenuTriggerData]="{ row }"
                      [cdkMenuPosition]="positions"
                      [attr.aria-label]="moreLabel(row)"
                    >
                      <app-icon name="more" />
                    </button>
                  }
                </li>
              } @else {
                <li class="wl-row item hidden">
                  <span class="name"
                    ><app-type-icon [icon]="'epic'" name="Epic" i18n-name /><span class="title">{{
                      row.title
                    }}</span></span
                  >
                </li>
              }
            }
            @if (other()) {
              <li class="wl-row item other" i18n>and other work you cannot open</li>
            }
          </ul>
        } @else {
          <p class="empty" i18n>Nothing attached yet.</p>
        }
        @if (mayAttach()) {
          <div class="foot">
            @if (attaching()) {
              <div class="attach">
                <app-link-picker
                  [issue]="issue()"
                  [links]="links()"
                  [projects]="pickable()"
                  [recent]="recent()"
                  [results]="search.results()"
                  [searching]="search.searching()"
                  [busy]="busy()"
                  [note]="note()"
                  [pills]="false"
                  [wording]="'delivered_by'"
                  label="Find an epic or issue to attach"
                  i18n-label
                  placeholder="Find an epic or issue by key or title"
                  i18n-placeholder
                  verb="attach"
                  i18n-verb="key hint in the attach picker"
                  (query)="query($event)"
                  (pick)="page.write(attach($event.key))"
                  (dismiss)="close()"
                />
              </div>
            } @else {
              <button
                #attachButton
                type="button"
                class="attach-button"
                appButton="ghost"
                size="sm"
                [attr.aria-keyshortcuts]="'A'"
                (click)="open()"
              >
                <app-icon name="link" [size]="12" /><ng-container i18n
                  >Attach an epic or issue</ng-container
                ></button
              ><app-key-cap class="cap" [key]="'A'" />
            }
          </div>
        }
      </div>
    </section>
    <ng-template #menu let-row="row">
      <div cdkMenu appMenuPanel>
        <button
          type="button"
          cdkMenuItem
          appMenuItem
          (cdkMenuItemTriggered)="page.write(detach(row))"
          i18n
        >
          Detach
        </button>
      </div>
    </ng-template>
  `,
  styles: `
    /* As Status updates and Linked issues: the h2, the lead under it, the card 16 under the lead. The rows are the prototype's .drow: 52 tall, 20 in, a hairline between them; the share at row size its 120 px bar. */
    :host {
      --row-height: calc(var(--space-48) + var(--space-4));
      --row-bar: 120px;
      --share-line: 4px;
      --inset: var(--space-20);
      display: block;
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
    h2:focus {
      outline: none;
    }
    .lead {
      margin: var(--space-8) 0 0;
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      color: var(--text2);
    }
    .tip {
      cursor: help;
    }
    .card {
      margin-block-start: var(--space-16);
    }
    .items {
      padding-block: var(--space-4);
    }
    .item {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--space-18);
      min-block-size: var(--row-height);
      padding: var(--space-6) var(--inset);
    }
    .item.menu {
      grid-template-columns: minmax(0, 1fr) auto var(--control-sm);
      padding-inline-end: var(--space-12);
    }
    .name {
      display: flex;
      align-items: center;
      gap: var(--space-10);
      min-inline-size: 0;
    }
    .epic {
      display: flex;
      min-inline-size: 0;
      border-radius: var(--radius-key);
    }
    /* The title wraps in whole words, as the lists' titles do (issue-row.ts); the row's 6 px and its 52 px keep a one-line row as it was. */
    .title {
      min-inline-size: 0;
      overflow-wrap: break-word;
      font-weight: var(--fw-medium);
    }
    .hidden .title {
      color: var(--text2);
    }
    .project {
      flex: none;
      font-size: var(--fs-caption);
      color: var(--text3);
      white-space: nowrap;
    }
    .other {
      display: block;
      font-size: var(--fs-small);
      color: var(--text3);
      line-height: var(--row-height);
      padding-block: 0;
    }
    .end {
      display: flex;
      align-items: center;
      font-size: var(--fs-caption);
      color: var(--text2);
      white-space: nowrap;
    }
    .share {
      display: inline-flex;
      align-items: center;
      gap: var(--space-10);
      font-variant-numeric: tabular-nums;
    }
    .share.none {
      color: var(--text3);
    }
    .bar {
      position: relative;
      inline-size: var(--row-bar);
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
    /* Over the row's stretched link, as the comment's "⋯". */
    .more {
      position: relative;
      color: var(--text2);
    }
    .empty {
      margin: 0;
      padding: var(--space-16) var(--inset);
      font-size: var(--fs-small);
      color: var(--text3);
    }
    .foot {
      display: flex;
      align-items: center;
      gap: var(--space-6);
      padding: var(--space-8) var(--inset) var(--space-12);
      box-shadow: var(--divider);
    }
    .attach-button {
      --button-pad: var(--space-8);
      --button-gap: var(--space-6);
      margin-inline-start: calc(-1 * var(--space-8));
      font-size: var(--fs-small);
      font-weight: var(--fw-semibold);
      color: var(--text2);
    }
    .attach-button:hover,
    .attach-button:focus-visible {
      color: var(--text);
    }
    /* The picker's results sit on the links card's tracks: glyph, key, title, and the two end columns. */
    .attach {
      --entries-inset: var(--inset);
      display: grid;
      flex: 1;
      grid-template-columns: var(--space-14) auto minmax(0, 1fr) auto 0;
      column-gap: var(--space-10);
      min-inline-size: 0;
      margin-block: calc(-1 * var(--space-8)) calc(-1 * var(--space-6));
    }
    /* Narrow (the prototype at 390): the name and the project on the first line, the share under it, the "⋯" beside both. */
    @media (width < 640px) {
      :host {
        --inset: var(--space-16);
      }
      .item,
      .item.menu {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-6);
        padding-block: var(--space-10);
      }
      .item.menu {
        grid-template-columns: minmax(0, 1fr) var(--control-sm);
      }
      .end {
        grid-row: 2;
        grid-column: 1;
      }
      .more {
        grid-row: 1 / span 2;
        grid-column: 2;
      }
    }
    /* The same narrow look in a preview, by its frame's width: the page keeps the window's rule (issue preview plan, task 1b.4). */
    @container frame (width < 640px) {
      :host {
        --inset: var(--space-16);
      }
      .item,
      .item.menu {
        grid-template-columns: minmax(0, 1fr);
        row-gap: var(--space-6);
        padding-block: var(--space-10);
      }
      .item.menu {
        grid-template-columns: minmax(0, 1fr) var(--control-sm);
      }
      .end {
        grid-row: 2;
        grid-column: 1;
      }
      .more {
        grid-row: 1 / span 2;
        grid-column: 2;
      }
    }
  `,
})
export class DeliveredBy {
  /** Before each fixed id (`issues/id-prefix.ts`): empty on the page, the frame's own in a preview. */
  protected readonly ids = inject(ID_PREFIX);
  readonly issue = input.required<Issue>();
  /** On the board (the page's `mayWork` of Ideas): Attach, and Detach where the delivery end allows it. */
  readonly onBoard = input(false);
  protected readonly page = inject(IdeaPageState);
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly toasts = inject(ToastService);
  private readonly session = inject(SessionStore);
  private readonly dialogs = inject(Dialog);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly search = inject(LinkSearch);
  protected readonly positions = MENU_POSITIONS;
  protected readonly shareOf = (row: Visible) => (row.children ? shareOf(row.children) : null);
  protected readonly doneWords = ({ done }: { done: number }) => $localize`${done}:done:% done`;
  protected readonly shareLabel = ({ done, inProgress }: { done: number; inProgress: number }) =>
    $localize`${done}:done:% done, ${inProgress}:inProgress:% in progress`;
  protected readonly epicName = (row: Visible) => $localize`Epic: ${row.issue.title}:name:`;
  protected readonly moreLabel = (row: Visible) => this.moreName(row.issue.key);
  private readonly moreName = (key: string) => $localize`More for ${key}:key:`;
  protected readonly epicOf = (row: Visible) => ({
    key: row.issue.key,
    title: row.issue.title,
    color: row.issue.epicColor ?? 'indigo',
  });
  protected readonly trackOf = (row: DeliveryItem, at: number) =>
    row.visible ? row.issue.id : `hidden-${at}`;

  private readonly state = computed(() => this.page.stateOf(this.issue().key));
  protected readonly attached = computed(() => this.state()?.delivery.attached ?? false);
  protected readonly rows = computed(() => this.state()?.items ?? []);
  protected readonly other = computed(() => this.state()?.otherHiddenWork ?? false);
  /** Not doing: a done idea in another status than the board's first done one (Shipped). Of the stage the state was read with (`IdeaPageState.stageOf`), as the header's, so a move made on the page changes the foot at its answer, with the header. */
  private readonly notDoing = computed(() => {
    const stage = this.page.stageOf(this.issue().key) ?? this.issue().status;
    if (stage.category !== 'done') return false;
    const first = this.page.board()?.statuses.find((status) => status.category === 'done');
    return !!first && first.id !== stage.id;
  });
  /** Attach: on the board, on an idea in motion or Shipped (work that shipped it may still be added); never on a Not doing one. */
  protected readonly mayAttach = computed(() => this.onBoard() && !this.notDoing());
  /** The projects the person reads (`GET /projects`), for the picker's delivery projects and each row's Detach; null until read. */
  private readonly projects = signal<readonly ProjectListItem[] | null>(null);
  protected readonly pickable = computed(
    () => this.projects()?.filter((project) => project.kind !== 'ideas') ?? [],
  );
  protected readonly links = computed(() =>
    this.rows().flatMap((row) =>
      row.visible ? [{ as: 'delivered_by' as const, issue: row.issue }] : [],
    ),
  );
  protected readonly mayChange = computed(() =>
    this.rows().some((row) => row.visible && this.mayDetach(row)),
  );
  protected readonly attaching = signal(false);
  protected readonly busy = signal(false);
  protected readonly note = signal<string | null>(null);
  protected readonly recent = computed(() =>
    this.attaching() ? readRecentIssues(this.session.person()?.id) : [],
  );
  /** Rows added after the first render fade in (opacity, transform); the first ones come with the page. */
  protected readonly entering = signal<string[]>([]);
  private readonly picker = viewChild(LinkPicker);
  private readonly attachButton = viewChild<ElementRef<HTMLButtonElement>>('attachButton');

  constructor() {
    afterNextRender(() => this.entering.set(['wl-enter']));
    effect(() => {
      if (!this.onBoard() || this.projects() !== null) return;
      untracked(
        () =>
          void trackPending(this.tasks, async () => {
            const result = await this.api.get('/projects', projectListSchema);
            if (result.ok) this.projects.set(result.data);
          }),
      );
    });
  }

  /** Detach: on the board, and the person may change the row's project, or it is archived (rule 5: the idea's side alone). */
  protected mayDetach(row: Visible): boolean {
    if (!this.onBoard()) return false;
    const project = this.projects()?.find((each) => each.key === row.project.key);
    return !!project && (project.archivedAt !== null || mayWork(project));
  }

  /** A, outside every field, menu and dialog (as L opens Linked issues' picker). */
  protected shortcut(event: KeyboardEvent): void {
    if (!this.mayAttach() || !opensOnKey(event, this.dialogs.openDialogs.length, 'a', this.host))
      return;
    event.preventDefault();
    this.open();
  }

  protected open(): void {
    this.note.set(null);
    this.attaching.set(true);
    afterNextRender(
      () => {
        this.picker()?.focusField();
        this.host.querySelector('.foot')?.scrollIntoView?.({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  /** Esc on the empty field: the picker closes, focus back on Attach. */
  protected close(): void {
    this.attaching.set(false);
    this.note.set(null);
    this.search.clear();
    this.focusAttach();
  }

  protected query(text: string): void {
    this.note.set(null);
    this.search.query(text);
  }

  /** Enter on a result: `POST /issues/IDEA-n/links` as `delivered_by`. Attached: the state read again, the picker closed with focus on Attach (the prototype), the toast with Undo, which removes the link. Refused: the text stays and the note line says why; a failure is the toast's. */
  protected async attach(key: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.note.set(null);
    const idea = this.issue().key;
    const result = await trackPending(this.tasks, () =>
      this.api.post(
        `/issues/${encodeURIComponent(idea)}/links`,
        { as: 'delivered_by', other: key },
        issueLinkSchema,
      ),
    );
    if (!result.ok) {
      this.busy.set(false);
      const words = refusedWords(key, result.error);
      if (words) this.note.set(words);
      else this.toasts.show($localize`${key}:key: was not attached. Try again.`);
      return;
    }
    await this.page.refresh(idea);
    this.busy.set(false);
    this.attaching.set(false);
    this.search.clear();
    this.focusAttach();
    const link = result.data;
    this.toasts.show(now(key), 'done', undefined, {
      label: UNDO,
      run: () => void this.undoAttach(idea, key, link.id),
    });
  }

  /** The toast's Undo of an attach: the link removed and the state read again; focus, which the toast's Undo held, on Attach. */
  private async undoAttach(idea: string, key: string, linkId: string): Promise<void> {
    const result = await this.remove(idea, key, linkId);
    if (result === true) {
      await this.page.refresh(idea);
      this.toasts.show(gone(key), 'done');
    } else this.toasts.show(result);
    this.refocus(() => this.attachButton()?.nativeElement ?? null);
  }

  /** Detach from a row's menu: the state read again, focus on the next row's "⋯", else the one before, else Attach, else the heading; the toast with Undo, which attaches it again. */
  protected async detach(row: Visible): Promise<void> {
    const idea = this.issue().key;
    const key = row.issue.key;
    const at = this.rows().indexOf(row);
    const removed = await this.remove(idea, key, row.linkId);
    if (removed !== true) {
      this.toasts.show(removed);
      return;
    }
    await this.page.refresh(idea);
    this.toasts.show(gone(key), 'done', undefined, {
      label: UNDO,
      run: () => void this.undoDetach(idea, key),
    });
    this.refocus(() => {
      const menus = [...this.host.querySelectorAll<HTMLElement>('button.more')];
      return menus[at] ?? menus[at - 1] ?? this.attachButton()?.nativeElement ?? null;
    });
  }

  private async undoDetach(idea: string, key: string): Promise<void> {
    const result = await trackPending(this.tasks, () =>
      this.api.post(
        `/issues/${encodeURIComponent(idea)}/links`,
        { as: 'delivered_by', other: key },
        issueLinkSchema,
      ),
    );
    if (result.ok) {
      await this.page.refresh(idea);
      this.toasts.show(now(key), 'done');
    } else
      this.toasts.show(
        refusedWords(key, result.error) ?? $localize`${key}:key: was not attached. Try again.`,
      );
    this.refocus(
      () =>
        this.host.querySelector<HTMLElement>(`button.more[aria-label="${this.moreName(key)}"]`) ??
        this.attachButton()?.nativeElement ??
        null,
    );
  }

  /** After a render, when the change took focus away (the toast's Undo gone, a row's menu gone): `target`, else the heading, never the body. */
  private refocus(target: () => HTMLElement | null): void {
    afterNextRender(
      () => {
        const active = document.activeElement;
        if (
          active &&
          active !== document.body &&
          active.isConnected &&
          !active.closest('app-toasts')
        )
          return;
        (target() ?? this.host.querySelector<HTMLElement>('h2'))?.focus();
      },
      { injector: this.injector },
    );
  }

  /** `DELETE /issues/IDEA-n/links/:id`: true when it is gone (a link already gone counts), else why not, in words. From the idea's side an archived delivery project is no reason (rule 5), so `project_archived` means the board itself was archived. */
  private async remove(idea: string, key: string, linkId: string): Promise<true | string> {
    const result = await trackPending(this.tasks, () =>
      this.api.delete(`/issues/${encodeURIComponent(idea)}/links/${encodeURIComponent(linkId)}`),
    );
    if (result.ok || result.error.code === 'link_not_found') return true;
    switch (result.error.code) {
      case 'forbidden':
        return $localize`You cannot change both of these issues.`;
      case 'project_archived':
        return $localize`${key}:key: was not detached: this board is archived.`;
      default:
        return $localize`${key}:key: was not detached. Try again.`;
    }
  }

  private focusAttach(): void {
    afterNextRender(() => this.attachButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
