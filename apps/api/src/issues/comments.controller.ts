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
  type ActivityPage,
  type ActivityQuery,
  activityQuery,
  type Comment,
  type CreateComment,
  createCommentSchema,
  editCommentSchema,
  type PostUpdate,
  postUpdateSchema,
  type StatusUpdate,
  type StatusUpdates,
  type StatusUpdatesQuery,
  statusUpdatesQuery,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { CommentService } from './comment.service.js';
import { IssueService } from './issue.service.js';

// The stream, the comments and the status updates (comments design and Ideas design, "API"). The reads answer no-store, set before the work so a refusal carries it too: a deleted comment's text must not stay in a browser's cache. `:id` takes no pipe: a malformed id is the service's 404, like a missing one.
@Controller()
export class CommentsController {
  constructor(
    private readonly issues: IssueService,
    private readonly comments: CommentService,
  ) {}

  @Get('issues/:key/activity')
  activity(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(activityQuery)) query: ActivityQuery,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<ActivityPage> {
    response.setHeader('Cache-Control', 'no-store');
    return this.issues.activity(access, key, { ...query, pageSize: 50 });
  }

  // 201 with the new comment, 200 with the stored one when the same add comes again.
  @Post('issues/:key/comments')
  async add(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createCommentSchema)) body: CreateComment,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Comment> {
    const { comment, created } = await this.comments.add(access, key, body);
    response.statusCode = created ? 201 : 200;
    return comment;
  }

  // A status update (Ideas design, "API"): 201 with the new one, 200 with the stored one when the same post comes again.
  @Post('issues/:key/updates')
  async postUpdate(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(postUpdateSchema)) body: PostUpdate,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StatusUpdate> {
    const { update, created } = await this.comments.postUpdate(access, key, body);
    response.statusCode = created ? 201 : 200;
    return update;
  }

  // An idea's status updates, no-store as the other reads of comments.
  @Get('issues/:key/updates')
  updates(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(statusUpdatesQuery)) query: StatusUpdatesQuery,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<StatusUpdates> {
    response.setHeader('Cache-Control', 'no-store');
    return this.issues.updates(access, key, query);
  }

  @Get('comments/:id')
  get(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<Comment> {
    response.setHeader('Cache-Control', 'no-store');
    return this.comments.get(access, id);
  }

  @Patch('comments/:id')
  edit(
    @CurrentAccess() access: Access,
    @Param('id') id: string,
    // The body's own rule, a comment's or an update's, is checked once the comment is read.
    @Body(new ZodPipe(editCommentSchema)) body: { body: string; version: number },
  ): Promise<Comment> {
    return this.comments.edit(access, id, body);
  }

  @Delete('comments/:id')
  @HttpCode(204)
  remove(@CurrentAccess() access: Access, @Param('id') id: string): Promise<void> {
    return this.comments.remove(access, id);
  }
}
