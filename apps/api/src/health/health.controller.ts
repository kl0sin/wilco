import type { ServerResponse } from 'node:http';
import { Controller, Get, Res } from '@nestjs/common';
import type { Readiness } from '@wilco/contracts';
import { Public } from '../access/auth.guard.js';
import { ReadinessService } from './readiness.service.js';

@Public()
@Controller()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('healthz')
  liveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('readyz')
  async readyz(@Res({ passthrough: true }) response: ServerResponse): Promise<Readiness> {
    const readiness = await this.readiness.check();
    // Not ready is an answer, not an error: the body stays the readiness report, which an error body would replace.
    if (readiness.status !== 'ready') response.statusCode = 503;
    return readiness;
  }
}
