import type { CallToolResult } from '@modelcontextprotocol/server';
import { HttpException, type Logger } from '@nestjs/common';
import { NOT_VALID } from '../http/api-error.js';
import { loggable } from '../http/loggable.js';

export type ToolOutcome = {
  text: string;
  structured: Record<string, unknown>;
  image?: { data: string; mimeType: string }; // get_attachment's picture, after the text
};

type ErrorBody = {
  code: string;
  message: string;
  fields?: Record<string, string>;
  version?: number;
  as?: string; // already_linked: how the two issues are linked now
  path?: string[]; // link_loop: the chain of blockers the link would close
  idea?: { key: string; title: string }; // delivers_another, epic_delivers: the idea the work already builds
};

// What the model is told to do after each coded error (decision 15 of this plan). Errors a tool raises itself carry the whole sentence in their message and have no entry. `read` is the tool that gives the current version: get_issue, or get_comment for the comment tools (comments plan, decision 7).
const NEXT: Record<string, (body: ErrorBody, read: string) => string> = {
  project_not_found: () => 'Call list_projects to see the keys you can use.',
  issue_not_found: () => 'Check the key, or call search_issues.',
  // Without a version the error carries its own next step (add_attachment's description).
  version_conflict: (body, read) =>
    body.version === undefined
      ? ''
      : `Call ${read}, then apply your change to version ${body.version}.`,
  invalid_cursor: () => 'Start again without a cursor.',
  // The service's own sentence names no field, so the step after it does; a tool's own sentence names each field it refuses (customRefusal), so none is named twice (minors round 3).
  validation_failed: (body) =>
    body.message === NOT_VALID
      ? `Check these fields: ${Object.keys(body.fields ?? {}).join(', ')}.`
      : '',
  id_conflict: () => 'Leave out id.',
  transition_not_allowed: () => 'Call get_issue to see the moves allowed now.',
  forbidden: () => 'Your token or your role does not allow this.',
  project_importing: () => 'Try again once the import has finished.',
  project_archived: () => 'Nothing in it can be changed; read tools still work.',
  comment_not_found: () => 'Check the id, or call list_comments.',
  comment_deleted: () => 'The comment was deleted; nothing can change it.',
  link_not_found: () => 'Check the keys, or call get_issue for its links.',
  already_linked: () => 'Call unlink_issues first to change how they are linked.',
  link_loop: () =>
    'The chain of blockers in path already leads back; link the other way or not at all.',
  link_loop_unchecked: () =>
    'The chain of blockers is too long to check; link fewer issues by blocks.',
  ideas_board_not_found: () => 'The organisation has no Ideas board you can read.',
  attachment_not_found: () => 'Check the id: get_issue lists the files of an issue.',
  kind_not_allowed: () =>
    "The name's ending must match what the file is: PNG, JPEG, GIF, WebP, PDF, MP4, WebM, QuickTime, text, CSV, JSON, ZIP or an office file.",
  undo_expired: () => 'The file is gone for good.',
  delivers_another: (body) =>
    `It delivers ${body.idea?.key ?? 'another idea'} now; call unlink_issues on that pair first.`,
};

// The services name fields by their own keys; the model is told the argument names it sent.
export const FIELD_ARGS: Record<string, string> = {
  assigneeId: 'assignee',
  parentId: 'parent',
  typeId: 'type',
  toStatusId: 'to',
};

const INTERNAL = 'Internal error. Try again later.';

// The body of a coded HttpException, its fields renamed to the tool's arguments; null for any other error.
function codedBody(error: unknown): ErrorBody | null {
  if (!(error instanceof HttpException)) return null;
  const response = error.getResponse() as Record<string, unknown> | string;
  if (typeof response !== 'object' || response === null) return null;
  const { code, message, fields, version, as, path, idea } = response;
  if (typeof code !== 'string' || typeof message !== 'string') return null;
  const body: ErrorBody = { code, message };
  if (typeof fields === 'object' && fields !== null)
    body.fields = Object.fromEntries(
      Object.entries(fields as Record<string, string>).map(([key, value]) => [
        FIELD_ARGS[key] ?? key,
        value,
      ]),
    );
  if (typeof version === 'number') body.version = version;
  if (typeof as === 'string') body.as = as;
  if (Array.isArray(path) && path.every((key) => typeof key === 'string')) body.path = path;
  if (typeof idea === 'object' && idea !== null) body.idea = idea as { key: string; title: string };
  return body;
}

// What a token limited to some projects adds to a not-found answer (MCP connect, delivery A1): the same words for a key that does not exist and one outside the limit, so the answer never tells them apart.
const OUTSIDE = ", or outside this token's projects.";
const NOT_FOUND_IN_LIMIT: ReadonlySet<string> = new Set(['project_not_found', 'issue_not_found']);

// A coded error as an isError result that says what to do next; anything else answered as an internal error whose message never reaches the client. Logged with its stack, as the REST error filter does: every uncoded error and every status of 500 or more. `limited`: the token has a project limit.
export function toolError(
  error: unknown,
  logger: Logger,
  read = 'get_issue',
  limited = false,
): CallToolResult {
  let body = codedBody(error);
  if (!body || (error instanceof HttpException && error.getStatus() >= 500))
    logger.error(loggable(error));
  if (!body) body = { code: 'internal_error', message: INTERNAL };
  if (limited && NOT_FOUND_IN_LIMIT.has(body.code))
    body.message = `${body.message.replace(/\.$/, '')}${OUTSIDE}`;
  const next = NEXT[body.code]?.(body, read) ?? '';
  // A message the service wrote without a full stop ("Project not found") gets one before the next step.
  const said = next === '' || /[.!?:]$/.test(body.message) ? body.message : `${body.message}.`;
  return {
    isError: true,
    content: [{ type: 'text', text: `${said} ${next}`.trim() }],
    structuredContent: { error: body },
  };
}

// Runs one tool call: its outcome becomes text plus structured content, a coded HttpException an isError result that says what to do next, anything else a logged internal error whose message never reaches the client.
export async function runTool(
  work: () => Promise<ToolOutcome>,
  logger: Logger,
  read = 'get_issue',
  limited = false,
): Promise<CallToolResult> {
  try {
    const { text, structured, image } = await work();
    return {
      content: [{ type: 'text', text }, ...(image ? [{ type: 'image' as const, ...image }] : [])],
      structuredContent: structured,
    };
  } catch (error) {
    return toolError(error, logger, read, limited);
  }
}
