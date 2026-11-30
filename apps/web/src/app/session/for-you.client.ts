import { Injectable, inject } from '@angular/core';
import { ApiClient, type Parser } from '../api/api-client';

/** A 204's answer, whatever it carries: the stamp is not read back. */
const IGNORED: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

/** For you's calls (design "Last look, opened, carried over"). In `session/`, a service area, so the issue's container and the views reach it without a door. It imports nothing of `@wilco/contracts`. */
@Injectable({ providedIn: 'root' })
export class ForYouClient {
  private readonly api = inject(ApiClient);

  /** Opening is reading: the issue was shown to the person. Fire and forget; a failure changes nothing on the page. */
  seen(key: string): void {
    void this.api.post(`/issues/${encodeURIComponent(key)}/seen`, {}, IGNORED);
  }
}
