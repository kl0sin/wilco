import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import {
  type CreateProject,
  createProjectSchema,
  type PersonRef,
  type Project,
  type ProjectDetail,
  type ProjectListItem,
  type ProjectMember,
  type SetProjectMember,
  setProjectMemberSchema,
  storable,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { ProjectMembersService } from './project-members.service.js';
import { ProjectService } from './project.service.js';

// A NUL or a lone surrogate never reaches the database (PostgreSQL refuses them): 400, like any other refused value.
const peopleQuery = z.strictObject({
  query: z.string().trim().min(1).max(100).check(storable()).optional(),
});

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly projects: ProjectService,
    private readonly members: ProjectMembersService,
  ) {}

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

  @Get(':key/people')
  people(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(peopleQuery)) query: z.infer<typeof peopleQuery>,
  ): Promise<PersonRef[]> {
    return this.projects.people(access, key, query.query);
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
