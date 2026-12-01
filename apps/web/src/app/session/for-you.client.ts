import { Injectable, inject } from '@angular/core';
import {
  followSchema,
  forYouSchema,
  releaseSchema,
  type Follow,
  type FollowBody,
  type ForYou,
  type Release,
} from '@wilco/contracts';
import { ApiClient, type ApiResult, type Parser } from '../api/api-client';

/** A 204's answer, whatever it carries: the stamp is not read back. */
const IGNORED: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

/** For you's calls (design "Last look, opened, carried over" and "The read, exactly"). In `session/`, a service area, so the issue's container, the page and the views reach it without a door. Only lazy code imports it: the read's schema is the contracts'. */
@Injectable({ providedIn: 'root' })
export class ForYouClient {
  private readonly api = inject(ApiClient);

  /** Opening is reading: the issue was shown to the person. Fire and forget; a failure changes nothing on the page. */
  seen(key: string): void {
    void this.api.post(`/issues/${encodeURIComponent(key)}/seen`, {}, IGNORED);
  }

  /** What needs the person and what moved on what they follow, since `since` (the stored look when absent); `visit`, when the page's visit began, keeps a carried-over row opened during it. */
  read(since?: string, visit?: string): Promise<ApiResult<ForYou>> {
    const query =
      (since === undefined ? '' : `?since=${encodeURIComponent(since)}`) +
      (visit === undefined ? '' : `&visit=${encodeURIComponent(visit)}`);
    return this.api.get(`/me/for-you${query}`, forYouSchema);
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
