import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Presence } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import type { Access } from '../access/access.js';
import { CurrentAccess, signedIn } from '../access/auth.guard.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { optionalUuidParam, uuidParam } from '../http/zod.pipe.js';
import { parseIssueKey } from '../issues/issue-key.js';
import { IssueService, issueNotFound } from '../issues/issue.service.js';
import { LiveHub } from './live-hub.js';

// `GET /api/v1/live` (live updates design, decisions 1 and 6): Server-Sent Events for a signed-in tab. /api/v1 takes sessions only, so an assistant's or the CLI's token gets 401 here; they read when they act. Presence ("Presence"): a page says which issue it shows on its stream, and reads who else does.
@Controller('live')
export class LiveController {
  constructor(
    private readonly hub: LiveHub,
    private readonly issues: IssueService,
    @Inject(KYSELY) private readonly db: Kysely<DB>,
  ) {}

  @Get()
  async stream(@Req() request: IncomingMessage, @Res() response: ServerResponse): Promise<void> {
    const { caller } = signedIn(request);
    // Worked out before the headers, so a failure is an ordinary 500. Read afresh after the count of access changes is taken (not on the bindings the request was let in on, read before it), so a change in between is worked out again in `open`.
    const seen = this.hub.accessSeen;
    const projects = await this.hub.readable(caller);
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform: a proxy must not compress or hold it. X-Accel-Buffering: nginx flushes each event.
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    this.hub.open(caller, projects, response, seen);
  }

  // The page of `stream` shows the issue: the issue read decides (a key the caller cannot read is its 404). Nothing is written but the hub's NOTIFY; no audit entry.
  @Put('presence/:key')
  @HttpCode(204)
  async show(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query('stream', uuidParam) stream: string,
    @Query('was', optionalUuidParam) was: string | undefined,
  ): Promise<void> {
    const issue = await this.issues.get(access, key);
    const project = await this.db
      .selectFrom('project')
      .select('id')
      .where('key', '=', issue.projectKey)
      .executeTakeFirstOrThrow();
    await this.hub.show(
      { stream, user: access.caller.userId, key: issue.key, project: project.id },
      true,
    );
    // Said on a new stream after the old one's life: the old stream's entry goes now, not a minute later, so a person who leaves soon after is not seen for a minute more. After the new entry, which keeps the first arrival. Only the caller's own entry can go.
    if (was && was !== stream)
      await this.hub.show(
        { stream: was, user: access.caller.userId, key: issue.key, project: '' },
        false,
      );
  }

  // The page left the issue. Not read again: a person who lost the issue may still say they left it. A key that cannot exist is the issue read's 404 (and never reaches pg_notify, whose payload has a limit).
  @Delete('presence/:key')
  @HttpCode(204)
  async leave(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query('stream', uuidParam) stream: string,
  ): Promise<void> {
    if (!parseIssueKey(key)) throw issueNotFound();
    await this.hub.show({ stream, user: access.caller.userId, key, project: '' }, false);
  }

  // Who else shows the issue now, by first arrival; never the reader, one entry per person, a disabled person left out.
  @Get('presence/:key')
  async here(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Presence> {
    const issue = await this.issues.get(access, key);
    const ids = this.hub.here(issue.key, access.caller.userId);
    if (ids.length === 0) return { people: [] };
    const rows = await this.db
      .selectFrom('user')
      .select(['id', 'name', 'image'])
      .where('id', 'in', ids)
      .where('disabled_at', 'is', null)
      .execute();
    const byId = new Map(rows.map((row) => [row.id, row]));
    return { people: ids.flatMap((id) => byId.get(id) ?? []) };
  }
}
