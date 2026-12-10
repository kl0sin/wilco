import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  type ChangeRole,
  changeRoleSchema,
  type PersonProject,
  type UserListItem,
} from '@wilco/contracts';
import type { Access } from '../access/access.js';
import { CurrentAccess, CurrentCaller } from '../access/auth.guard.js';
import type { Caller } from '../access/caller.js';
import { uuidParam, ZodPipe } from '../http/zod.pipe.js';
import { MembershipService } from './membership.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly membership: MembershipService) {}

  @Get()
  list(@CurrentAccess() access: Access): Promise<UserListItem[]> {
    return this.membership.list(access);
  }

  @Get(':id/projects')
  projects(
    @CurrentAccess() access: Access,
    @Param('id', uuidParam) id: string,
  ): Promise<PersonProject[]> {
    return this.membership.projectsOfPerson(access, id);
  }

  @Patch(':id/role')
  changeRole(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
    @Body(new ZodPipe(changeRoleSchema)) body: ChangeRole,
  ): Promise<UserListItem> {
    return this.membership.changeRole(caller, id, body.role);
  }

  @Post(':id/disable')
  @HttpCode(200)
  disable(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
  ): Promise<UserListItem> {
    return this.membership.disable(caller, id);
  }

  @Post(':id/enable')
  @HttpCode(200)
  enable(
    @CurrentCaller() caller: Caller,
    @Param('id', uuidParam) id: string,
  ): Promise<UserListItem> {
    return this.membership.enable(caller, id);
  }
}
