import type { Actor, Target } from '@jalwa/shared/permissions/Actor'
import type { Action } from '@jalwa/shared/permissions/actions'
import can, { type CanOptions } from '@jalwa/shared/permissions/can'

import ForbiddenError from '../errors/ForbiddenError.ts'

// Throws ForbiddenError unless the actor may take the action. Every action calls this before it writes.
const assertCan = (actor: Actor, action: Action, target: Target, options?: CanOptions) => {
  if (!can(actor, action, target, options)) throw new ForbiddenError()
}

export default assertCan
