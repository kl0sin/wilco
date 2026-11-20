import type { IncomingMessage } from 'node:http';
import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { AuthMethods, Me } from '@wilco/contracts';
import { CONFIG, type Config } from '../config/config.js';
import { Public, signedIn } from './auth.guard.js';

@Controller()
export class SessionController {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  @Public()
  @Get('auth/methods')
  methods(): AuthMethods {
    return { google: this.config.google !== undefined, dev: this.config.devSignIn };
  }

  // The rules go to the browser as they are: they name actions, types and roles, never a person.
  @Get('me')
  me(@Req() request: IncomingMessage): Me {
    const { user, organisationRole, ability } = signedIn(request);
    return { user, organisationRole, rules: ability.rules as Me['rules'] };
  }
}
