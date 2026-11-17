import type { Actor } from '@jalwa/shared/permissions/Actor'
import { createMiddleware } from 'hono/factory'

import loadActor from '../permissions/loadActor.ts'
import type { SessionEnv } from './requireSession.ts'

export type ActorEnv = SessionEnv & {
  Variables: {
    actor: Actor
  }
}

/**
 * Loads everything permission checks need about the signed-in person, once for the request. Use after
 * requireSession: `.use(requireSession, requireActor)`.
 */
const requireActor = createMiddleware<ActorEnv>(async (c, next) => {
  c.set('actor', await loadActor(c.var.db, c.var.session.userId))
  await next()
})

export default requireActor
