import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  DestroyRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Location } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ActivityShow, Status, UpdateIssue } from '@wilco/contracts';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry, focusHeading } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { ActivitySection } from './activity-section';
import { ConflictBanner } from './conflict-banner';
import { refusalWords } from './custom-value';
import { DescriptionCard } from './description-card';
import { DetailsRail } from './details-rail';
import { IssueEditor, type EditResult } from './issue-editor';
import { IssueHeader } from './issue-header';
import { IssueSkeleton } from './issue-skeleton';
import { IssueStore } from './issue.store';
import { MovePanel } from './move-panel';
import { mayWork } from '../session/project-role';
import { SessionStore } from '../session/session.store';
import { CommandRegistry } from '../commands/command-registry';
import { rememberIssue } from '../commands/recent-issues';
import { copyLine } from './board-words';
import { issueCommands } from './issue-commands';
import { reducedMotion } from '../ui/atoms/reorder-motion';
import { readShow, rememberShow } from './activity-show';
import { SAVE_MESSAGES, isSaveMessage } from './save-messages';

/** A page of the stream that did not arrive, worded by the filter it was asked under (comments design "The foot"). */
const MORE_FAILED: Readonly<Record<ActivityShow, string>> = {
  everything: $localize`Earlier comments and changes could not be loaded. Try again.`,
  comments: $localize`Earlier comments could not be loaded. Try again.`,
  changes: $localize`Earlier changes could not be loaded. Try again.`,
};
const ACTIVITY_FAILED = $localize`Activity could not be loaded. Try again.`;
/** A link to one comment: `#comment-<uuid>`. */
const COMMENT_FRAGMENT = /^comment-([0-9a-f-]{36})$/;
/** The landed ring's time when the token cannot be read (`--dur-ring`). */
const RING_MS = 700;
/** How long a landing waits for its smooth scroll to arrive before the ring starts anyway. */
const SCROLL_WAIT_MS = 1000;

/** The issue page (container): the route's key, the store and the editor, the state switch, what a save's outcome says, and where focus goes after an editor closes. */
@Component({
  selector: 'app-issue-page',
  imports: [
    RouterLink,
    LinkDirective,
    Icon,
    ProjectTile,
    Page,
    PageState,
    IssueHeader,
    MovePanel,
    DescriptionCard,
    ActivitySection,
    DetailsRail,
    ConflictBanner,
    IssueSkeleton,
    Banner,
    PageHeader,
  ],
  providers: [IssueStore, IssueEditor],
  templateUrl: './issue-page.html',
  styles: `
    /* issue-c frames 01, 05 and 08 on the reading grid (design 2026-11-23): the header and the body in the main column, Details beside them at a fixed 380 (32 apart), the header 28 above the body. In the page's order Details comes right after the header, so Tab goes from the status into the rail and the single column of a narrow sheet shows Details before the description and the history. */
    .layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) var(--side-panel);
      grid-template-rows: auto 1fr;
      grid-template-areas:
        'head rail'
        'body rail';
      gap: var(--space-28) var(--space-32);
      align-items: start;
    }
    .head {
      grid-area: head;
      min-inline-size: 0;
    }
    /* The page header spaces nothing here: the grid's gap stands between the header and the body, and the move panel its own 24. Its heading part is not clipped, so the focus ring of the title and the status shows. */
    app-page-header {
      --page-header-space: 0;
      --page-header-text-overflow: visible;
    }
    .heading {
      flex: 1 1 100%;
      min-inline-size: 0;
    }
    /* issue-c frames 12 and 22: the move panel sits 24 under the status row, in the header's column, so it stays next to the pill at every width. */
    app-move-panel {
      margin-block-start: var(--space-24);
    }
    /* issue-c frame 20: the conflict 20 above the key line; the archived banner too (settings-issue-fields frame 08). */
    app-conflict-banner,
    .archived {
      margin-block-end: var(--space-20);
    }
    /* The issue arrives as the project list's rows do after a skeleton: a fade, opacity only, and only when the skeleton came into sight, so a quick load does not stack a second movement on the page enter (4.2). */
    .layout.arrived {
      animation: wl-fade-in var(--dur-slow) var(--curve-out) both;
    }
    app-details-rail {
      grid-area: rail;
      min-inline-size: 0;
    }
    .body {
      grid-area: body;
      display: flex;
      flex-direction: column;
      gap: var(--space-28);
      min-inline-size: 0;
    }
    /* Activity sits 36 under the description (28 and 8). */
    app-activity-section {
      margin-block-start: var(--space-8);
    }
    /* A sheet too narrow for the content beside a 380 panel (under 900 px, and at 1024 with the sidebar open): Details goes under the header and keeps its own width instead of stretching to the column, so each value stays next to its chevron (app-designed, not drawn); under 640 the closed Details takes the column (frame 09). */
    @container sheet (width < 960px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: none;
        grid-template-areas: 'head' 'rail' 'body';
        row-gap: var(--space-24);
      }
      app-details-rail {
        max-inline-size: var(--rail-width);
      }
    }
    @media (width < 640px) {
      app-details-rail {
        max-inline-size: none;
      }
    }
  `,
})
export class IssuePage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueStore);
  protected readonly editor = inject(IssueEditor);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly session = inject(SessionStore);
  /** From the caller's role in the project (decision 6), never the session's rules: a Viewer changes nothing, a Member of a private project may. */
  protected readonly canUpdate = computed(() => mayWork(this.store.project()));
  private readonly session = inject(SessionStore);
  private readonly location = inject(Location);
  /** The address's fragment: a link to one comment lands on it (comments design "A link to one comment"). */
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });
  /** Another filter's first page is on its way. */
  protected readonly switching = signal(false);
  /** A link's comment is being read through (`?through=`): the foot is busy. */
  protected readonly reading = signal(false);
  private switches = 0;
  private landedRow: HTMLElement | null = null;
  /** Stops waiting for a smooth scroll to arrive, when another landing comes first. */
  private arrived: (() => void) | null = null;
  private landedTimer: ReturnType<typeof setTimeout> | undefined;
  /** The absolute address of a comment of this issue, for its time link and Copy link. */
  protected readonly linkTo = (id: string): string =>
    `${window.location.origin}${this.location.prepareExternalUrl(this.commentPath(id))}`;
  protected readonly canMove = this.canUpdate;
  protected readonly retry = new Retry();
  protected readonly conflictMessage = SAVE_MESSAGES.conflict;
  /** A version conflict is said in the banner above the header (wave C decision 13, the owner's choice), not in a toast. `withDraft`: an editor was open when it came, and the banner goes when that draft closes; `count`: the conflicts while it is shown. */
  protected readonly conflict = signal<{ withDraft: boolean; count: number } | null>(null);
  /** The sentences of refused custom values, by field id, under their rows. */
  protected readonly fieldErrors = signal<Readonly<Record<string, string>>>({});
  /** The names of the fields last sent, to say which one went when the answer takes it away. */
  private readonly goneNames = new Map<string, string>();
  /** The skeleton came into sight (its delayed fade started after --delay-busy): the issue then fades in when it arrives. */
  protected readonly waited = signal(false);
  private readonly header = viewChild(IssueHeader);
  private readonly card = viewChild(DescriptionCard);
  private readonly activity = viewChild(ActivitySection);
  private readonly rail = viewChild(DetailsRail);
  private readonly clipboard = inject(Clipboard);
  /** What the command menu offers on this page (design 2026-11-24): the issue's verbs, built from what the page shows, each ending in the page's own handler. A commit that saved puts focus on the heading when the change took the focused control away (the status pill with no move left). */
  private readonly commands = computed(() =>
    issueCommands(
      {
        key: this.key(),
        state: this.store.state(),
        issue: this.store.issue(),
        project: this.store.project(),
        people: this.store.people(),
        sprints: this.store.sprints(),
        me: this.session.person()?.id ?? null,
        canUpdate: this.canUpdate(),
        editing: this.editor.editingDescription(),
        moving: this.editor.moving() !== null,
      },
      {
        move: (target, extra) => this.refocused(this.move(target, extra)),
        pick: (change) => this.refocused(this.pick(change)),
        plan: (sprint) => this.refocused(this.plan(sprint)),
        copy: () => this.copy(),
        edit: () => this.editDescription(),
      },
    ),
  );

  constructor() {
    inject(CommandRegistry).provide(this.commands, inject(DestroyRef));
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another issue: a Try again still on its way for the last one no longer holds the failed state up.
        this.retry.forget();
        this.conflict.set(null);
        this.fieldErrors.set({});
        this.waited.set(false);
        void this.open(key);
      });
    });
    // The command menu's Recent: the issue shown goes first, and again with what each change made of it (its title, its status).
    effect(() => {
      const issue = this.store.issue();
      if (this.store.state() !== 'ready' || !issue) return;
      const { key, title, status } = issue;
      const { name, color, category } = status;
      const person = this.session.person()?.id;
      untracked(() => rememberIssue(person, { key, title, status: { name, color, category } }));
    });
    // A link to a comment lands once the issue is ready, and again on every later change of the fragment; a reload of the stream does not land again.
    effect(() => {
      const fragment = this.fragment();
      if (this.store.state() !== 'ready') return;
      const id = fragment && COMMENT_FRAGMENT.exec(fragment)?.[1];
      if (id) untracked(() => void this.land(id));
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.landedTimer));
    // Shown while the refused draft is open (frame 20): saved or cancelled, it takes the banner with it.
    effect(() => {
      if (this.conflict()?.withDraft && !this.editor.draftOpen()) this.clearConflict();
    });
  }

  private async refocused(saving: Promise<boolean>): Promise<boolean> {
    const saved = await saving;
    if (saved) refocusAfterRender(this.injector, this.host);
    return saved;
  }

  /** The command menu's Copy the line: the board's toast when it was copied; when it was not, where to copy it from. */
  private copy(): void {
    const key = this.store.issue()?.key ?? this.key();
    if (this.clipboard.copy(copyLine(key)))
      this.toasts.show($localize`Line for ${key}:key: copied. Paste it to your assistant.`, 'done');
    else
      this.toasts.show($localize`The line could not be copied. Copy it from the issue's header.`);
  }

  /** Takes the banner away (Dismiss, the refused draft closed, a save that worked); when focus was on Dismiss and fell to the body with it, it goes to the heading. */
  protected clearConflict(): void {
    if (!this.conflict()) return;
    this.conflict.set(null);
    refocusAfterRender(this.injector, this.host);
  }

  /** Only the skeleton blocks' delayed fade says the wait lasted; their shimmer runs from the start. */
  protected sawSkeleton(event: AnimationEvent): void {
    if (waitSeen(event)) this.waited.set(true);
  }

  private open(key: string): Promise<void> {
    // The filter this person chose last, before the stream is read with the issue.
    this.store.show.set(readShow(this.session.person()?.id));
    return this.editor.open(key, () => this.canUpdate());
  }

  protected tryAgain(): void {
    const key = this.key();
    void this.retry.again(() => this.open(key));
  }

  protected editTitle(): void {
    this.editor.editTitle(this.store.issue()?.title ?? '');
    this.soon(() => this.header()?.focusTitleField());
  }

  /** Focus goes back to the title only after Enter (`back`), never after a blur. */
  protected async saveTitle({ typed, back }: { typed: string; back: boolean }): Promise<void> {
    const result = await this.editor.saveTitle(typed);
    if (result === null) return;
    if (result.ok && back) this.soon(() => this.header()?.focusTitle());
    this.settle(result);
  }

  protected closeTitle({ back }: { back: boolean }): void {
    this.editor.closeTitle();
    if (back) this.soon(() => this.header()?.focusTitle());
  }

  /** Answers whether the move was saved: a move to the same status already on its way (`null`) is not. */
  protected async move(
    target: Status,
    extra: { resolution?: string; note?: string },
  ): Promise<boolean> {
    const result = await this.editor.move(target, extra);
    if (result === null) return false;
    if (result.closed) this.soon(() => this.focusStatus());
    this.settle(result.outcome);
    return result.outcome.ok;
  }

  protected closeMove(): void {
    this.editor.closeMove();
    this.soon(() => this.focusStatus());
  }

  /** Answers whether the change was saved: the value the issue already has sends nothing and is not. */
  protected async pick(change: Omit<UpdateIssue, 'version'>): Promise<boolean> {
    if (change.customValues) {
      // A new value of a field takes its old sentence away; the names are kept for a field the answer may take away.
      const ids = Object.keys(change.customValues);
      this.fieldErrors.update((errors) =>
        Object.fromEntries(Object.entries(errors).filter(([id]) => !ids.includes(id))),
      );
      for (const field of this.store.project()?.fields ?? [])
        if (ids.includes(field.id)) this.goneNames.set(field.id, field.name);
    }
    return this.answer(await this.editor.pick(change));
  }

  /** The Sprint row's choice (plan decision 35): what a refusal says is the page's other saves' words. Answers whether it was saved: the sprint the issue is in sends nothing and is not. */
  protected async plan(sprint: number | null): Promise<boolean> {
    return this.answer(await this.editor.plan(sprint));
  }

  /** Settles a rail change and answers whether it saved; `closed` (nothing to save) is not a save. */
  private answer(result: EditResult): boolean {
    this.settle(result);
    return result.ok && !('closed' in result);
  }

  /** Edit labels opens the field with the labels as they are, focused (wave C decision 10). */
  protected editLabels(): void {
    this.editor.editLabels();
    this.soon(() => this.rail()?.focusLabels());
  }

  /** Focus goes back to Edit labels only after Enter (`back`), never after the field was left. */
  protected async saveLabels({ back }: { back: boolean }): Promise<void> {
    const result = await this.editor.saveLabels();
    if (result === 'invalid') this.rail()?.focusLabelsError();
    else if (result !== null) {
      if (result.ok && back) this.soon(() => this.rail()?.focusLabels());
      this.settle(result);
    }
  }

  protected cancelLabels(): void {
    this.editor.cancelLabels();
    this.soon(() => this.rail()?.focusLabels());
  }

  protected editDescription(): void {
    this.editor.editDescription(this.store.issue()?.description ?? '');
    this.soon(() => this.card()?.focusField());
  }

  protected async saveDescription(): Promise<void> {
    const result = await this.editor.saveDescription();
    if (result === null) return;
    if (result.ok) this.soon(() => this.card()?.focus());
    this.settle(result);
  }

  /** Without the right to save, closing keeps the draft for when the right comes back, and focus goes to the heading (there is no Edit). */
  protected closeDescription(): void {
    if (!this.canUpdate()) {
      this.editor.hideDescription();
      refocusAfterRender(this.injector, this.host);
      return;
    }
    this.editor.closeDescription();
    this.soon(() => this.card()?.focus());
  }

  /** A refused save of custom values (decisions 21, 22): each field's sentence under its row (what to do), focus on the first one's control; a field no longer set here (the project and the issue were read again) is said in the toast instead. */
  private refusedValues(fields: Readonly<Record<string, string>>): void {
    const known = this.store.project()?.fields ?? [];
    const errors: Record<string, string> = {};
    const gone: string[] = [];
    for (const [id, code] of Object.entries(fields)) {
      const field = known.find((each) => each.id === id);
      if (code === 'unknown' || !field) gone.push(id);
      else errors[id] = refusalWords(field, code);
    }
    this.fieldErrors.set(errors);
    const [first] = Object.keys(errors);
    if (first) this.soon(() => this.rail()?.focusFieldError(first));
    if (gone.length) {
      const name = this.goneNames.get(gone[0] ?? '') ?? $localize`A field`;
      this.toasts.show(
        $localize`${name}:field: is no longer set on this issue. The issue was read again.`,
      );
      refocusAfterRender(this.injector, this.host);
    }
  }

  /** Says why a save was refused (nothing for one that was dropped; a conflict in the banner, the rest in a toast); a save that worked takes a failed save's toast and the banner away, unless a refused draft is still open. A refusal for the role, or for an archived project, closes the editors whose controls are gone (the description stays, read-only), and puts focus on the heading when it was in one of them. */
  private settle(result: EditResult): void {
    if (!result.ok && result.reason === 'invalid') {
      this.refusedValues(result.fields);
      return;
    }
    if (!result.ok) {
      if (result.reason === 'forbidden' || result.reason === 'archived') {
        this.editor.stopEditing();
        this.conflict.set(null);
        refocusAfterRender(this.injector, this.host);
      }
      if (result.reason === 'conflict') {
        // Counted, so a second conflict renders the alert anew and it is said again.
        const count = (this.conflict()?.count ?? 0) + 1;
        this.conflict.set({ withDraft: this.editor.draftOpen(), count });
      } else if (result.reason !== 'dropped') this.toasts.show(SAVE_MESSAGES[result.reason]);
    } else if (!('closed' in result) && !this.editor.draftOpen()) {
      this.fieldErrors.set({});
      this.clearConflict();
      if (isSaveMessage(this.toasts.message())) this.toasts.dismiss();
    }
  }

  /** The last page takes Show earlier away: focus then goes to the first entry that arrived, not to the body. A failure is said in the filter's words; a later page takes that toast away. */
  protected async more(): Promise<void> {
    const first = this.store.activity().length;
    const show = this.store.show();
    const loaded = await this.store.moreActivity();
    if (loaded === false) this.toasts.show(MORE_FAILED[show]);
    else if (loaded) {
      if (Object.values(MORE_FAILED).includes(this.toasts.message() ?? '')) this.toasts.dismiss();
      refocusAfterRender(this.injector, this.host, () => this.activity()?.row(first) ?? null);
    }
  }

  /** Another filter: its first page in place of the list, remembered for this person once it came; on failure the filter goes back and the toast says so. Focus stays on the pressed button. */
  protected async showChange(show: ActivityShow): Promise<void> {
    const turn = ++this.switches;
    this.switching.set(true);
    const shown = await this.store.showActivity(show);
    // A later filter change keeps the list busy until its own page; a link read through ends it.
    if (turn === this.switches) this.switching.set(false);
    if (shown === null) return;
    if (shown) rememberShow(this.session.person()?.id, show);
    else this.toasts.show(ACTIVITY_FAILED);
  }

  protected copied(ok: boolean): void {
    // A copy that worked is a confirmation (role status); one that did not, a failure.
    if (ok) this.toasts.show($localize`Link copied.`, 'done');
    else this.toasts.show($localize`The link could not be copied. The comment's time is the link.`);
  }

  /** A plain click on a comment's time (plan decision 25): the address names the comment, and the page lands on it, so a second click on the same link lands again. */
  protected follow(id: string): void {
    this.location.replaceState(this.commentPath(id));
    void this.land(id);
  }

  private commentPath(id: string): string {
    return `/issues/${encodeURIComponent(this.key())}#comment-${id}`;
  }

  /** Lands on a comment: on its row when the list shows it, else after reading the stream through it (Everything for this visit, decision 11). Says why when it lands nowhere. */
  private async land(id: string): Promise<void> {
    await this.rendered();
    if (this.ring(id)) return;
    this.reading.set(true);
    const outcome = await this.store.activityThrough(id);
    this.reading.set(false);
    if (outcome === 'loaded') {
      await this.rendered();
      this.ring(id);
    } else if (outcome === 'missing')
      this.toasts.show($localize`There is no such comment on this issue.`);
    else if (outcome === 'further')
      this.toasts.show($localize`That comment is further back. Show earlier to reach it.`);
    else if (outcome === 'failed') this.toasts.show(ACTIVITY_FAILED);
  }

  private rendered(): Promise<void> {
    return new Promise((done) => afterNextRender(() => done(), { injector: this.injector }));
  }

  /** The comment's row in the middle of the view (instant under reduced motion), focused without a second scroll, and the landed ring on it for `--dur-ring`; a landing while the ring is on starts it again on the next frame. False when the list does not show the row. */
  private ring(id: string): boolean {
    const row = this.host.querySelector<HTMLElement>(`ol.wl-entries > li[id="comment-${id}"]`);
    if (!row) return false;
    // A row already in sight is not scrolled; one out of sight glides there (jumps under reduced motion), and the ring waits until it has arrived, so it is seen.
    const box = row.getBoundingClientRect();
    const travels = (box.top < 0 || box.bottom > window.innerHeight) && !reducedMotion();
    row.scrollIntoView?.({ block: 'center', behavior: travels ? 'smooth' : 'instant' });
    row.focus({ preventScroll: true });
    clearTimeout(this.landedTimer);
    this.arrived?.();
    const again = row.classList.contains('wl-landed');
    this.landedRow?.classList.remove('wl-landed');
    this.landedRow = row;
    const ms = Number.parseFloat(getComputedStyle(row).getPropertyValue('--dur-ring')) || RING_MS;
    const start = () => {
      row.classList.add('wl-landed');
      this.landedTimer = setTimeout(() => row.classList.remove('wl-landed'), ms);
    };
    if (travels) {
      const arrived = () => {
        this.arrived = null;
        clearTimeout(this.landedTimer);
        document.removeEventListener('scrollend', arrived, { capture: true });
        start();
      };
      this.arrived = () => {
        this.arrived = null;
        document.removeEventListener('scrollend', arrived, { capture: true });
      };
      // Captured on the document: the page may scroll inside the app's sheet, whose scrollend does not bubble.
      document.addEventListener('scrollend', arrived, { capture: true, once: true });
      // A browser without scrollend, or a scroll that ends nowhere, starts the ring after a second.
      this.landedTimer = setTimeout(arrived, SCROLL_WAIT_MS);
    }
    // The ring runs again only when the class comes back after a frame without it.
    else if (again) requestAnimationFrame(start);
    else start();
    return true;
  }

  /** The status pill after a move panel closed; the heading when the status is no longer a control (no move left from it). */
  private focusStatus(): void {
    if (!this.header()?.focusStatus()) focusHeading(this.host);
  }

  private soon(focus: () => void): void {
    afterNextRender(focus, { injector: this.injector });
  }
}
