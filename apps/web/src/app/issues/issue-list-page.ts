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
import { refocusAfterRender } from '../ui/atoms/refocus';
import { Retry } from '../ui/atoms/retry';
import { waitSeen } from '../ui/atoms/wait-seen';
import { ToastService } from '../toasts/toast.service';
import { TypeIcon } from '../ui/atoms/type-icon';
import { IssueListStore } from './issue-list.store';
import { IssueList } from './issue-list';
import { mayWork } from './project-role';
import { ButtonDirective } from '../ui/atoms/button';
import { InputDirective } from '../ui/atoms/input';
import { LinkDirective } from '../ui/atoms/link';
import { Icon } from '../ui/atoms/icon';
import { ProjectTile } from '../ui/atoms/project-tile';
import { Page } from '../ui/layout/page';
import { EmptyState } from '../ui/molecules/empty-state';
import { PageHeader } from '../ui/molecules/page-header';
import { PageState } from '../ui/molecules/page-state';

const MORE_FAILED = $localize`More issues could not be loaded. Try again.`;

/** The issue list (issue-list-c frames 02 to 13): one header while loading, failed and ready (the project tile and name, or a waiting tile and the key), the private line and the actions at the heading's top (filters frame 10), then the list, its skeleton, the failure or the empty state. */
@Component({
  selector: 'app-issue-list-page',
  imports: [
    RouterLink,
    ButtonDirective,
    LinkDirective,
    InputDirective,
    TypeIcon,
    ProjectTile,
    Page,
    PageHeader,
    PageState,
    EmptyState,
    IssueList,
    Icon,
  ],
  providers: [IssueListStore],
  host: { '(animationstart)': 'sawWait($event)' },
  templateUrl: './issue-list-page.html',
  styles: `
    app-page-header {
      --page-header-space: var(--space-24);
      --page-header-align: flex-start;
      /* Narrower than this beside Members and the quick-add, the heading breaks inside its words: the actions go under it instead (640 to about 850). */
      --page-header-heading-min: 320px;
    }
    /* The tile on the heading's first line, as the actions are (a long name wraps under it). */
    .heading {
      --issue-list-tile: 48px;
      display: flex;
      align-items: flex-start;
      gap: var(--space-16);
      min-inline-size: 0;
    }
    .heading h1 {
      margin-block-start: var(--space-2);
      min-inline-size: 0;
      overflow-wrap: break-word;
    }
    /* The tile's place while the project is not known: the skeleton while loading, still after a failure. */
    .tile-wait {
      flex-shrink: 0;
      inline-size: var(--issue-list-tile);
      block-size: var(--issue-list-tile);
      border-radius: 30%;
    }
    .tile-wait:not(.wl-skeleton) {
      background: var(--strip-track);
    }
    /* The actions centred on the heading's tile row, and on each other (the 32 px Members beside the 36 px field). */
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-8);
      padding-block-start: var(--space-6);
      min-inline-size: 0;
    }
    /* Shrinks below the field's width when the head wraps at a narrow width, so the field stays inside the gutter. */
    .add-box {
      --quick-add-width: 320px;
      position: relative;
      min-inline-size: 0;
    }
    /* The pill field with its plus inside, at the start: the quick-add until it becomes a molecule. */
    .add {
      position: relative;
      display: block;
      inline-size: var(--quick-add-width);
      max-inline-size: 100%;
      color: var(--text2);
    }
    .add app-icon {
      position: absolute;
      align-items: center;
      inset-block: 0;
      inset-inline-start: var(--space-14);
      margin-block: auto;
      pointer-events: none;
    }
    .add input {
      --input-pad-start: var(--space-36);
    }
    /* Under the field, out of the flow, so the field keeps its place; empty, it takes no room. */
    .added {
      position: absolute;
      inset-block-start: 100%;
      inset-inline-end: 0;
      margin-block-start: var(--space-6);
      margin-inline-end: var(--space-14);
      font-size: var(--fs-small);
      line-height: var(--lh-small);
      white-space: nowrap;
      color: var(--text2);
    }
    /* The private project's line under the heading (filters mockup frame 10): the lock, then "Private." in the text colour. */
    .private {
      margin: 0;
    }
    .private app-icon {
      display: inline-flex;
      vertical-align: calc(-1 * var(--space-2));
      margin-inline-end: var(--space-6);
    }
    .private b {
      color: var(--text);
      font-weight: var(--fw-strong);
    }
    /* Three type tiles, tilted a little, for the issues to come (list frames 04 and 05). */
    .art {
      display: flex;
      gap: var(--space-8);
    }
    .art-tile {
      --art-tile: 38px;
      --art-tilt: 4deg;
      display: grid;
      place-items: center;
      inline-size: var(--art-tile);
      block-size: var(--art-tile);
      border-radius: var(--radius-lg);
      background: var(--card);
      box-shadow: var(--card-shadow);
    }
    .art-tile:first-child {
      rotate: calc(-1 * var(--art-tilt));
    }
    .art-tile:last-child {
      rotate: var(--art-tilt);
    }
    @media (width < 640px) {
      .tools,
      .add-box,
      .add {
        inline-size: 100%;
      }
      .tools {
        padding-block-start: 0;
      }
      .added {
        position: static;
        margin-inline-end: 0;
        text-align: end;
      }
      /* Empty, it takes no room, yet stays a live region in the tree, so the first "Added" is said. */
      .added:empty {
        margin: 0;
      }
    }
  `,
})
export class IssueListPage {
  readonly key = input.required<string>();
  protected readonly store = inject(IssueListStore);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly added = signal('');
  /** A create is on its way: Enter again sends nothing. */
  protected readonly busy = signal(false);
  /** From the caller's role in the project (decision 6), never the session's rules. */
  protected readonly mayAdd = computed(() => mayWork(this.store.project()?.role));
  protected readonly retry = new Retry();
  /** The skeleton came into sight (its delayed fade began): the rows that follow it fade in; a quick answer arrives with the page enter alone (4.2). */
  protected readonly waited = signal(false);
  protected readonly emptyHeading = {
    add: $localize`Start with the first issue`,
    watch: $localize`Nothing here yet`,
  };
  protected readonly emptyLead = {
    add: $localize`No issues yet. Add the first one above.`,
    watch: $localize`Ask a project Admin or Member to add the first issue.`,
  };
  /** Inside the art's aria-hidden box, so never said; translated all the same. */
  protected readonly artTypes = [
    { icon: 'task', name: $localize`Task` },
    { icon: 'bug', name: $localize`Bug` },
    { icon: 'epic', name: $localize`Epic` },
  ] as const;
  /** Where the last page that Show more brought starts: its rows stagger from their own first one. */
  protected readonly batchStart = signal(0);
  private readonly list = viewChild(IssueList);

  constructor() {
    effect(() => {
      const key = this.key();
      untracked(() => {
        // Another project: nothing said about the last one, and its add no longer blocks this one.
        this.added.set('');
        this.busy.set(false);
        this.waited.set(false);
        this.batchStart.set(0);
        // …nor does a Try again still on its way for it hold the failed state up.
        this.retry.forget();
        void this.store.load(key);
      });
    });
  }

  protected async add(field: HTMLInputElement): Promise<void> {
    const title = field.value.trim();
    if (title === '' || this.busy()) return;
    const key = this.key();
    this.busy.set(true);
    try {
      const result = await this.store.add(title);
      // The person moved to another project meanwhile: this answer is not about what they see.
      if (this.key() !== key) return;
      if (!result.ok) {
        this.added.set('');
        // A 403 read the project again: when quick add went with the role, focus goes to the heading.
        if (!this.mayAdd()) refocusAfterRender(this.injector, this.host);
        this.toasts.show(
          result.status === 403
            ? $localize`Only people with access can add issues here.`
            : $localize`The issue was not added. Press Enter to try again.`,
        );
        return;
      }
      this.toasts.dismiss();
      // Not what the person typed meanwhile.
      if (field.value.trim() === title) field.value = '';
      this.added.set($localize`Added ${result.data.key}:key:.`);
    } finally {
      if (this.key() === key) this.busy.set(false);
    }
  }

  protected tryAgain(): void {
    void this.retry.again(() => this.store.load(this.key()));
  }

  protected sawWait(event: AnimationEvent): void {
    if (waitSeen(event) && this.store.state() === 'loading') this.waited.set(true);
  }

  protected async more(): Promise<void> {
    const first = this.store.items().length;
    this.batchStart.set(first);
    const loaded = await this.store.more();
    if (loaded === false) this.toasts.show(MORE_FAILED);
    else if (loaded && this.toasts.message() === MORE_FAILED) this.toasts.dismiss();
    // The last page takes Show more away: focus that had it goes to the first row that arrived.
    if (loaded)
      refocusAfterRender(this.injector, this.host, () => this.list()?.link(first) ?? null);
  }
}
