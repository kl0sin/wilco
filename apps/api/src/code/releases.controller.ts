import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import {
  type CodeIssueEnvironments,
  type CodeRelease,
  type CodeReleaseDraft,
  type CodeReleaseIssues,
  type CodeReleaseIssuesAnswer,
  type CodeReleasePatch,
  type CodeReleasePlan,
  type CodeReleases,
  type CodeReleaseShip,
  type CodeSuggestionAnswer,
  type CodeSuggestionAnswered,
  codeReleaseIssuesSchema,
  codeReleasePatchSchema,
  codeReleasePlanSchema,
  codeReleaseShipSchema,
  codeSuggestionAnswerSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { ReleasesService } from './releases.service.js';

// Where an issue is, and a project's releases (code and releases design; release planning design, "Routes"). Session or a token with the project in scope, like every /api/v1 route.
@Controller()
export class ReleasesController {
  constructor(private readonly releases: ReleasesService) {}

  @Get('issues/:key/environments')
  issueEnvironments(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
  ): Promise<CodeIssueEnvironments> {
    return this.releases.issueEnvironments(access, key);
  }

  @Get('projects/:key/releases')
  list(@CurrentAccess() access: Access, @Param('key') key: string): Promise<CodeReleases> {
    return this.releases.list(access, key);
  }

  @Post('projects/:key/releases')
  @HttpCode(201)
  plan(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeReleasePlanSchema)) body: CodeReleasePlan,
  ): Promise<CodeRelease> {
    return this.releases.plan(access, key, body);
  }

  @Get('projects/:key/releases/:name')
  release(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('name') name: string,
  ): Promise<CodeRelease> {
    return this.releases.release(access, key, name);
  }

  @Patch('projects/:key/releases/:name')
  patch(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('name') name: string,
    @Body(new ZodPipe(codeReleasePatchSchema)) body: CodeReleasePatch,
  ): Promise<CodeRelease> {
    return this.releases.patch(access, key, name, body);
  }

  @Post('projects/:key/releases/:name/ship')
  @HttpCode(200)
  async ship(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('name') name: string,
    @Body(new ZodPipe(codeReleaseShipSchema)) body: CodeReleaseShip,
  ): Promise<CodeRelease> {
    return (await this.releases.ship(access, key, name, body)).release;
  }

  @Get('projects/:key/releases/:name/draft')
  draft(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('name') name: string,
  ): Promise<CodeReleaseDraft> {
    return this.releases.draft(access, key, name);
  }

  @Put('projects/:key/release-issues')
  setIssues(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeReleaseIssuesSchema)) body: CodeReleaseIssues,
  ): Promise<CodeReleaseIssuesAnswer> {
    return this.releases.setIssues(access, key, body);
  }

  @Post('projects/:key/release-suggestions/:id')
  @HttpCode(200)
  answer(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(codeSuggestionAnswerSchema)) body: CodeSuggestionAnswer,
  ): Promise<CodeSuggestionAnswered> {
    return this.releases.answer(access, key, id, body);
  }

  @Delete('projects/:key/release-suggestions/:id/answer')
  unanswer(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id', uuidParam) id: string,
  ): Promise<CodeSuggestionAnswered> {
    return this.releases.unanswer(access, key, id);
  }
}
