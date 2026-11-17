import { createMiddleware } from 'hono/factory'

import findSessionByToken from '../domains/accounts/findSessionByToken.ts'
import UnauthenticatedError from '../errors/UnauthenticatedError.ts'
import type { AppEnv } from './app.ts'

export type SessionEnv = AppEnv & {
  Variables: {
    session: { id: string; userId: string }
  }
}

const BEARER_PREFIX = 'Bearer '

// Refuses the request unless it carries the bearer token of a live session
const requireSession = createMiddleware<SessionEnv>(async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header?.startsWith(BEARER_PREFIX)) throw new UnauthenticatedError()

  const session = await findSessionByToken(c.var.db, header.slice(BEARER_PREFIX.length))
  if (!session) throw new UnauthenticatedError()

  c.set('session', session)
  await next()
})

export default requireSession
