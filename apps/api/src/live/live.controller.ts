import type { IncomingMessage, ServerResponse } from 'node:http';
import { Controller, Get, Req, Res } from '@nestjs/common';
import { signedIn } from '../access/auth.guard.js';
import { LiveHub } from './live-hub.js';

// `GET /api/v1/live` (live updates design, decisions 1 and 6): Server-Sent Events for a signed-in tab. /api/v1 takes sessions only, so an assistant's or the CLI's token gets 401 here; they read when they act.
@Controller('live')
export class LiveController {
  constructor(private readonly hub: LiveHub) {}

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
}
