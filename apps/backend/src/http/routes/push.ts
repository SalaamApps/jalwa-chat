import { PushKind } from '@jalwa/shared/pushes'
import { Hono } from 'hono'
import { z } from 'zod'

import { isPushReceipt } from '../../domains/push/pushReceipt.ts'
import receivePush from '../../domains/push/receivePush.ts'
import UnauthenticatedError from '../../errors/UnauthenticatedError.ts'
import loadActor from '../../permissions/loadActor.ts'
import type { AppEnv } from '../app.ts'
import parseJson from '../parseJson.ts'

const PushReceiptSchema = z.object({
  userId: z.uuid(),
  messageId: z.uuid(),
  kind: z.enum(PushKind),
  receipt: z.string().max(128),
  read: z.boolean().default(false),
})

/**
 * What a phone says about a push it was sent: that it arrived, answered with the text to show, as pushes carry none, or
 * that it was marked read from the notification. Signed in by the push's own receipt rather than a session, as the
 * iPhone's notification service extension posts it and can't read the app's session tokens.
 */
const push = new Hono<AppEnv>().post('/receipts', async (c) => {
  const { userId, messageId, kind, receipt, read } = await parseJson(c, PushReceiptSchema)
  if (!isPushReceipt(c.var.config.SECRET_KEY, { userId, messageId }, receipt)) throw new UnauthenticatedError()

  const actor = await loadActor(c.var.db, userId)
  const text = await c.var.db.transaction().execute((trx) => receivePush(trx, actor, { messageId, kind, read }))
  return text ? c.json(text) : c.body(null, 204)
})

export default push
