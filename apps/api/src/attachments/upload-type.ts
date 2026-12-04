import type { IncomingMessage, ServerResponse } from 'node:http';

export const UPLOAD_TYPE = 'application/octet-stream';
export const POSTER_TYPES: readonly string[] = ['image/png', 'image/jpeg'];

const SENT = Symbol('sentType');
type Marked = IncomingMessage & { [SENT]?: string };

/** The media type the client sent, lower-cased, without its parameters (as `uploadType` kept it). */
export const contentType = (request: IncomingMessage): string =>
  ((request as Marked)[SENT] ?? request.headers['content-type'] ?? '')
    .split(';')[0]!
    .trim()
    .toLowerCase();

// Express matches paths without regard to case or a trailing slash, so this does too.
const UPLOAD = /^\/api\/v1\/issues\/[^/]+\/attachments\/?$/i;
const POSTER = /^\/api\/v1\/attachments\/[^/]+\/poster\/?$/i;
const LINK = /^\/api\/v1\/mcp-files\/[^/]+\/?$/i;

/** Before Nest's body parsers: an upload's, a poster's and an MCP upload link's body is read by its route as a stream, so no JSON or form parser may read it first (and answer its own 413). The sent type is kept on the request and the header says octet-stream, which no parser reads; the route, behind the AuthGuard, answers 415 for any type but its own. */
export function uploadType(request: IncomingMessage, _response: ServerResponse, next: () => void) {
  const path = (request.url ?? '').split('?')[0] ?? '';
  if (
    (request.method === 'POST' && UPLOAD.test(path)) ||
    (request.method === 'PUT' && (POSTER.test(path) || LINK.test(path)))
  ) {
    (request as Marked)[SENT] = request.headers['content-type'] ?? '';
    request.headers['content-type'] = UPLOAD_TYPE;
  }
  next();
}
