import { Injectable, InjectionToken, inject, signal, type Signal } from '@angular/core';
import {
  followSchema,
  forYouSchema,
  releaseSchema,
  type Follow,
  type FollowBody,
  type ForYou,
  type ForYouItem,
  type Release,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';

/** A 204's answer, whatever it carries: the stamp is not read back. */
const IGNORED: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

/** The foot lines of the view on screen (For you design, "The foot line on the work"), keyed by issue, as its store read them: the board, the issue list, the backlog and Ideas provide it, and their cards and rows read their own. */
export const FOOT_LINES = new InjectionToken<Signal<ReadonlyMap<string, ForYouItem>>>('FOOT_LINES');

/** For you's calls (design "Last look, opened, carried over" and "The read, exactly"). In `session/`, a service area, so the issue's container, the page and the views reach it without a door. Only lazy code imports it: the read's schema is the contracts'. */
@Injectable({ providedIn: 'root' })
export class ForYouClient {
  private readonly api = inject(ApiClient);
  /** A count of this tab's openings and reads, so each knows which came first (a clock may give both one millisecond). */
  private step = 0;
  /** The step at which this tab last showed each issue in a frame (`seen`), by key. */
  private readonly shown = signal<ReadonlyMap<string, number>>(new Map());
  /** The step at which each view's lines were asked for (`forProject`). */
  private readonly asked = new WeakMap<ReadonlyMap<string, ForYouItem>, number>();

  /** Opening is reading: the issue was shown to the person. Fire and forget; a failure changes nothing on the page. Every view's lines read before now take it as opened (`current`). */
  seen(key: string): void {
    this.shown.update((shown) => new Map(shown).set(key, ++this.step));
    void this.api.post(`/issues/${encodeURIComponent(key)}/seen`, {}, IGNORED);
  }

  /** What needs the person and what moved on what they follow, since `since` (the stored look when absent); `visit`, when the page's visit began, keeps a carried-over row opened during it. */
  read(since?: string, visit?: string): Promise<ApiResult<ForYou>> {
    const query =
      (since === undefined ? '' : `?since=${encodeURIComponent(since)}`) +
      (visit === undefined ? '' : `&visit=${encodeURIComponent(visit)}`);
    return this.api.get(`/me/for-you${query}`, forYouSchema);
  }

  /** A view's foot lines (design call 47): Needs you of one project (the board's, the list's, the backlog's, or the open Ideas' own key), uncapped, keyed by issue. A failed read is no line at all: it never fails the view. */
  async forProject(key: string): Promise<ReadonlyMap<string, ForYouItem>> {
    const asked = ++this.step;
    const result = await this.api.get(
      `/me/for-you?project=${encodeURIComponent(key)}`,
      forYouSchema,
    );
    const lines = new Map(result.ok ? result.data.needs.map((item) => [item.issue.key, item]) : []);
    this.asked.set(lines, asked);
    return lines;
  }

  /** A view's lines as they stand now (design "The foot line on the work": opening is reading, anywhere): an issue shown in a frame since they were asked for is opened in place, so its line goes quiet or says the wait, and N passes it; the view's next read takes the server's word again. Lines this client did not read are taken as read before any opening. */
  current(lines: ReadonlyMap<string, ForYouItem>): ReadonlyMap<string, ForYouItem> {
    const asked = this.asked.get(lines) ?? -Infinity;
    let now: Map<string, ForYouItem> | null = null;
    for (const [key, at] of this.shown()) {
      const item = lines.get(key);
      if (item && !item.opened && at > asked)
        (now ??= new Map(lines)).set(key, { ...item, opened: true });
    }
    return now ?? lines;
  }

  /** Whether the person follows the issue, and why (design "Following"). */
  readFollow(key: string): Promise<ApiResult<Follow>> {
    return this.api.get(`/issues/${encodeURIComponent(key)}/follow`, followSchema);
  }

  /** A hand choice: follow, stop, or `default` to take the choice back. */
  follow(key: string, state: FollowBody['state']): Promise<ApiResult<Follow>> {
    return this.api.put(`/issues/${encodeURIComponent(key)}/follow`, { state }, followSchema);
  }

  /** F and the toggle: follows the issue when the person does not, else stops; answers the new state and the choice that puts the old one back for Undo, or the failure. Undo puts back exactly the stored hand choice from before (`default` when there was none), so a stop or a hand follow hidden behind a default reason is never lost. */
  async toggleFollow(
    key: string,
    now: Follow,
  ): Promise<{ ok: true; after: Follow; undo: FollowBody['state'] } | { ok: false }> {
    const result = await this.follow(key, now.following ? 'stop' : 'follow');
    if (!result.ok) return { ok: false };
    const undo = now.hand ?? 'default';
    return { ok: true, after: result.data, undo };
  }

  /** "Nothing to answer" (design "Answered"): releases the mention that waits on the person; answers the previous release time, for Undo. */
  release(key: string): Promise<ApiResult<Release>> {
    return this.api.post(`/issues/${encodeURIComponent(key)}/release`, {}, releaseSchema);
  }

  /** The release's Undo: the previous time written back exactly. */
  undoRelease(key: string, previous: Release['previous']): Promise<ApiResult<null>> {
    return this.api.post(`/issues/${encodeURIComponent(key)}/release/undo`, { previous }, IGNORED);
  }

  /** Stamps the look with the read's own time, once the page drew the whole read. */
  look(readAt: string): Promise<ApiResult<null>> {
    return this.api.post('/me/for-you/look', { readAt }, IGNORED);
  }
}
