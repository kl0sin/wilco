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

  // The rules go to the browser: they name actions, types and roles, never a person. The Token rules are left out, since their condition is the person's id; the web never asks about tokens, because everyone may manage their own.
  @Get('me')
  me(@Req() request: IncomingMessage): Me {
    const { user, organisationRole, ability } = signedIn(request);
    const rules = ability.rules.filter((rule) => ![rule.subject].flat().includes('Token'));
    return { user, organisationRole, rules: rules as Me['rules'] };
  }
}
