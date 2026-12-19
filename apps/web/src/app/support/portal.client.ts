import { InjectionToken, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { apiErrorSchema, portalFileSchema, type PortalFile } from '@wilco/contracts';
import type { ApiResult, Parser } from '../api/api-client';
import { previewHeader, type Preview } from './preview';

const TIMEOUT_MS = 10_000;
const PREFIX = '/api/v1/portal';

/** Makes the request a file is sent with, so its progress can be read; a spec gives a fake. */
export const PORTAL_XHR = new InjectionToken<() => XMLHttpRequest>('the portal upload request', {
  providedIn: 'root',
  factory: () => () => new XMLHttpRequest(),
});

/** Opens an address of this site as a fresh page, where the tab crosses between the portal and the team's app (a sign-in, a sign-out): whichever side opens next starts from its own session, never one the other left in memory. Replaced in tests. */
export const PORTAL_LOAD = new InjectionToken<(url: string) => void>(
  'the portal’s full page load',
  {
    providedIn: 'root',
    factory: () => (url) => location.assign(url),
  },
);

const OFFLINE = (): ApiResult<never> => ({
  ok: false,
  status: 0,
  error: { statusCode: 0, code: 'offline', message: $localize`The server could not be reached.` },
});

/** The support portal's one client (Customer Service plan, Task 1): `/api/v1/portal` only, never the team's API or session. While a team member previews the portal, every request names the company (and person) in the preview header. A 401 (the session ended) takes the tab to the portal's sign-in and back; a team member without a preview (403 `portal_only_customers`) to the same page, whose footer leads to the team's sign-in. It never throws. */
@Injectable({ providedIn: 'root' })
export class PortalClient {
  private readonly router = inject(Router);
  private readonly makeXhr = inject(PORTAL_XHR);
  /** The tab's preview, set by the portal's store from the address; null for a customer. */
  readonly preview = signal<Preview | null>(null);

  get<T>(path: string, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('GET', path, undefined, parser);
  }

  post<T>(path: string, body: object, parser: Parser<T>): Promise<ApiResult<T>> {
    return this.send('POST', path, body, parser);
  }

  /** A picture's or file's address, its thumbnail's or its original's as a download; in a preview it names the company, as an `<img>` sends no header. */
  fileUrl(id: string, part?: 'thumb' | 'download'): string {
    const preview = this.preview();
    const path = `${PREFIX}/files/${encodeURIComponent(id)}${part ? `/${part}` : ''}`;
    return preview ? `${path}?preview=${encodeURIComponent(previewHeader(preview))}` : path;
  }

  /** Sends one file to a request (its first message, or the message named), reporting its progress from 0 to 1. */
  upload(
    number: number,
    file: File,
    progress: (part: number) => void,
    message?: string,
  ): Promise<ApiResult<PortalFile>> {
    const query = new URLSearchParams({ name: file.name, ...(message ? { message } : {}) });
    return new Promise((done) => {
      const xhr = this.makeXhr();
      xhr.open('POST', `${PREFIX}/requests/${number}/files?${query}`);
      xhr.setRequestHeader('content-type', 'application/octet-stream');
      const preview = this.preview();
      if (preview) xhr.setRequestHeader('x-wilco-preview', previewHeader(preview));
      xhr.timeout = 0;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) progress(event.loaded / event.total);
      };
      xhr.onerror = () => done(OFFLINE());
      xhr.onabort = () => done(OFFLINE());
      xhr.onload = () => {
        let json: unknown = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          // Not JSON: said as below.
        }
        void this.answer(xhr.status, json, portalFileSchema).then(done);
      };
      xhr.send(file);
    });
  }

  private async send<T>(
    method: string,
    path: string,
    body: object | undefined,
    parser: Parser<T>,
  ): Promise<ApiResult<T>> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    const preview = this.preview();
    if (preview) headers['x-wilco-preview'] = previewHeader(preview);
    let response: Response;
    try {
      response = await fetch(`${PREFIX}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return OFFLINE();
    }
    const json: unknown = await response.json().catch(() => null);
    return this.answer(response.status, json, parser);
  }

  private async answer<T>(status: number, json: unknown, parser: Parser<T>): Promise<ApiResult<T>> {
    if (status >= 200 && status < 300) {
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
    const code = error.success ? error.data.code : null;
    if (status === 401 || code === 'portal_only_customers') await this.toSignIn(status === 401);
    return {
      ok: false,
      status,
      error: error.success
        ? { ...(json as object), ...error.data }
        : { statusCode: status, code: 'unknown', message: $localize`Something went wrong.` },
    };
  }

  /** The portal's sign-in, coming back here afterwards when the session ended. */
  private async toSignIn(back: boolean): Promise<void> {
    const here = this.router.url;
    if (here.startsWith('/support/sign-in')) return;
    await this.router.navigateByUrl(
      back ? `/support/sign-in?next=${encodeURIComponent(here)}` : '/support/sign-in',
    );
  }
}
