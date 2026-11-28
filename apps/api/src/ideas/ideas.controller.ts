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
