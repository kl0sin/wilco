import { Controller, Get, Param, type PipeTransform, Query } from '@nestjs/common';
import type { PortalMe, PortalProject, PortalRequest, PortalRequestList } from '@wilco/contracts';
import { CurrentPortal, Portal, type PortalCaller, refusePortal } from '../access/portal.js';
import { optionalUuidParam } from '../http/zod.pipe.js';
import { PortalService } from './portal.service.js';

// A request's number per company; anything else is a request that is not there.
export const requestNumber: PipeTransform<string, number> = {
  transform(value) {
    if (!/^[1-9]\d{0,8}$/.test(value)) throw refusePortal.notFound();
    return Number(value);
  },
};

// The support portal's API (Customer Service design, "The portal API"): a customer session, or a team member's read-only preview, and nothing else.
@Portal()
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get('me')
  me(@CurrentPortal() portal: PortalCaller): Promise<PortalMe> {
    return this.portal.me(portal);
  }

  @Get('projects')
  projects(@CurrentPortal() portal: PortalCaller): Promise<PortalProject[]> {
    return this.portal.projects(portal);
  }

  @Get('requests')
  requests(
    @CurrentPortal() portal: PortalCaller,
    @Query('project', optionalUuidParam) project: string | undefined,
    @Query('cursor') cursor: string | undefined,
  ): Promise<PortalRequestList> {
    return this.portal.requests(portal, project, cursor);
  }

  @Get('requests/:number')
  request(
    @CurrentPortal() portal: PortalCaller,
    @Param('number', requestNumber) number: number,
  ): Promise<PortalRequest> {
    return this.portal.request(portal, number);
  }
}
