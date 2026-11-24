import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  type Organisation,
  type UpdateOrganisation,
  updateOrganisationSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { OrganisationService } from './organisation.service.js';

@Controller('organisation')
export class OrganisationController {
  constructor(private readonly organisation: OrganisationService) {}

  @Get()
  read(): Promise<Organisation> {
    return this.organisation.read();
  }

  @Patch()
  update(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(updateOrganisationSchema)) body: UpdateOrganisation,
  ): Promise<Organisation> {
    return this.organisation.update(access, body);
  }
}
