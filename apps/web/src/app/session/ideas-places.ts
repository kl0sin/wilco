import { Injectable, PendingTasks, afterNextRender, inject, Injector } from '@angular/core';
import { NavigationStart, RedirectCommand, Router } from '@angular/router';
import type { IdeasPlace } from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';
import { trackPending } from '../api/pending';
import { ToastService } from '../toasts/toast.service';
import { SessionStore } from './session.store';

/** Every Ideas the person reads (`Me.ideasBoards`, Ideas per project design, "The API"): the organisation's first. Read by lazy code only, so the shell's eager share stays as it is. */
export function ideasPlaces(session: SessionStore): readonly IdeasPlace[] {
  return session.me()?.ideasBoards ?? [];
}

/** The project's own Ideas while it is live: its row in the project's pages and its page read this. */
export function ideasOfProject(places: readonly IdeasPlace[], key: string): IdeasPlace | null {
  return places.find((place) => place.parentKey === key && !place.archived) ?? null;
}

/** The project a project's Ideas belongs to, by the Ideas' own key (`DSPI` → `DSP`); null for any other key, the organisation's Ideas included. */
export function parentOf(places: readonly IdeasPlace[], key: string | null): string | null {
  return places.find((place) => place.key === key)?.parentKey ?? null;
}

/** Whether a key is an idea's, known before the issue is read: its project is exactly the organisation's Ideas or a project's Ideas the person reads, never a guess from the key's letters (`DSPI-1` is an idea where DSPI is Dispatch's Ideas, `IDEAS-1` is not beside the board IDEA). */
export function isIdeaKey(session: SessionStore, key: string): boolean {
  const project = key.replace(/-[0-9]+$/, '');
  return project === session.ideasBoard()?.key || parentOf(ideasPlaces(session), project) !== null;
}

/** The start's answer: the Ideas' key and the version its Undo archives at. */
interface Started {
  key: string;
  version: number;
}
const STARTED: Parser<Started> = {
  safeParse: (data) => {
    const body = data as Partial<Started> | null;
    return typeof body?.key === 'string' && typeof body.version === 'number'
      ? { success: true, data: { key: body.key, version: body.version } }
      : { success: false };
  },
};
/** The archive's answer is not read: the session is read again instead. */
const ANY: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

/** What a refused start says. */
export function startRefusal(code: string, project: string): string {
  if (code === 'ideas_key_taken') return $localize`No key is free for ${project}:project:'s ideas.`;
  if (code === 'project_archived')
    return $localize`${project}:project: is archived: its Ideas can start once it is unarchived.`;
  return $localize`Ideas for ${project}:project: were not started. Try again.`;
}

/**
 * Starting a project's Ideas (Ideas per project design, "Switching on"), the one act Settings › General and the page's empty state share: `POST /projects/:key/ideas`, the session read again (its `ideasBoards` draws the project's Ideas row), then the project's Ideas page with the caret in the adder, and the toast "Ideas started for {project}." with Undo. Undo archives the Ideas at the version the start answered, reads the session again, returns to Settings and says "Ideas for {project} archived.", focus on Settings' Start (else its heading), never the body. Root, so the toast's Undo outlives the page it was shown on. Requests run as pending tasks.
 */
@Injectable({ providedIn: 'root' })
export class IdeasStart {
  private readonly api = inject(ApiClient);
  private readonly tasks = inject(PendingTasks);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly toasts = inject(ToastService);
  private readonly injector = inject(Injector);

  /** Answers the refusal's sentence, or null once the Ideas page is open. */
  start(project: { key: string; name: string }): Promise<string | null> {
    return trackPending(this.tasks, async () => {
      const result: ApiResult<Started> = await this.api.post(
        `/projects/${encodeURIComponent(project.key)}/ideas`,
        {},
        STARTED,
      );
      if (!result.ok) return startRefusal(result.error.code, project.name);
      await this.session.refresh();
      // Every completed navigation clears the toasts: the toast comes once the page is there.
      await this.router.navigate(['/projects', project.key, 'ideas'], {
        state: { [ADDER]: true },
      });
      this.toasts.show($localize`Ideas started for ${project.name}:project:.`, 'done', undefined, {
        label: $localize`Undo`,
        run: () => void this.undo(project, result.data),
      });
      return null;
    });
  }

  private undo(project: { key: string; name: string }, ideas: Started): Promise<void> {
    return trackPending(this.tasks, async () => {
      // The Undo button goes with its toast: focus waits on the page's heading meanwhile.
      this.focusPage();
      this.toasts.dismiss();
      const result = await this.api.post(
        `/projects/${encodeURIComponent(ideas.key)}/archive`,
        { version: ideas.version },
        ANY,
      );
      if (!result.ok) {
        this.toasts.show(
          $localize`Ideas for ${project.name}:project: were not archived. Try again.`,
        );
        return;
      }
      await this.session.refresh();
      await this.router.navigate(['/projects', project.key, 'settings']);
      this.toasts.show($localize`Ideas for ${project.name}:project: archived.`, 'done');
      // Settings reads the project first: focus waits on its heading, then goes to Start once it is drawn, unless the person moved it meanwhile or left.
      afterNextRender(() => this.focusPage(), { injector: this.injector });
      const parked = () => document.activeElement?.matches('main h1') ?? false;
      const drawn = new MutationObserver(() => {
        const start = document.querySelector<HTMLElement>('[data-ideas-start]');
        if (!start) return;
        stop();
        if (parked() || document.activeElement === document.body) start.focus();
      });
      const left = this.router.events.subscribe((event) => {
        if (event instanceof NavigationStart) stop();
      });
      const stop = () => {
        drawn.disconnect();
        left.unsubscribe();
      };
      drawn.observe(document.body, { childList: true, subtree: true });
    });
  }

  /** The page's h1, made focusable from script only (as `focusHeading`; a service does not import ui/). */
  private focusPage(): void {
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus();
  }
}

/** The navigation state that asks the Ideas page for the caret in its adder, once drawn. */
export const ADDER = 'wilco.ideasAdder';

/** Where a page of an Ideas' own key goes instead (Ideas per project design, "The Ideas' own key" and "Workspace › Ideas"; ideas design, "Where Ideas sits"), or null to stay: the organisation's Ideas' Board and Backlog to its list under its own key (`/projects/IDEA/ideas`, the organisation's list whatever `/ideas` draws); a project's own Ideas' list, Board and Backlog to its project's Ideas, its Members to its project's. Its Settings stays. */
export function ideasRedirect(
  session: SessionStore,
  key: string,
  page: 'issues' | 'board' | 'backlog' | 'members',
): string | null {
  if (key === session.ideasBoard()?.key)
    return page === 'board' || page === 'backlog' ? `/projects/${key}/ideas` : null;
  const parent = parentOf(ideasPlaces(session), key);
  if (parent === null) return null;
  return `/projects/${parent}/${page === 'members' ? 'members' : 'ideas'}`;
}

/** Where an idea is, said when the person reads more than one Ideas (Ideas per project design, "For you"): "in Dispatch's ideas", "in the organisation's ideas"; null with one Ideas, or for a key no Ideas has. */
export function ideasPlaceWords(places: readonly IdeasPlace[], key: string): string | null {
  if (places.length < 2) return null;
  const place = places.find((each) => each.key === key);
  if (!place) return null;
  return place.parentKey === null
    ? $localize`in the organisation's ideas`
    : $localize`in ${place.name}:project:'s ideas`;
}

/** What `/ideas` is for these places (Ideas per project design, "Workspace › Ideas"): a place is the organisation's Ideas whenever it is read (archived too, as today's `/ideas` draws it) and a project's while live. Two or more: the places page, or with a query (filters, `tab=brief`, `view=`, `peek=`) the organisation's list under its own key with that query; one project's: that project's Ideas; the organisation's alone, or none: today's list in place (`'list'`). */
export function ideasEntry(
  places: readonly IdeasPlace[],
  query: boolean,
): 'places' | 'list' | readonly string[] {
  const live = places.filter((place) => place.parentKey === null || !place.archived);
  const organisation = live.find((place) => place.parentKey === null);
  if (live.length > 1)
    return query && organisation ? ['/projects', organisation.key, 'ideas'] : 'places';
  const only = live[0];
  return only?.parentKey ? ['/projects', only.parentKey, 'ideas'] : 'list';
}

/** `/ideas`' match for the places page, decided from the session before anything draws (`ideasEntry`): true for the places page, false for the list route after it, or the other address with the query as it was. A pasted or reloaded address, or Back to one, is replaced, so Back never comes to it again; a click in the app (a saved view's row) keeps the page it came from. Signed out or failed, false: the list route's guard takes the person to sign in. */
export async function placesFirst(
  session: SessionStore,
  router: Router,
): Promise<boolean | RedirectCommand> {
  await session.load();
  if (session.status() !== 'ready') return false;
  const url = router.currentNavigation()?.extractedUrl;
  const entry = ideasEntry(ideasPlaces(session), Object.keys(url?.queryParams ?? {}).length > 0);
  if (entry === 'places') return true;
  if (entry === 'list') return false;
  const query = url ? router.serializeUrl(url).replace(/^[^?#]*/, '') : '';
  const navigation = router.currentNavigation();
  return new RedirectCommand(router.parseUrl(entry.join('/') + query), {
    replaceUrl:
      !router.navigated ||
      navigation?.trigger !== 'imperative' ||
      navigation.extras.replaceUrl === true,
  });
}
