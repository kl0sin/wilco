import { Injectable } from '@angular/core';
import type { AuthMethods, Me } from '@wilco/contracts/access';

export type DevSignInResult = 'ok' | 'not_invited' | 'user_disabled' | 'failed';
/** What a click on a link came to; `off` when this server has no links. */
export type LinkSignInResult =
  'ok' | 'link_expired' | 'name_required' | 'cannot_sign_in' | 'off' | 'failed';

const TIMEOUT_MS = 5000;

/** The schemas, loaded beside the request (null when their chunk does not load): a static import would put zod in the initial bundle (about 50 kB, measured; scripts/initial-bundle.mjs keeps it out). The first visit fetches the same bytes in one more request, which the landing page's chunks share. */
const schemas = () => import('@wilco/contracts/access').catch(() => null);

/** The only place that calls the sign-in and session routes. */
@Injectable({ providedIn: 'root' })
export class SessionClient {
  /** The signed-in person; null on 401 (nobody signed in); 'customer' when the session is a customer's, whom the API refuses everywhere but the support portal (403 `portal_only`); 'error' on any other answer, a body that does not parse, or no answer. */
  async me(): Promise<Me | null | 'customer' | 'error'> {
    const loading = schemas();
    try {
      const response = await fetch('/api/v1/me', { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 401) return null;
      // Read by hand: the schemas stay out of the initial bundle.
      if (response.status === 403)
        return (await codeOf(response)) === 'portal_only' ? 'customer' : 'error';
      if (!response.ok) return 'error';
      const parsed = (await loading)?.meSchema.safeParse(await response.json());
      return parsed?.success ? parsed.data : 'error';
    } catch {
      return 'error';
    }
  }

  /** The ways in this server offers; null when they could not be read (any other answer than 200, a body that does not parse, or no answer), which is not the same as none. */
  async methods(): Promise<AuthMethods | null> {
    const loading = schemas();
    try {
      const response = await fetch('/api/v1/auth/methods', {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const parsed = (await loading)?.authMethodsSchema.safeParse(await response.json());
      return parsed?.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async devSignIn(email: string, name: string): Promise<DevSignInResult> {
    try {
      const response = await post('/api/auth/dev/sign-in', { email, name });
      if (response.ok) return 'ok';
      if (response.status !== 403) return 'failed';
      const code = await codeOf(response);
      if (code === 'not_invited' || code === 'domain_not_allowed') return 'not_invited';
      return code === 'user_disabled' ? code : 'failed';
    } catch {
      return 'failed';
    }
  }

  /** Asks for a sign-in link by email, which opens `callbackURL` after sign-in. Whether the server took it; it never says what it did with the address. */
  async emailLink(email: string, callbackURL = '/'): Promise<boolean> {
    const ask = (to: string) => post('/api/auth/sign-in/magic-link', { email, callbackURL: to });
    try {
      const response = await ask(callbackURL);
      // Better Auth refuses an address of ours with an unusual character in it: the link then opens the app's start.
      return response.status === 403 && callbackURL !== '/' ? (await ask('/')).ok : response.ok;
    } catch {
      return false;
    }
  }

  /** The click on the page a link opens; `as`, the address that page shows; `name` for somebody new. */
  async linkSignIn(token: string, as: string | null, name?: string): Promise<LinkSignInResult> {
    try {
      const response = await post('/api/v1/sign-in/link', {
        token,
        ...(as ? { as } : {}),
        ...(name ? { name } : {}),
      });
      if (response.ok) return 'ok';
      if (response.status === 404) return 'off';
      // A token that cannot be one.
      if (response.status === 422) return 'link_expired';
      const code = await codeOf(response);
      return code === 'link_expired' || code === 'name_required' || code === 'cannot_sign_in'
        ? code
        : 'failed';
    } catch {
      return 'failed';
    }
  }

  /** Where to continue at Google, or null when the API does not give an address. Google sends the person back to `callbackURL`, a path of this app. */
  async googleUrl(callbackURL = '/'): Promise<string | null> {
    try {
      const response = await post('/api/auth/sign-in/social', {
        provider: 'google',
        callbackURL,
        errorCallbackURL: '/sign-in',
      });
      if (!response.ok) return null;
      const body: unknown = await response.json();
      const url = typeof body === 'object' && body !== null && 'url' in body ? body.url : null;
      return typeof url === 'string' ? url : null;
    } catch {
      return null;
    }
  }

  /** Whether the server confirmed the sign-out. */
  async signOut(): Promise<boolean> {
    try {
      return (await post('/api/auth/sign-out', {})).ok;
    } catch {
      return false;
    }
  }
}

/** The refusal's code, or null when the body has none. */
async function codeOf(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch(() => null);
  return typeof body === 'object' && body !== null && 'code' in body ? body.code : null;
}

function post(url: string, body: object): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
