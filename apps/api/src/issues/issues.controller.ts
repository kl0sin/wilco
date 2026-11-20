import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Res } from '@nestjs/common';
import {
  type CreateIssue,
  createIssueSchema,
  type Issue,
  type TransitionIssue,
  transitionIssueSchema,
  type UpdateIssue,
  updateIssueSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { IssueService } from './issue.service.js';

@Controller()
export class IssuesController {
  constructor(private readonly issues: IssueService) {}

  // 201 with the new issue, 200 with the existing one when the same create comes again.
  @Post('projects/:key/issues')
  async create(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createIssueSchema)) body: CreateIssue,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Issue> {
    const { issue, created } = await this.issues.create(access, key, body);
    response.statusCode = created ? 201 : 200;
    return issue;
  }

  @Get('issues/:key')
  get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Issue> {
    return this.issues.get(access, key);
  }

  @Patch('issues/:key')
  update(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(updateIssueSchema)) body: UpdateIssue,
  ): Promise<Issue> {
    return this.issues.update(access, key, body);
  }

  @Post('issues/:key/transition')
  @HttpCode(200)
  transition(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(transitionIssueSchema)) body: TransitionIssue,
  ): Promise<Issue> {
    return this.issues.transition(access, key, body);
  }
}
