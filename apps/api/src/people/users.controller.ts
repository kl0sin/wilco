import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { type ChangeRole, changeRoleSchema, type UserListItem } from '@wilco/contracts';
import * as z from 'zod';
import type { AppAbility } from '../access/ability.js';
import { CurrentAbility, CurrentCaller } from '../access/auth.guard.js';
import type { Caller } from '../access/caller.js';
import { ZodPipe } from '../http/zod.pipe.js';
import { MembershipService } from './membership.service.js';

const userId = new ZodPipe(z.uuid());

@Controller('users')
export class UsersController {
  constructor(private readonly membership: MembershipService) {}

  @Get()
  list(): Promise<UserListItem[]> {
    return this.membership.list();
  }

  @Patch(':id/role')
  changeRole(
    @CurrentCaller() caller: Caller,
    @CurrentAbility() ability: AppAbility,
    @Param('id', userId) id: string,
    @Body(new ZodPipe(changeRoleSchema)) body: ChangeRole,
  ): Promise<UserListItem> {
    return this.membership.changeRole(caller, ability, id, body.role);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(
    @CurrentCaller() caller: Caller,
    @CurrentAbility() ability: AppAbility,
    @Param('id', userId) id: string,
  ): Promise<UserListItem> {
    return this.membership.disable(caller, ability, id);
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(
    @CurrentCaller() caller: Caller,
    @CurrentAbility() ability: AppAbility,
    @Param('id', userId) id: string,
  ): Promise<UserListItem> {
    return this.membership.enable(caller, ability, id);
  }
}
