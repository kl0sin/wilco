import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  type ChangeSprint,
  changeSprintSchema,
  type CreateSprint,
  createSprintSchema,
  type OrderPlaced,
  type PlaceIssues,
  placeIssuesSchema,
  type SprintList,
  type Undone,
  type UndoMove,
  undoMoveSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { PlanningService } from './planning.service.js';
import { UndoService } from './undo.service.js';

// Sprints by number under their project, so a hidden project answers like a missing one first (decision 23).
@Controller('projects/:key')
export class PlanningController {
  constructor(
    private readonly planning: PlanningService,
    private readonly undoes: UndoService,
  ) {}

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

  @Post('order')
  @HttpCode(200)
  place(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(placeIssuesSchema)) body: PlaceIssues,
  ): Promise<OrderPlaced> {
    return this.planning.place(access, key, body);
  }

  // Puts back the caller's own move of one issue, named by the request that wrote it (undo design).
  @Post('undo')
  @HttpCode(200)
  undo(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(undoMoveSchema)) body: UndoMove,
  ): Promise<Undone> {
    return this.undoes.undo(access, key, body);
  }

  @Post('sprints/:number/end')
  @HttpCode(200)
  endSprint(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('number') number: string,
  ): Promise<SprintList> {
    return this.planning.endSprint(access, key, number);
  }
}
