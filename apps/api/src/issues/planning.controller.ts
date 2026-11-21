import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  type ChangeSprint,
  changeSprintSchema,
  type CreateSprint,
  createSprintSchema,
  type SprintList,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { PlanningService } from './planning.service.js';

// Sprints by number under their project, so a hidden project answers like a missing one first (decision 23).
@Controller('projects/:key')
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  @Get('sprints')
  sprints(@CurrentAccess() access: Access, @Param('key') key: string): Promise<SprintList> {
    return this.planning.sprints(access, key);
  }

  @Post('sprints')
  createSprint(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createSprintSchema)) body: CreateSprint,
  ): Promise<SprintList> {
    return this.planning.createSprint(access, key, body);
  }

  @Patch('sprints/:number')
  changeSprint(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('number') number: string,
    @Body(new ZodPipe(changeSprintSchema)) body: ChangeSprint,
  ): Promise<SprintList> {
    return this.planning.changeSprint(access, key, number, body);
  }
}
