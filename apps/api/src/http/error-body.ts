import { STATUS_CODES, type ServerResponse } from 'node:http';

// The bodies that more than one path answers, so REST and MCP (and MCP's HTTP 429 and its tool-call 429) say the same thing.
export const NO_ROLE = {
  statusCode: 403,
  code: 'no_organisation_role',
  message: 'You have no role in this organisation.',
};
export const RATE_LIMITED = {
  statusCode: 429,
  code: 'rate_limited',
  message: 'Too many requests. Try again in a minute.',
};

// Writes one of wilco's own error bodies, as the error filter and the middleware outside Nest (the body limit of /api/auth, the /mcp mount) send them.
export function sendError(
  response: ServerResponse,
  body: { statusCode: number; code: string; message: string; [key: string]: unknown },
): void {
  response.statusCode = body.statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

// The body for a status with no code of its own: its reason phrase, never the exception's message, so nothing internal leaks. 401 is named for what it means here.
export function genericBody(statusCode: number): {
  statusCode: number;
  code: string;
  message: string;
} {
  const phrase = statusCode === 401 ? 'Unauthenticated' : (STATUS_CODES[statusCode] ?? 'Error');
  const message = phrase.charAt(0) + phrase.slice(1).toLowerCase();
  return { statusCode, code: message.toLowerCase().replaceAll(/\W+/g, '_'), message };
}
