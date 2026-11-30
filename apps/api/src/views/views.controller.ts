import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import {
  type ChangeView,
  changeViewSchema,
  type CreateView,
  createViewSchema,
  type ProjectView,
  type ReorderViews,
  type RestoreView,
  reorderViewsSchema,
  restoreViewSchema,
} from '@wilco/contracts';
import * as z from 'zod';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { ViewsService } from './views.service.js';

// A removal's version, from the query (a DELETE has no body).
const versionQuery = new ZodPipe(z.coerce.number().int().positive());

// A project's saved views (design 2026-11-30-wilco-views, "Routes and contracts").
@Controller('projects/:key/views')
export class ViewsController {
  constructor(private readonly views: ViewsService) {}

  @Get()
  list(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ProjectView[]> {
    return this.views.list(access, key);
  }

  @Post()
  create(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createViewSchema)) body: CreateView,
  ): Promise<ProjectView> {
    return this.views.create(access, key, body);
  }

  // Before `:id`, so "order" is never read as an id.
  @Put('order')
  reorder(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(reorderViewsSchema)) body: ReorderViews,
  ): Promise<ProjectView[]> {
    return this.views.reorder(access, key, body);
  }

  @Patch(':id')
  change(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(changeViewSchema)) body: ChangeView,
  ): Promise<ProjectView> {
    return this.views.change(access, key, id, body);
  }

  @Delete(':id')
  remove(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id', uuidParam) id: string,
    @Query('version', versionQuery) version: number,
  ): Promise<ProjectView> {
    return this.views.remove(access, key, id, version);
  }

  @Post(':id/restore')
  restore(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(restoreViewSchema)) body: RestoreView,
  ): Promise<ProjectView> {
    return this.views.restore(access, key, id, body.version);
  }
}
