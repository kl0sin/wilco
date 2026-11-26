import type { ServerResponse } from 'node:http';
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import {
  type CreateLink,
  createLinkSchema,
  type IssueLink,
  type IssueLinks,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { LinkService } from './link.service.js';

// Links between issues (links design, "API"). `:id` takes no pipe: a malformed id is the service's 404, like a missing one. The read answers no-store, set before the work so a refusal carries it too: what it holds depends on the reader's visibility at that moment (plan decision 20).
@Controller()
export class LinksController {
  constructor(private readonly links: LinkService) {}

  @Get('issues/:key/links')
  async list(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IssueLinks> {
    response.setHeader('Cache-Control', 'no-store');
    return { items: await this.links.list(access, key) };
  }

  // 201 with the new link, 200 with the live one when that exact link already exists.
  @Post('issues/:key/links')
  async add(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createLinkSchema)) body: CreateLink,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IssueLink> {
    const { link, created } = await this.links.add(access, key, body);
    response.statusCode = created ? 201 : 200;
    return link;
  }

  @Delete('issues/:key/links/:id')
  @HttpCode(204)
  remove(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id') id: string,
  ): Promise<void> {
    return this.links.remove(access, key, id);
  }
}
