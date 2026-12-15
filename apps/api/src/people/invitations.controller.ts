import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  type CreateInvitation,
  createInvitationSchema,
  type Invitation,
  type InvitationList,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess, CurrentCaller } from '../access/auth.guard.js';
import type { Caller } from '../access/caller.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { InvitationsService } from './invitations.service.js';

@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<InvitationList> {
    return this.invitations.list(access);
  }

  @Post()
  create(
    @CurrentCaller() caller: Caller,
    @Body(new ZodPipe(createInvitationSchema)) body: CreateInvitation,
  ): Promise<Invitation> {
    return this.invitations.create(caller, body);
  }

  @Delete(':id')
  @HttpCode(204)
  cancel(@CurrentCaller() caller: Caller, @Param('id', uuidParam) id: string): Promise<void> {
    return this.invitations.cancel(caller, id);
  }
}
