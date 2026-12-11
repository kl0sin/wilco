import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  type Organisation,
  type UpdateOrganisation,
  updateOrganisationSchema,
  type WilcoVersion,
} from '@wilco/contracts';
import { highestRole } from '../access/ability.js';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { forbidden } from '../http/api-error.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { OrganisationService } from './organisation.service.js';
import { UpdateCheck } from './update-check.js';

@Controller('organisation')
export class OrganisationController {
  constructor(
    private readonly organisation: OrganisationService,
    private readonly updates: UpdateCheck,
  ) {}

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

  // The running version and the newest release, as the last daily check found it (update notice design): Owners and Admins only.
  @Get('version')
  version(@CurrentAccess() access: Access): WilcoVersion {
    const role = highestRole(access.bindings);
    if (role !== 'Owner' && role !== 'Admin') throw forbidden();
    return this.updates.read();
  }
}
