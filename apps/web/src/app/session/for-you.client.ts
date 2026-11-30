import { Injectable, inject } from '@angular/core';
import { forYouSchema, type ForYou } from '@wilco/contracts';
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

  /** Stamps the look with the read's own time, once the page drew the whole read. */
  look(readAt: string): Promise<ApiResult<null>> {
    return this.api.post('/me/for-you/look', { readAt }, IGNORED);
  }
}
