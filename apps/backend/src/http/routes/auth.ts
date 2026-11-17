import { Hono } from 'hono'
import { z } from 'zod'

import requestSignInCode from '../../domains/accounts/requestSignInCode.ts'
import revokeSession from '../../domains/accounts/revokeSession.ts'
import signInWithCode from '../../domains/accounts/signInWithCode.ts'
import { SIGN_IN_ATTEMPTS_PER_IP, SIGN_IN_CODE_LENGTH, SIGN_IN_CODE_REQUESTS_PER_IP } from '../../limits.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import type { AppEnv } from '../app.ts'
import getClientIp from '../getClientIp.ts'
import parseJson from '../parseJson.ts'
import requireSession from '../requireSession.ts'

const RequestSignInCodeSchema = z.object({
  email: z.email(),
})

const SignInSchema = z.object({
  email: z.email(),
  code: z.string().regex(new RegExp(`^\\d{${SIGN_IN_CODE_LENGTH}}$`)),
})

const auth = new Hono<AppEnv>()
  .post('/sign-in-code', async (c) => {
    const { email } = await parseJson(c, RequestSignInCodeSchema)
    await consumeRateLimit(c.var.db, `sign_in_code:ip:${getClientIp(c)}`, SIGN_IN_CODE_REQUESTS_PER_IP)

    await requestSignInCode(c.var.db, c.var.mailer, { email })
    return c.body(null, 204)
  })
  .post('/sign-in', async (c) => {
    const { email, code } = await parseJson(c, SignInSchema)
    await consumeRateLimit(c.var.db, `sign_in:ip:${getClientIp(c)}`, SIGN_IN_ATTEMPTS_PER_IP)

    const { token, user } = await signInWithCode(c.var.db, { email, code })
    return c.json({ token, user: { id: user.id, email: user.email, name: user.name } })
  })
  .post('/sign-out', requireSession, async (c) => {
    await revokeSession(c.var.db, c.var.session.id)
    return c.body(null, 204)
  })

export default auth
