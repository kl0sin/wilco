import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { Readiness } from '@wilco/contracts';
import { ReadinessService } from './readiness.service.js';

@Controller()
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('healthz')
  liveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('readyz')
  async readyz(): Promise<Readiness> {
    const readiness = await this.readiness.check();
    // An object passed to an HttpException becomes the response body unchanged.
    if (readiness.status !== 'ready') throw new ServiceUnavailableException(readiness);
    return readiness;
  }
}
