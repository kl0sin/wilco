import type { AppAbility, CallerBinding } from './ability.js';
import type { Caller } from './caller.js';

// What a service needs from the request: the caller for history, the ability for the check, the bindings for `visibleProjectIds`.
export type Access = { caller: Caller; ability: AppAbility; bindings: readonly CallerBinding[] };
