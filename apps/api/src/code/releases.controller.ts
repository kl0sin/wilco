import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  type CodeIssueEnvironments,
  type CodeRelease,
  type CodeReleaseCut,
  type CodeReleaseDraft,
  type CodeReleasePatch,
  type CodeReleases,
  codeReleaseCutSchema,
  codeReleasePatchSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { ReleasesService } from './releases.service.js';

// Where an issue is, and a project's releases (code and releases design). Session or a token with the project in scope, like every /api/v1 route.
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
  cut(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(codeReleaseCutSchema)) body: CodeReleaseCut,
  ): Promise<CodeRelease> {
    return this.releases.cut(access, key, body);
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

  @Get('projects/:key/releases/:name/draft')
  draft(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('name') name: string,
  ): Promise<CodeReleaseDraft> {
    return this.releases.draft(access, key, name);
  }
}
