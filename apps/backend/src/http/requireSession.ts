import { createMiddleware } from 'hono/factory'

import findSessionByToken from '../domains/accounts/findSessionByToken.ts'
import UnauthenticatedError from '../errors/UnauthenticatedError.ts'
import type { AppEnv } from './app.ts'

export type SessionEnv = AppEnv & {
  Variables: {
    session: { id: string; userId: string; hasPasscode: boolean; isLocked: boolean }
  }
}

const BEARER_PREFIX = 'Bearer '
// The proof of the last unlock, for a session with a passcode
export const UNLOCK_PROOF_HEADER = 'X-Unlock-Proof'

const createRequireSession = ({ allowLocked }: { allowLocked: boolean }) =>
  createMiddleware<SessionEnv>(async (c, next) => {
    const header = c.req.header('Authorization')
    if (!header?.startsWith(BEARER_PREFIX)) throw new UnauthenticatedError()

    const session = await findSessionByToken(c.var.db, header.slice(BEARER_PREFIX.length), {
      unlockProof: c.req.header(UNLOCK_PROOF_HEADER) ?? null,
      allowLocked,
    })
    if (!session) throw new UnauthenticatedError()

    c.set('session', session)
    await next()
  })

// Refuses the request unless it carries the bearer token of a live session, unlocked if it has a passcode
const requireSession = createRequireSession({ allowLocked: false })

// For unlocking and signing out, which a locked session may do
export const requireSessionEvenLocked = createRequireSession({ allowLocked: true })

export default requireSession
