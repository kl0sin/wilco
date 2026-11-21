import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  type Board,
  type BoardMove,
  type BoardMoved,
  boardMoveSchema,
  type BoardQuery,
  boardQuery,
  type BoardVisit,
  boardVisitSchema,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess } from '../access/auth.guard.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { BoardService } from './board.service.js';

// The board of a project under its key. The service answers a hidden project exactly like a missing one (the enumeration rule), before it reads or writes anything.
@Controller('projects/:key/board')
export class BoardController {
  constructor(private readonly board: BoardService) {}

  @Get()
  read(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Query(new ZodPipe(boardQuery)) query: BoardQuery,
  ): Promise<Board> {
    return this.board.read(access, key, query);
  }

  @Post('visit')
  @HttpCode(204)
  visit(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(boardVisitSchema)) body: BoardVisit,
  ): Promise<void> {
    return this.board.visit(access, key, body);
  }

  @Post('move')
  @HttpCode(200)
  move(
    @CurrentAccess() access: Access,
    @Param('key') key: string,
    @Body(new ZodPipe(boardMoveSchema)) body: BoardMove,
  ): Promise<BoardMoved> {
    return this.board.move(access, key, body);
  }
}
