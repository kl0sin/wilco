import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type ProjectService,
  type Queue,
  type QueueQuery,
  queueQuery,
  type SwitchServiceOff,
  switchServiceOffSchema,
  type SwitchServiceOn,
  switchServiceOnSchema,
  type UpdateProjectService,
  updateProjectServiceSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { ProjectServiceService } from './project-service.service.js';
import { QueueService } from './queue.service.js';

// Project › Settings › Customer Service (Customer Service design).
@Controller('projects/:key/service')
export class ProjectServiceController {
  constructor(private readonly service: ProjectServiceService) {}

  @Get()
  read(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ProjectService> {
    return this.service.read(access, key);
  }

  @Patch()
  update(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(updateProjectServiceSchema)) body: UpdateProjectService,
  ): Promise<ProjectService> {
    return this.service.update(access, key, body);
  }

  @Post('on')
  @HttpCode(200)
  switchOn(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(switchServiceOnSchema)) body: SwitchServiceOn,
  ): Promise<ProjectService> {
    return this.service.switchOn(access, key, body);
  }

  @Post('off')
  @HttpCode(200)
  switchOff(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(switchServiceOffSchema)) body: SwitchServiceOff,
  ): Promise<ProjectService> {
    return this.service.switchOff(access, key, body.version);
  }

  @Put('companies/:companyId')
  giveCompany(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('companyId', uuidParam) companyId: string,
  ): Promise<ProjectService> {
    return this.service.setCompany(access, key, companyId, true);
  }

  @Delete('companies/:companyId')
  takeCompany(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('companyId', uuidParam) companyId: string,
  ): Promise<ProjectService> {
    return this.service.setCompany(access, key, companyId, false);
  }

  @Put('watchers/:userId')
  addWatcher(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<ProjectService> {
    return this.service.setWatcher(access, key, userId, true);
  }

  @Delete('watchers/:userId')
  removeWatcher(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', uuidParam) userId: string,
  ): Promise<ProjectService> {
    return this.service.setWatcher(access, key, userId, false);
  }
}

// The Customer requests queue (Customer Service design, "The Customer requests queue").
@Controller('projects/:key/requests')
export class RequestQueueController {
  constructor(private readonly queue: QueueService) {}

  @Get()
  read(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(queueQuery)) query: QueueQuery,
  ): Promise<Queue> {
    return this.queue.read(access, key, query);
  }
}

// "Nothing to answer" on a request and its Undo (solved-when-shipped design, "Nothing to answer"): whoever may reply to the customer.
@Controller('issues/:key/request')
export class RequestSettleController {
  constructor(private readonly queue: QueueService) {}

  @Post('nothing-to-answer')
  @HttpCode(204)
  settle(@CurrentAccess() access: Access, @Param('key') key: string): Promise<void> {
    return this.queue.settle(access, key);
  }

  @Delete('nothing-to-answer')
  @HttpCode(204)
  unsettle(@CurrentAccess() access: Access, @Param('key') key: string): Promise<void> {
    return this.queue.unsettle(access, key);
  }
}
