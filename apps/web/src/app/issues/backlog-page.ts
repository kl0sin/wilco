import { Location, NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Place } from '@wilco/contracts';
import { ToastService } from '../toasts/toast.service';
import { Icon } from '../ui/atoms/icon';
import { LinkDirective } from '../ui/atoms/link';
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { Page } from '../ui/layout/page';
import { Banner } from '../ui/molecules/banner';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';
import { QuickAdd } from '../ui/molecules/quick-add';
import { addRefusal } from './add-refusal';
import { PLAN_MESSAGES } from './backlog-messages';
import { BacklogStore, type PlanOutcome } from './backlog.store';
import { IssueList } from './issue-list';
import type { ListId } from './placement';
import { mayWork } from './project-role';
import { TypeTiles } from './type-tiles';

const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;

/** The backlog page (`/projects/:key/backlog`, plan Task 12, backlog-c frames 01 to 10): the container. It loads the project's backlog and open sprints through its own `BacklogStore`, shows them in two panes under the one heading, adds issues with the quick-add (the new issue goes to the bottom of the backlog: plan decision 9) and turns the store's outcomes into toasts and announcements (design system 7.2). Who may plan follows the role in the project and an archive, as on the issue pages (`mayWork`). */
@Component({
  selector: 'app-backlog-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LinkDirective,
    Icon,
    Page,
    PageHeader,
    PageState,
    Banner,
    QuickAdd,
    IssueList,
    TypeTiles,
  ],
  providers: [BacklogStore],
  templateUrl: './backlog-page.html',
  styleUrl: './backlog-page.css',
})
export class BacklogPage {
  readonly key = input.required<string>();
  protected readonly store = inject(BacklogStore);
  private readonly toasts = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  /** "Skip to sprints" as this page's own address, so a middle click or Copy link keeps to the backlog (a bare fragment resolves against the base, `/`). */
  protected readonly skipHref = computed(() =>
    this.location.prepareExternalUrl(
      `/projects/${encodeURIComponent(this.key())}/backlog#wl-sprints-pane`,
    ),
  );
  protected readonly retry = new Retry();
  /** Planning needs the right to work in the project, and no archive (M7 decision 17): the quick-add and, later, the handles, Move to and the sprint actions follow it. */
  protected readonly mayPlan = computed(() => mayWork(this.store.project()));
  /** The key of the issue the quick-add just added: "Added FLT-12.", a link to it (it may sit on a page of the backlog not loaded: plan decision 34). */
  protected readonly added = signal<string | null>(null);
  /** An add is on its way: Enter again sends nothing. */
  protected readonly busy = signal(false);
  protected readonly backlog = computed(() => this.store.lists().get('backlog') ?? []);
  /** Each open sprint with its rows and whether it has more. */
  protected readonly sprintLists = computed(() => {
    const lists = this.store.lists();
    const cursors = this.store.cursors();
    return (this.store.sprints()?.sprints ?? []).map((sprint) => ({
      number: sprint.number,
      name: sprint.name,
      items: lists.get(sprint.number) ?? [],
      hasMore: (cursors.get(sprint.number) ?? null) !== null,
    }));
  });
  /** The empty sprint pane's picture: a quiet meter, three days gone (backlog-c frame 02). */
  protected readonly ghostBars = [
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
  ];
  private readonly quickAdd = viewChild(QuickAdd);

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another project: nothing said about the last one, and its add no longer blocks this one, nor does a Try again for it.
        this.added.set(null);
        this.busy.set(false);
        this.retry.forget();
        void this.store.load(key);
      });
    });
  }

  /** Moves issues and says what went wrong (plan decision 27): a refused move puts the lists back as the server has them, and its sentence is a toast; a move given up says nothing. The rows' drag, Alt+Arrow and Move to call it (plan Task 13). */
  async move(keys: readonly string[], to: ListId, place: Place): Promise<PlanOutcome> {
    const outcome = await this.store.place(keys, to, place);
    if (!outcome.ok && outcome.reason !== 'dropped')
      this.toasts.show(PLAN_MESSAGES[outcome.reason]);
    return outcome;
  }

  protected async add(title: string): Promise<void> {
    if (this.busy()) return;
    const key = this.key();
    this.busy.set(true);
    try {
      const result = await this.store.add(title);
      // The person moved to another project meanwhile: this answer is not about what they see.
      if (this.key() !== key) return;
      if (!result.ok) {
        this.added.set(null);
        // A 403 or an archived project read the project again: when the quick-add went with it, focus goes to the heading.
        if (!this.mayPlan()) refocusAfterRender(this.injector, this.host);
        this.toasts.show(addRefusal(result));
        return;
      }
      this.toasts.dismiss();
      this.quickAdd()?.clear(title);
      this.added.set(result.data.key);
    } finally {
      if (this.key() === key) this.busy.set(false);
    }
  }

  protected async more(list: ListId): Promise<void> {
    const loaded = await this.store.more(list);
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
  }

  /** "Skip to sprints" (plan decision 32): focus on the sprint pane's heading, past every backlog row. */
  protected skip(event: Event): void {
    event.preventDefault();
    this.host.querySelector<HTMLElement>('#wl-sprints-pane')?.focus();
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }
}
