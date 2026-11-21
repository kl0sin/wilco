import type { IncomingMessage } from 'node:http';
import { Controller, Get, Inject, Req } from '@nestjs/common';
import type { AuthMethods, Me } from '@wilco/contracts';
import { CONFIG, type Config } from '../config/config.js';
import { defineAbilityFor } from './ability.js';
import { Public, signedIn } from './auth.guard.js';

@Controller()
export class SessionController {
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  @Public()
  @Get('auth/methods')
  methods(): AuthMethods {
    return { google: this.config.google !== undefined, dev: this.config.devSignIn };
  }

  // The rules go to the browser: they name actions, types and roles, never a person or a project. They are built from the organisation binding alone, so no project binding's rule reaches the browser whatever it conditions on (decision 6): the web reads a project's `role` instead. The Token rules are left out too, since their condition is the person's id (the web never asks about tokens: everyone may manage their own). /api/v1 takes no bearer, so the caller is a session and nothing is narrowed.
  @Get('me')
  me(@Req() request: IncomingMessage): Me {
    const { user, organisationRole, caller, bindings } = signedIn(request);
    const organisation = bindings.filter((binding) => binding.scopeType === 'organisation');
    const rules = defineAbilityFor(caller, organisation).rules.filter(
      (rule) => ![rule.subject].flat().includes('Token'),
    );
    return { user, organisationRole, rules: rules as Me['rules'] };
  }
}
