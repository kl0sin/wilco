import type { ServerResponse } from 'node:http';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Res } from '@nestjs/common';
import {
  type BoardField,
  type BoardView,
  type ChangeField,
  changeFieldSchema,
  type CreateBoardField,
  createBoardFieldSchema,
  type IdeasBoard,
  type IdeasPlaces,
  type IdeaState,
  type PutBoardView,
  putBoardViewSchema,
  type ShownView,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { CustomFieldService } from '../fields/custom-field.service.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { IdeasService } from './ideas.service.js';

// The Ideas board's reads, a person's view and the board's default, and the fields added from the board (Ideas design, "API"). The reads answer no-store, as the stream does: a share or an update taken back must not stay in a browser's cache.
@Controller('ideas')
export class IdeasController {
  constructor(
    private readonly ideas: IdeasService,
    private readonly fields: CustomFieldService,
  ) {}

  @Get()
  board(
    @CurrentAccess() access: Access,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeasBoard> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.board(access);
  }

  @Put('view')
  saveView(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(putBoardViewSchema)) body: PutBoardView,
  ): Promise<ShownView> {
    return this.ideas.saveView(access, body);
  }

  @Delete('view')
  resetView(@CurrentAccess() access: Access): Promise<ShownView> {
    return this.ideas.resetView(access);
  }

  @Put('view/default')
  makeDefault(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(putBoardViewSchema)) body: PutBoardView,
  ): Promise<BoardView> {
    return this.ideas.makeDefault(access, body);
  }

  @Post('fields')
  addField(
    @CurrentAccess() access: Access,
    @Body(new ZodPipe(createBoardFieldSchema)) body: CreateBoardField,
  ): Promise<BoardField> {
    return this.fields.createOnBoard(access, body);
  }

  @Patch('fields/:fieldId')
  changeField(
    @CurrentAccess() access: Access,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(changeFieldSchema)) body: ChangeField,
  ): Promise<BoardField> {
    return this.fields.changeOnBoard(access, fieldId, body);
  }

  // Workspace › Ideas (Ideas per project design, "The API"): declared before `:key`, which would take `places` for an idea's key.
  @Get('places')
  places(
    @CurrentAccess() access: Access,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeasPlaces> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.places(access);
  }

  @Get(':key')
  idea(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeaState> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.idea(access, key);
  }
}

// The same reads and commands on the board a key names (Ideas per project design, "The API"): `:key`'s own Ideas when it is a delivery project, the key itself when it is an Ideas (`IDEA` or `DSPI`). An unreadable project is 404 `project_not_found`; a readable one without live Ideas 404 `ideas_board_not_found`.
@Controller('projects/:key/ideas')
export class ProjectIdeasController {
  constructor(
    private readonly ideas: IdeasService,
    private readonly fields: CustomFieldService,
  ) {}

  @Get()
  board(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ): Promise<IdeasBoard> {
    response.setHeader('Cache-Control', 'no-store');
    return this.ideas.board(access, key);
  }

  @Put('view')
  saveView(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(putBoardViewSchema)) body: PutBoardView,
  ): Promise<ShownView> {
    return this.ideas.saveView(access, body, key);
  }

  @Delete('view')
  resetView(@CurrentAccess() access: Access, @Param('key') key: string): Promise<ShownView> {
    return this.ideas.resetView(access, key);
  }

  @Put('view/default')
  makeDefault(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(putBoardViewSchema)) body: PutBoardView,
  ): Promise<BoardView> {
    return this.ideas.makeDefault(access, body, key);
  }

  @Post('fields')
  addField(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(createBoardFieldSchema)) body: CreateBoardField,
  ): Promise<BoardField> {
    return this.fields.createOnBoard(access, body, key);
  }

  @Patch('fields/:fieldId')
  changeField(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Param('fieldId', uuidParam) fieldId: string,
    @Body(new ZodPipe(changeFieldSchema)) body: ChangeField,
  ): Promise<BoardField> {
    return this.fields.changeOnBoard(access, fieldId, body, key);
  }
}
