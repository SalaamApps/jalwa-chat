import { EMAIL_MAX_LENGTH, SIGN_IN_CODE_LENGTH } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import requestSignInCode from '../../domains/accounts/requestSignInCode.ts'
import revokeSession from '../../domains/accounts/revokeSession.ts'
import signInWithCode from '../../domains/accounts/signInWithCode.ts'
import signInWithPassword from '../../domains/accounts/signInWithPassword.ts'
import unlockSession from '../../domains/accounts/unlockSession.ts'
import {
  PASSWORD_SIGN_INS_PER_IP,
  SIGN_IN_ATTEMPTS_PER_IP,
  SIGN_IN_CODE_REQUESTS_PER_IP,
  SIGN_IN_CODE_REQUESTS_PER_IP_PER_DAY,
  UNLOCK_ATTEMPTS_PER_SESSION,
} from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import type { AppEnv } from '../app.ts'
import getClientIp from '../getClientIp.ts'
import parseJson from '../parseJson.ts'
import requireSession, { requireSessionEvenLocked } from '../requireSession.ts'

const EmailSchema = z.email().max(EMAIL_MAX_LENGTH)

const RequestSignInCodeSchema = z.object({
  email: EmailSchema,
})

const SignInSchema = z.object({
  email: EmailSchema,
  code: z.string().regex(new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`)),
})

const SignInWithPasswordSchema = z.object({
  organisation: z.string().trim().min(1).max(40),
  username: z.string().trim().min(1).max(32),
  password: z.string().min(1).max(200),
})

const UnlockSchema = z.object({ passcode: z.string().min(1).max(12) })

const auth = new Hono<AppEnv>()
  .post('/sign-in-code', async (c) => {
    const { email } = await parseJson(c, RequestSignInCodeSchema)
    const clientIp = getClientIp(c)
    await consumeRateLimit(c.var.db, `sign_in_code:ip:${clientIp}`, SIGN_IN_CODE_REQUESTS_PER_IP)
    await consumeRateLimit(c.var.db, `sign_in_code:ip_day:${clientIp}`, SIGN_IN_CODE_REQUESTS_PER_IP_PER_DAY)

    await requestSignInCode(c.var.db, c.var.mailer, { email, secretKey: c.var.config.SECRET_KEY })
    return c.body(null, 204)
  })
  .post('/sign-in', async (c) => {
    const { email, code } = await parseJson(c, SignInSchema)
    await consumeRateLimit(c.var.db, `sign_in:ip:${getClientIp(c)}`, SIGN_IN_ATTEMPTS_PER_IP)

    const { token, user } = await signInWithCode(c.var.db, {
      email,
      code,
      secretKey: c.var.config.SECRET_KEY,
      signup: c.var.config.SIGNUP,
    })
    return c.json({ token, user: { id: user.id, email: user.email, name: user.name } })
  })
  .post('/sign-in-with-password', async (c) => {
    const { organisation, username, password } = await parseJson(c, SignInWithPasswordSchema)
    await consumeRateLimit(c.var.db, `password:ip:${getClientIp(c)}`, PASSWORD_SIGN_INS_PER_IP)

    const { token, userId } = await signInWithPassword(c.var.db, { handle: organisation, username, password })
    return c.json({ token, user: { id: userId } })
  })
  // The passcode of a web session gives a proof of the unlock, which every request then carries
  .post('/unlock', requireSessionEvenLocked, async (c) => {
    const { passcode } = await parseJson(c, UnlockSchema)
    // Counted before the check, so tries sent at once can't slip past it
    const rateLimitKey = `unlock:session:${c.var.session.id}`
    await consumeRateLimit(c.var.db, rateLimitKey, UNLOCK_ATTEMPTS_PER_SESSION)

    const unlocked = await unlockSession(c.var.db, c.var.session.id, passcode)
    // The right passcode gives its try back, as a shared computer unlocks many times a day. At a window's turn it
    // gives the next window one more, which is harmless
    await consumeRateLimit(c.var.db, rateLimitKey, UNLOCK_ATTEMPTS_PER_SESSION, -1)
    return c.json(unlocked)
  })
  // Ends the unlock, on Lock now, after a while idle, or on switching to another account
  .post('/lock', requireSessionEvenLocked, async (c) => {
    await c.var.db
      .updateTable('app.session')
      .set({ unlock_proof_hash: null, unlock_proof_used_at: null })
      .where('id', '=', c.var.session.id)
      .execute()
    return c.body(null, 204)
  })
  // Allowed while locked, for "Forgot your passcode?"
  .post('/sign-out', requireSessionEvenLocked, async (c) => {
    await revokeSession(c.var.db, c.var.session.id)
    return c.body(null, 204)
  })
  // Every other device of the account, for someone who thinks a session was taken
  .post('/sign-out-others', requireSession, async (c) => {
    await c.var.db
      .updateTable('app.session')
      .set({ revoked_at: new Date() })
      .where('user_id', '=', c.var.session.userId)
      .where('id', '!=', c.var.session.id)
      .where('revoked_at', 'is', null)
      .execute()
    return c.body(null, 204)
  })

export default auth
