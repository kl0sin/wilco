/** For specs only: answers `fetch` by method and path, and records what was sent. */
export type Reply = { status: number; body?: unknown } | 'offline';
export interface Call {
  method: string;
  path: string;
  body: unknown;
}

const PREFIX = '/api/v1';

export function fakeServer(routes: Record<string, Reply | readonly Reply[]>): {
  fetch: typeof fetch;
  calls: Call[];
} {
  const calls: Call[] = [];
  const served = new Map<string, number>();
  const fake = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = (init?.method ?? 'GET').toUpperCase();
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const path = url.startsWith(PREFIX) ? url.slice(PREFIX.length) : url;
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    calls.push({ method, path, body });
    const key = `${method} ${path}`;
    const route = routes[key];
    let reply: Reply;
    if (route === undefined) {
      reply = { status: 404, body: { statusCode: 404, code: 'not_found', message: 'Not Found' } };
    } else if (Array.isArray(route)) {
      const list = route as readonly Reply[];
      const index = served.get(key) ?? 0;
      served.set(key, index + 1);
      reply = list[Math.min(index, list.length - 1)] ?? 'offline';
    } else {
      reply = route as Reply;
    }
    if (reply === 'offline') throw new TypeError('Failed to fetch');
    const text =
      reply.body === undefined
        ? null
        : typeof reply.body === 'string'
          ? reply.body
          : JSON.stringify(reply.body);
    return new Response(text, {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  };
  return { fetch: fake as typeof fetch, calls };
}

/** The calls without those whose path ends in `/<route>`: a request the view sends in the background (For you's `seen` stamp on opening an issue) is left out of a spec that compares the whole list (For you plan call 3). */
export function callsBut(calls: readonly Call[], route: string): Call[] {
  return calls.filter((call) => !call.path.endsWith(`/${route}`));
}
