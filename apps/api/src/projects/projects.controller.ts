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
  Res,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import {
  type AddStatus,
  addStatusSchema,
  type AddType,
  addTypeSchema,
  type ChangeStatus,
  changeStatusSchema,
  type ChangeType,
  changeTypeSchema,
  type ConfigChangePage,
  type CreateProject,
  createProjectSchema,
  type ProjectPerson,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
  type ProjectMember,
  type ProjectSettings,
  type Reorder,
  reorderSchema,
  type Retire,
  retireSchema,
  type SetProjectField,
  setProjectFieldSchema,
  type SetProjectMember,
  setProjectMemberSchema,
  storable,
  type UpdateProject,
  updateProjectSchema,
  type Versioned,
  versionedSchema,
  type Workflow,
  workflowSchema,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { ProjectMembersService } from './project-members.service.js';
import { ProjectSettingsService } from './project-settings.service.js';
import { ProjectWorkflowService } from './project-workflow.service.js';
import { ProjectService } from './project.service.js';

// A NUL or a lone surrogate never reaches the database (PostgreSQL refuses them): 400, like any other refused value.
const peopleQuery = z.strictObject({
  query: z.string().trim().min(1).max(100).check(storable()).optional(),
  // The disabled people who still hold live issues here too, for the filters (flow fixes 2026-12-18).
  holders: z.enum(['1']).optional(),
});
// The changes cursor reaches SQL only as the bigint it decodes to (decodeCursor), so it needs no storable() check.
const changesQuery = z.strictObject({ cursor: z.string().min(1).max(100).optional() });

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectService,
    private readonly members: ProjectMembersService,
    private readonly projectSettings: ProjectSettingsService,
    private readonly workflow: ProjectWorkflowService,
  ) {}

  // A project's own Ideas started, or brought back: 201 when made, 200 otherwise (Ideas per project design, "Starting").
  @Post(':key/ideas')
  async startIdeas(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<{ key: string; version: number }> {
    const { created, ideas } = await this.projects.startIdeas(access, key);
    if (!created) response.statusCode = 200;
    return ideas;
  }

  @Get()
  list(@CurrentAccess() access: Access): Promise<ProjectListItem[]> {
    return this.projects.list(access);
  }

  @Post()
  create(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(createProjectSchema)) body: CreateProject,
  ): Promise<Project> {
    return this.projects.create(access, body);
  }

  @Get(':key')
  get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ProjectDetail> {
    return this.projects.getSchema(access, key);
  }

  @Patch(':key')
  update(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(updateProjectSchema)) body: UpdateProject,
  ): Promise<ProjectSettings> {
    return this.projectSettings.update(access, key, body);
  }

  @Get(':key/settings')
  readSettings(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
  ): Promise<ProjectSettings> {
    return this.projectSettings.read(access, key);
  }

  @Post(':key/archive')
  @HttpCode(200)
  archive(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(versionedSchema)) body: Versioned,
  ): Promise<ProjectSettings> {
    return this.projectSettings.archive(access, key, body.version);
  }

  @Post(':key/unarchive')
  @HttpCode(200)
  unarchive(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(versionedSchema)) body: Versioned,
  ): Promise<ProjectSettings> {
    return this.projectSettings.unarchive(access, key, body.version);
  }

  @Post(':key/types')
  @HttpCode(200)
  addType(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(addTypeSchema)) body: AddType,
  ): Promise<ProjectSettings> {
    return this.workflow.addType(access, key, body);
  }

  @Put(':key/types/order')
  reorderTypes(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(reorderSchema)) body: Reorder,
  ): Promise<ProjectSettings> {
    return this.workflow.reorderTypes(access, key, body);
  }

  @Patch(':key/types/:typeId')
  changeType(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('typeId', uuidParam) typeId: string,
    @Body(new ZodPipe(changeTypeSchema)) body: ChangeType,
  ): Promise<ProjectSettings> {
    return this.workflow.changeType(access, key, typeId, body);
  }

  @Post(':key/types/:typeId/retire')
  @HttpCode(200)
  retireType(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('typeId', uuidParam) typeId: string,
    @Body(new ZodPipe(retireSchema)) body: Retire,
  ): Promise<ProjectSettings> {
    return this.workflow.retireType(access, key, typeId, body);
  }

  @Post(':key/statuses')
  @HttpCode(200)
  addStatus(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(addStatusSchema)) body: AddStatus,
  ): Promise<ProjectSettings> {
    return this.workflow.addStatus(access, key, body);
  }

  @Put(':key/statuses/order')
  reorderStatuses(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(reorderSchema)) body: Reorder,
  ): Promise<ProjectSettings> {
    return this.workflow.reorderStatuses(access, key, body);
  }

  @Patch(':key/statuses/:statusId')
  changeStatus(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('statusId', uuidParam) statusId: string,
    @Body(new ZodPipe(changeStatusSchema)) body: ChangeStatus,
  ): Promise<ProjectSettings> {
    return this.workflow.changeStatus(access, key, statusId, body);
  }

  @Post(':key/statuses/:statusId/retire')
  @HttpCode(200)
  retireStatus(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('statusId', uuidParam) statusId: string,
    @Body(new ZodPipe(retireSchema)) body: Retire,
  ): Promise<ProjectSettings> {
    return this.workflow.retireStatus(access, key, statusId, body);
  }

  @Put(':key/workflow')
  setWorkflow(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(workflowSchema)) body: Workflow,
  ): Promise<ProjectSettings> {
    return this.workflow.setWorkflow(access, key, body);
  }

  @Put(':key/fields/:fieldId')
  setField(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(setProjectFieldSchema)) body: SetProjectField,
  ): Promise<ProjectSettings> {
    return this.projectSettings.setField(access, key, fieldId, body);
  }

  @Get(':key/changes')
  changes(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(changesQuery)) query: z.infer<typeof changesQuery>,
  ): Promise<ConfigChangePage> {
    return this.projectSettings.changes(access, key, query.cursor);
  }

  @Get(':key/people')
  people(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(peopleQuery)) query: z.infer<typeof peopleQuery>,
  ): Promise<ProjectPerson[]> {
    return this.projects.people(access, key, query.query, query.holders === '1');
  }

  @Get(':key/members')
  listMembers(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
  ): Promise<ProjectMember[]> {
    return this.members.list(access, key);
  }

  @Put(':key/members/:userId')
  putMember(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', uuidParam) id: string,
    @Body(new ZodPipe(setProjectMemberSchema)) body: SetProjectMember,
  ): Promise<ProjectMember> {
    return this.members.put(access, key, id, body.role);
  }

  @Delete(':key/members/:userId')
  @HttpCode(204)
  removeMember(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('userId', uuidParam) id: string,
  ): Promise<void> {
    return this.members.remove(access, key, id);
  }
}
