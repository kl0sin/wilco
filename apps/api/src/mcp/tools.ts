import type { McpServer, ServerContext } from '@modelcontextprotocol/server';
import type { Logger } from '@nestjs/common';
import {
  findUsersInput,
  findUsersOutput,
  getProjectSchemaInput,
  getProjectSchemaOutput,
  listProjectsInput,
  listProjectsOutput,
} from '@wilco/contracts';
import * as z from 'zod/mini';
import type { Access } from '../access/access.js';
import { apiError } from '../http/api-error.js';
import { RATE_LIMITED } from '../http/error-body.js';
import type { Limiter } from '../http/limiter.js';
import type { IssueService } from '../issues/issue.service.js';
import type { MembershipService } from '../people/membership.service.js';
import type { ProjectService } from '../projects/project.service.js';
import { withJsonSchema } from './json-schema.js';
import { cleanClientName, personLines, projectLines, schemaLines } from './text.js';
import { runTool } from './tool-result.js';

export type ToolContext = {
  access: Access; // the token's caller (clientName null), its ability and bindings, built once per request
  userAgent: string | null;
  projects: ProjectService;
  issues: IssueService;
  people: MembershipService;
  calls: Limiter; // the handler's per-token limiter; each tool call counts under `call:<token id>` (decision 6 of this plan)
  logger: Logger;
};

// The 2026-07-28 envelope key a client names itself under; a 2025 client sends no envelope.
const CLIENT_INFO = 'io.modelcontextprotocol/clientInfo';

// The access of one call: the request's, with the client's name from the 2026-07-28 envelope or else the User-Agent (decision 10 of this plan). It counts the call first: past the limit it logs `{ msg: 'mcp rate limited', limiter: 'calls', tokenId, requestId }` at warn and throws the RATE_LIMITED body as an apiError, which runTool answers as a tool error.
export function callAccess(context: ToolContext, ctx: ServerContext): Access {
  const { caller } = context.access;
  const tokenId = caller.credential.id;
  if (!context.calls.hit(`call:${tokenId}`).allowed) {
    context.logger.warn({
      msg: 'mcp rate limited',
      limiter: 'calls',
      tokenId,
      requestId: caller.requestId,
    });
    throw apiError(RATE_LIMITED.statusCode, RATE_LIMITED.code, RATE_LIMITED.message);
  }
  // The envelope's declared type is `{}`, so it is read as a record.
  const info = (ctx.mcpReq.envelope as Record<string, unknown> | undefined)?.[CLIENT_INFO] as
    { name?: unknown } | undefined;
  const clientName = cleanClientName(info?.name) ?? cleanClientName(context.userAgent);
  return { ...context.access, caller: { ...caller, clientName } };
}

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

// Registers the read tools for every token and the write tools for issues:write only (decision 31). One registerTool call per tool, so each handler's arguments are typed from its own schema. Each structured result is built from its output contract, never by spreading a service object: the SDK neither strips nor refuses keys beyond the outputSchema.
export function registerTools(server: McpServer, context: ToolContext): void {
  const { projects, people, logger } = context;

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'The projects you can see, with their keys. Start here: every other tool takes a project or issue key.',
      inputSchema: withJsonSchema(listProjectsInput),
      outputSchema: withJsonSchema(listProjectsOutput),
      annotations: READ,
    },
    (_args, ctx) =>
      runTool(async () => {
        const list = (await projects.list(callAccess(context, ctx))).map(
          ({ key, name, description }) => ({ key, name, description }),
        );
        return { text: projectLines(list), structured: { projects: list } };
      }, logger),
  );

  server.registerTool(
    'get_project_schema',
    {
      title: "Get a project's schema",
      description:
        "A project's issue types, statuses (with their category and resolutions), allowed moves, priorities and sizes. Types and statuses differ per project: read this before creating or moving issues.",
      inputSchema: withJsonSchema(getProjectSchemaInput),
      outputSchema: withJsonSchema(getProjectSchemaOutput),
      annotations: READ,
    },
    ({ project }, ctx) =>
      runTool(async () => {
        // Parsed through the contract, which keeps only its own keys at every level.
        const detail = z.parse(
          getProjectSchemaOutput,
          await projects.getSchema(callAccess(context, ctx), project),
        );
        return { text: schemaLines(detail), structured: detail };
      }, logger),
  );

  server.registerTool(
    'find_users',
    {
      title: 'Find people',
      description:
        'People by part of their name, or by their whole email address, to assign issues. Answers names and ids, never email addresses. Use "me" for yourself instead.',
      inputSchema: withJsonSchema(findUsersInput),
      outputSchema: withJsonSchema(findUsersOutput),
      annotations: READ,
    },
    ({ query, limit }, ctx) =>
      runTool(async () => {
        const users = await people.find(callAccess(context, ctx), query, limit ?? 10);
        return { text: personLines(users, query), structured: { users } };
      }, logger),
  );

  // The write tools, for issues:write only (decision 31), follow this line (Task 11).
  const { credential } = context.access.caller;
  if (credential.kind !== 'token' || credential.scope !== 'issues:write') return;
}
