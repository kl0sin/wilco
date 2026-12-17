import type { ServerResponse } from 'node:http';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  type CreateIssue,
  createIssueSchema,
  type DeletedIssue,
  type DeletedIssueList,
  type DeletedIssueListQuery,
  deletedIssueListQuery,
  type EpicList,
  type EpicListQuery,
  epicListQuery,
  type HistoryPage,
  type Issue,
  type IssueList,
  type IssueListQuery,
  issueListQuery,
  type IssueSearch,
  type IssueSearchQuery,
  issueSearchQuery,
  type TransitionIssue,
  transitionIssueSchema,
  type UpdateIssue,
  updateIssueSchema,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { assigneeIds, IssueService } from './issue.service.js';

const historyQuery = z.object({ cursor: z.string().optional() });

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
    @Query(new ZodPipe(issueListQuery)) query: IssueListQuery,
  ): Promise<IssueList> {
    const { text, status, type, assignee, priority, label, epic, sprint, cursor, limit } = query;
    const { customer } = query;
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
        epics: epic,
        sprint,
        customer: customer === '1' || undefined,
      },
      'rank',
      cursor,
      limit,
    );
  }

  // The project's epics for the backlog's groups and the menus (epics design, "GET /projects/:key/epics").
  @Get('projects/:key/epics')
  epics(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(epicListQuery)) query: EpicListQuery,
  ): Promise<EpicList> {
    return this.issues.epics(access, key, query);
  }

  // Across every project the caller reads: the command menu's search.
  @Get('issues')
  find(
    @CurrentAccess() access: Access,
    @Query(new ZodPipe(issueSearchQuery)) query: IssueSearchQuery,
  ): Promise<IssueSearch> {
    return this.issues.find(access, query.text, query.limit);
  }

  // A project's deleted issues for its Admins; anyone else gets the missing project's 404 (deleted issues design, "API"). No-store before the work, so a refusal carries it too: a deleted issue's text must not stay in a browser's cache.
  @Get('projects/:key/deleted-issues')
  deletedIssues(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(deletedIssueListQuery)) query: DeletedIssueListQuery,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<DeletedIssueList> {
    response.setHeader('Cache-Control', 'no-store');
    return this.issues.deletedList(access, key, query.cursor, query.limit);
  }

  @Get('projects/:key/labels')
  labels(@CurrentAccess() access: Access, @Param('key') key: string): Promise<string[]> {
    return this.issues.labels(access, key);
  }

  @Get('issues/:key')
  get(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Issue> {
    return this.issues.get(access, key);
  }

  // One deleted issue for the project's Admins; anyone else, and any live or missing key, gets GET /issues/:key's 404. No-store, as the list.
  @Get('issues/:key/deleted')
  getDeleted(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<DeletedIssue> {
    response.setHeader('Cache-Control', 'no-store');
    return this.issues.getDeleted(access, key);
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

  // Project Admins only (spec section 9); no body. 204 also when it was already deleted.
  @Delete('issues/:key')
  @HttpCode(204)
  async remove(@CurrentAccess() access: Access, @Param('key') key: string): Promise<void> {
    await this.issues.remove(access, key);
  }

  // The deleted issue back where it was; a live one is answered as it is.
  @Post('issues/:key/restore')
  @HttpCode(200)
  restore(@CurrentAccess() access: Access, @Param('key') key: string): Promise<Issue> {
    return this.issues.restore(access, key);
  }
}
