import { Hono } from 'hono'
import { z } from 'zod'

import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'

import setRoomPreference from '../../domains/preferences/setRoomPreference.ts'
import { isPushReceipt } from '../../domains/push/pushReceipt.ts'
import setReadCursor, { makeReadCursorId } from '../../domains/reading/setReadCursor.ts'
import UnauthenticatedError from '../../errors/UnauthenticatedError.ts'
import loadActor from '../../permissions/loadActor.ts'
import type { AppEnv } from '../app.ts'
import parseJson from '../parseJson.ts'

const PushReceiptSchema = z.object({
  userId: z.uuid(),
  roomId: z.uuid(),
  seq: z.int().nonnegative(),
  receipt: z.string().max(128),
  // Mark read from the notification, rather than only that it arrived
  read: z.boolean().default(false),
})

/**
 * What a phone says about a push it was sent: that it arrived, for the sender's two ticks, or that it was marked read
 * from the notification. Signed in by the push's own receipt rather than a session, as the iPhone's notification
 * service extension posts it and can't read the app's session tokens.
 */
const push = new Hono<AppEnv>().post('/receipts', async (c) => {
  const { userId, roomId, seq, receipt, read } = await parseJson(c, PushReceiptSchema)
  if (!isPushReceipt(c.var.config.SECRET_KEY, { userId, roomId, seq }, receipt)) throw new UnauthenticatedError()

  const actor = await loadActor(c.var.db, userId)
  const id = makeReadCursorId(userId, roomId, null, null)
  // Someone removed from the room since is refused, as on any cursor move
  await c.var.db.transaction().execute(async (trx) => {
    await setReadCursor(trx, actor, { id, roomId, readSeq: read ? seq : 0, receivedSeq: seq })
    // As Mark read in the app, which also clears a room marked unread by hand
    if (read) {
      await setRoomPreference(trx, actor, {
        id: makeKeyedId('room_preference', userId, roomId),
        roomId,
        changes: { markedUnread: false },
        updatedAt: new Date(),
      })
    }
  })

  return c.body(null, 204)
})

export default push
