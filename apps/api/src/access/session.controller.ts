import type { IncomingMessage } from 'node:http';
import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { AuthMethods, Me } from '@wilco/contracts';
import type { Kysely } from 'kysely';
import { CONFIG, type Config } from '../config/config.js';
import { KYSELY } from '../db/db.module.js';
import type { DB } from '../db/db.types.js';
import { hasConnected } from '../people/assistants.js';
import { ideasBoardOf, ideasBoardsOf } from '../projects/ideas-board.js';
import { defineAbilityFor } from './ability.js';
import { Public, signedIn } from './auth.guard.js';

@Controller()
export class SessionController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(KYSELY) private readonly db: Kysely<DB>,
  ) {}

  @Public()
  @Get('auth/methods')
  methods(): AuthMethods {
    return {
      google: this.config.google !== undefined,
      email: this.config.emailSignIn,
      dev: this.config.devSignIn,
    };
  }

  // The rules go to the browser: they name actions, types and roles, never a person or a project. They are built from the organisation binding alone, so no project binding's rule reaches the browser whatever it conditions on (decision 6): the web reads a project's `role` instead. The Token rules are left out too, since their condition is the person's id (the web never asks about tokens: everyone may manage their own). /api/v1 takes no bearer, so the caller is a session and nothing is narrowed.
  @Get('me')
  async me(@Req() request: IncomingMessage): Promise<Me> {
    const { user, organisationRole, caller, bindings } = signedIn(request);
    const organisation = bindings.filter((binding) => binding.scopeType === 'organisation');
    const rules = defineAbilityFor(caller, organisation).rules.filter(
      (rule) => ![rule.subject].flat().includes('Token'),
    );
    // The Ideas board by every binding the caller holds, as any project read: the key alone (Ideas design, "The web: where Ideas sits").
    const ideasBoard = await ideasBoardOf(this.db, { caller, bindings });
    // Every Ideas the caller reads, by the same read: the shell draws a project's Ideas row from it.
    const ideasBoards = await ideasBoardsOf(this.db, { caller, bindings });
    return {
      user,
      organisationRole,
      rules: rules as Me['rules'],
      ideasBoard,
      ideasBoards,
      remoteImages: this.config.remoteImages,
      assistantConnected: await hasConnected(this.db, user.id),
    };
  }
}
