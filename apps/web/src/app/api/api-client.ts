import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { apiErrorSchema, type ApiError } from '@wilco/contracts';
import { SessionStore } from '../session/session.store';

export interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}
/** A refusal keeps what its code carries beyond the common keys (`as` of `already_linked`, `path` of `link_loop`, `link` of `link_replaced`), unparsed: the caller that knows the code parses it. */
export type Refusal = ApiError & Readonly<Record<string, unknown>>;
export type ApiResult<T> =
  { ok: true; status: number; data: T } | { ok: false; status: number; error: Refusal };

const TIMEOUT_MS = 10_000;
const NO_BODY = Symbol('no body');
/** The parser of an answer with no body (a 204): ok, with null data. */
const NOTHING: Parser<null> = { safeParse: () => ({ success: true, data: null }) };

/** The one client of /api/v1 (`SessionClient` keeps /me and the auth routes). It never throws. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);

  get<T>(path: string, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('GET', path, undefined, parser);
  }

  post<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('POST', path, body, parser);
  }

  patch<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('PATCH', path, body, parser);
  }

  put<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('PUT', path, body, parser);
  }

  /** A 204 has no body: it is ok with null data. A versioned removal sends its version and reads the answer (`DELETE /projects/:key/environments/:id`). */
  delete<T = null>(path: string, body?: object, parser?: Parser<T>): Promise<ApiResult<T>> {
    return this.send('DELETE', path, body, parser ?? (NOTHING as Parser<T>));
  }

  private async send<T>(
    method: string,
    path: string,
    body: object | undefined,
    parser: Parser<T>,
  ): Promise<ApiResult<T>> {
    let response: Response;
    try {
      response = await fetch(`/api/v1${path}`, {
        method,
        ...(body === undefined
          ? {}
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return {
        ok: false,
        status: 0,
        error: {
          statusCode: 0,
          code: 'offline',
          message: $localize`The server could not be reached.`,
        },
      };
    }
    // A body that is not JSON (a proxy's error page) is not "offline": the server answered.
    const json: unknown = await response.json().catch(() => NO_BODY);
    const { status } = response;
    // The session ended: read it again (nobody is signed in now) and sign in, coming back to this page afterwards.
    if (status === 401) {
      await this.session.refresh();
      const here = this.router.url;
      if (!here.startsWith('/sign-in')) {
        await this.router.navigateByUrl(`/sign-in?returnUrl=${encodeURIComponent(here)}`);
      }
    }
    if (response.ok) {
      const parsed = parser.safeParse(json);
      if (parsed.success) return { ok: true, status, data: parsed.data };
      return {
        ok: false,
        status,
        error: {
          statusCode: status,
          code: 'bad_response',
          message: $localize`Something went wrong.`,
        },
      };
    }
    const error = apiErrorSchema.safeParse(json);
    // A role changed since the page loaded: read the rules again so the controls show it.
    if (status === 403 && error.success && error.data.code === 'forbidden') {
      await this.session.refresh();
    }
    return {
      ok: false,
      status,
      error: error.success
        ? { ...(json as object), ...error.data }
        : { statusCode: status, code: 'unknown', message: $localize`Something went wrong.` },
    };
  }
}
