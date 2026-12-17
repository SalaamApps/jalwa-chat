import { createMiddleware } from 'hono/factory'

import findSessionByToken, { type PendingStep } from '../domains/accounts/findSessionByToken.ts'
import PendingStepError from '../errors/PendingStepError.ts'
import UnauthenticatedError from '../errors/UnauthenticatedError.ts'
import type { AppEnv } from './app.ts'

export type SessionEnv = AppEnv & {
  Variables: {
    session: { id: string; userId: string; hasPasscode: boolean; isLocked: boolean; pendingStep: PendingStep | null }
  }
}

const BEARER_PREFIX = 'Bearer '
// The proof of the last unlock, for a session with a passcode
export const UNLOCK_PROOF_HEADER = 'X-Unlock-Proof'

// All a session may do while a step is pending: read who it is, and take the step
const ROUTES_BY_PENDING_STEP = {
  keep_account: new Set(['GET /me', 'DELETE /me/deletion']),
  choose_password: new Set(['GET /me', 'PUT /me/password']),
} satisfies Record<PendingStep, Set<string>>

const createRequireSession = ({ allowLocked }: { allowLocked: boolean }) =>
  createMiddleware<SessionEnv>(async (c, next) => {
    const header = c.req.header('Authorization')
    if (!header?.startsWith(BEARER_PREFIX)) throw new UnauthenticatedError()

    const session = await findSessionByToken(c.var.db, header.slice(BEARER_PREFIX.length), {
      unlockProof: c.req.header(UNLOCK_PROOF_HEADER) ?? null,
      allowLocked,
    })
    if (!session) throw new UnauthenticatedError()
    // Unlocking and signing out stay open, as they take the lenient middleware
    if (
      !allowLocked &&
      session.pendingStep &&
      !ROUTES_BY_PENDING_STEP[session.pendingStep].has(`${c.req.method} ${c.req.path}`)
    ) {
      throw new PendingStepError(session.pendingStep)
    }

    c.set('session', session)
    await next()
  })

// Refuses the request unless it carries the bearer token of a live session, unlocked if it has a passcode
const requireSession = createRequireSession({ allowLocked: false })

// For unlocking and signing out, which a locked session may do
export const requireSessionEvenLocked = createRequireSession({ allowLocked: true })

export default requireSession
