import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  type CreateProject,
  createProjectSchema,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { ProjectService } from './project.service.js';

@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectService) {}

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
}
