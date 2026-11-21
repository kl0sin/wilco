import type { ServerResponse } from 'node:http';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Res } from '@nestjs/common';
import {
  type CreateIssue,
  createIssueSchema,
  type HistoryPage,
  type Issue,
  type IssueList,
  type IssueListQuery,
  issueListQuery,
  type TransitionIssue,
  transitionIssueSchema,
  type UpdateIssue,
  updateIssueSchema,
} from '@wilco/contracts';
import * as z from 'zod';
import { omit } from 'zod/mini';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { assigneeIds, IssueService } from './issue.service.js';

const historyQuery = z.object({ cursor: z.string().optional() });
// Without `sprint` until the list filters by it (plan Task 7): an unknown key answers 400, never a list that ignored it.
const listQuery = omit(issueListQuery, { sprint: true });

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

  @Get('projects/:key/issues')
  list(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(listQuery)) query: IssueListQuery,
  ): Promise<IssueList> {
    const { text, status, type, assignee, priority, label, cursor, limit } = query;
    return this.issues.search(
      access,
      {
        projectKey: key,
        text,
        statuses: status,
        types: type,
        assignees: assignee && assigneeIds(access, assignee),
        priorities: priority,
        labels: label,
      },
      'rank',
      cursor,
      limit,
    );
  }

  @Get('projects/:key/labels')
  labels(@CurrentAccess() access: Access, @Param('key') key: string): Promise<string[]> {
    return this.issues.labels(access, key);
  }

  @Get('issues/:key')
  get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Issue> {
    return this.issues.get(access, key);
  }

  @Get('issues/:key/history')
  history(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(historyQuery)) query: z.infer<typeof historyQuery>,
  ): Promise<HistoryPage> {
    return this.issues.history(access, key, query.cursor);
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
