import { PushKind } from '@jalwa/shared/pushes'
import { Hono } from 'hono'
import { z } from 'zod'

import isSignedInOnInstall from '../../domains/devices/isSignedInOnInstall.ts'
import { isPushReceipt } from '../../domains/push/pushReceipt.ts'
import receivePush from '../../domains/push/receivePush.ts'
import UnauthenticatedError from '../../errors/UnauthenticatedError.ts'
import loadActor from '../../permissions/loadActor.ts'
import type { AppEnv } from '../app.ts'
import parseJson from '../parseJson.ts'

const PushReceiptSchema = z.object({
  userId: z.uuid(),
  installId: z.uuid(),
  messageId: z.uuid(),
  kind: z.enum(PushKind),
  receipt: z.string().max(128),
  read: z.boolean().default(false),
})

/**
 * What a phone says about a push it was sent: that it arrived, answered with the text to show, as pushes carry none, or
 * that it was marked read from the notification. Signed in by the push's own receipt and the install's id rather
 * than a session, as the iPhone's notification service extension posts it and can't read the app's session tokens.
 */
const push = new Hono<AppEnv>().post('/receipts', async (c) => {
  const { userId, installId, messageId, kind, receipt, read } = await parseJson(c, PushReceiptSchema)
  if (!isPushReceipt(c.var.config.SECRET_KEY, { userId, messageId }, receipt)) throw new UnauthenticatedError()
  if (!(await isSignedInOnInstall(c.var.db, { userId, installId }))) throw new UnauthenticatedError()

  const actor = await loadActor(c.var.db, userId)
  const text = await receivePush(c.var.db, actor, { messageId, kind, read })
  return text ? c.json(text) : c.body(null, 204)
})

export default push
