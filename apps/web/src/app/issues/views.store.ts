import {
  Injectable,
  Injector,
  PendingTasks,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  projectViewListSchema,
  projectViewSchema,
  type ProjectView,
  type ViewPage,
} from '@wilco/contracts';
import { ApiClient, type ApiResult } from '../api/api-client';
import { trackPending } from '../api/pending';
import { VIEW_WORDS } from './view-words';
import { SessionStore } from '../session/session.store';
import { ToastService } from '../toasts/toast.service';
import { announcePolitely } from '../ui/atoms/announce';
import { focusHeading } from '../ui/atoms/retry';

/** The refusals that mean the person's list is stale: someone else changed or removed the view. */
const STALE = new Set(['view_changed', 'view_not_found']);

/** A view's page as the router links it: the organisation's Ideas (`key` is `orgIdeas`) at `/ideas`, a project's own Ideas under the project (Ideas per project design, "The web"). */
export const VIEW_PATH: Record<ViewPage, (key: string, orgIdeas: string | null) => string[]> = {
  issues: (key) => ['/projects', key, 'issues'],
  backlog: (key) => ['/projects', key, 'backlog'],
  board: (key) => ['/projects', key, 'board'],
  ideas: (key, orgIdeas) => (key === orgIdeas ? ['/ideas'] : ['/projects', key, 'ideas']),
};

/** A view's own address: its page with its saved query and `view`. `orgIdeas`: the organisation's Ideas' key. */
export function viewLink(
  key: string,
  view: Pick<ProjectView, 'id' | 'page' | 'query'>,
  orgIdeas: string | null = null,
) {
  const queryParams: Record<string, string | string[]> = {};
  for (const [name, value] of new URLSearchParams(view.query)) {
    const held = queryParams[name];
    queryParams[name] = held === undefined ? value : [held, value].flat();
  }
  return {
    commands: VIEW_PATH[view.page](key, orgIdeas),
    queryParams: { ...queryParams, view: view.id },
  };
}

export { VIEW_WORDS } from './view-words';

/** The saved views of the projects shown, per person and project, read when a project's nav shows it and again after each act (design 2026-11-30-wilco-views, "One list"); and the acts every place shares (the sidebar's menu, the Showing line), each with its toast and Undo. Root, reached only from deferred and lazy code. Requests run as pending tasks. */
@Injectable({ providedIn: 'root' })
export class ViewsStore {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly toasts = inject(ToastService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly lists = signal<ReadonlyMap<string, readonly ProjectView[]>>(new Map());
  private readonly asked = new Set<string>();
  /** The places whose list could not be read: a page then reads as if no view were asked for, and the next `ensure` reads again. */
  private readonly failedLists = signal<ReadonlySet<string>>(new Set());
  private readonly person = computed(() => this.session.person()?.id ?? '');
  /** The view the sidebar's Rename asked the Showing line to rename. */
  readonly renaming = signal<string | null>(null);

  private id(key: string): string {
    return `${this.person()}:${key}`;
  }

  /** The project's views in their order, null until read. */
  views(key: string): readonly ProjectView[] | null {
    return this.lists().get(this.id(key)) ?? null;
  }

  /** The place's list could not be read (and has not been since). */
  failed(key: string): boolean {
    return this.failedLists().has(this.id(key));
  }

  /** Reads once per person and project, and again after a failed read. */
  ensure(key: string): Promise<void> {
    if (this.asked.has(this.id(key))) return Promise.resolve();
    this.asked.add(this.id(key));
    return this.load(key);
  }

  load(key: string): Promise<void> {
    const id = this.id(key);
    return trackPending(this.tasks, async () => {
      const result = await this.api.get(
        `/projects/${encodeURIComponent(key)}/views`,
        projectViewListSchema,
      );
      const failed = new Set(this.failedLists());
      if (result.ok) {
        this.lists.update((lists) => new Map(lists).set(id, result.data));
        failed.delete(id);
      } else if (!this.lists().has(id)) {
        failed.add(id);
        this.asked.delete(id);
      }
      this.failedLists.set(failed);
    });
  }

  private async write<T>(key: string, send: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
    const result = await trackPending(this.tasks, send);
    // A stale list is read again on its refusal too, so the next try is made at the version someone else left.
    if (result.ok || STALE.has(result.error.code)) await this.load(key);
    return result;
  }

  /** What a refused act says: someone else changed or removed the view meanwhile, else `failed`. */
  refusal(code: string, name: string, failed: string = VIEW_WORDS.failed): string {
    if (code === 'view_changed') return VIEW_WORDS.changedMeanwhile(name);
    if (code === 'view_not_found') return VIEW_WORDS.removed;
    return failed;
  }

  private path(key: string, rest = ''): string {
    return `/projects/${encodeURIComponent(key)}/views${rest}`;
  }

  create(key: string, page: ViewPage, name: string, query: string) {
    return this.write(key, () =>
      this.api.post(this.path(key), { page, name, query }, projectViewSchema),
    );
  }

  change(key: string, view: ProjectView, patch: { name?: string; query?: string }) {
    return this.write(key, () =>
      this.api.patch(
        this.path(key, `/${view.id}`),
        { version: view.version, ...patch },
        projectViewSchema,
      ),
    );
  }

  /** Puts the list in a new order at once, for the rows to slide before the answer (the answer reads it again). */
  place(key: string, ids: readonly string[]): void {
    const id = this.id(key);
    const views = this.lists().get(id);
    if (!views) return;
    const placed = ids.flatMap((each) => views.filter((view) => view.id === each));
    this.lists.update((lists) => new Map(lists).set(id, placed));
  }

  reorder(key: string, ids: readonly string[]) {
    return this.write(key, () =>
      this.api.put(this.path(key, '/order'), { ids }, projectViewListSchema),
    );
  }

  /** Removes a view with no toast of its own: the Undo of a save. */
  discard(key: string, id: string, version: number) {
    return this.write(key, () => this.api.delete(this.path(key, `/${id}?version=${version}`)));
  }

  /** Removes the view for everyone; the toast offers Undo, which puts back the same view, unless it changed meanwhile. Removing the open view first moves the page to the same filters without `view`. */
  async remove(key: string, project: string, view: ProjectView): Promise<boolean> {
    if (new URLSearchParams(location.search).get('view') === view.id)
      await this.router.navigate([], { queryParams: { view: null }, queryParamsHandling: 'merge' });
    const result = await this.write(key, () =>
      this.api.delete(this.path(key, `/${view.id}?version=${view.version}`)),
    );
    if (!result.ok) {
      this.toasts.show(this.refusal(result.error.code, view.name, VIEW_WORDS.notRemoved));
      return false;
    }
    this.toasts.show(VIEW_WORDS.removedFor(view.name), 'done', undefined, {
      label: $localize`Undo`,
      run: () =>
        void this.undo(key, project, view.id, view.name, VIEW_WORDS.undoRestored(view.name), () =>
          this.api.post(
            this.path(key, `/${view.id}/restore`),
            { version: view.version + 1 },
            projectViewSchema,
          ),
        ),
    });
    return true;
  }

  /** Sends an Undo and says what it did, politely; a refusal says why in a toast. `then` runs after a done Undo (the navigation it causes). Focus never rests on the body: the Undo button goes with its toast, so focus waits on the page's heading, then lands on the view's sidebar row when it is drawn. */
  async undo<T>(
    key: string,
    project: string,
    id: string,
    name: string,
    said: string,
    send: () => Promise<ApiResult<T>>,
    then?: () => Promise<unknown>,
  ): Promise<boolean> {
    this.focusPage();
    const parked = document.activeElement;
    this.toasts.dismiss();
    const result = await this.write(key, send);
    if (result.ok) {
      await then?.();
      announcePolitely(this.injector, said);
    } else
      this.toasts.show(
        result.error.code === 'view_name_taken'
          ? VIEW_WORDS.undoTaken(name, project)
          : VIEW_WORDS.undoChanged(name),
      );
    afterNextRender(
      () => {
        const at = document.activeElement;
        // The person put focus somewhere else meanwhile: it stays there.
        if (at && at !== parked && at !== document.body && at.isConnected) return;
        const row = document.querySelector<HTMLElement>(
          `#wl-sidebar [data-view="${CSS.escape(id)}"] a`,
        );
        if (row && !row.closest('[inert]')) row.focus();
        else this.focusPage();
      },
      { injector: this.injector },
    );
    return result.ok;
  }

  private focusPage(): void {
    focusHeading(document.querySelector<HTMLElement>('main') ?? document.body);
  }

  /** Copies an address (the page's, or a view's) and says so. */
  async copy(path: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      this.toasts.show(VIEW_WORDS.copied, 'done');
    } catch {
      this.toasts.show(VIEW_WORDS.notCopied);
    }
  }
}
