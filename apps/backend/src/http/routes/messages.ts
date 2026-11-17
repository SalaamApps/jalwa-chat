import { MESSAGE_CONTENT_MAX_LENGTH } from '@jalwa/shared/limits'
import { Hono } from 'hono'
import { z } from 'zod'

import deleteMessage from '../../domains/messages/deleteMessage.ts'
import editMessage from '../../domains/messages/editMessage.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'

export const MessageContentSchema = z.string().trim().min(1).max(MESSAGE_CONTENT_MAX_LENGTH)

const EditMessageSchema = z.object({
  content: MessageContentSchema,
  editedAt: z.coerce.date().optional(),
  editBaseAt: z.coerce.date().nullable(),
})

const messages = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .patch('/:messageId', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { content, editedAt = new Date(), editBaseAt } = await parseJson(c, EditMessageSchema)

    const message = await c.var.db
      .transaction()
      .execute((trx) => editMessage(trx, c.var.actor, { messageId, content, editedAt, editBaseAt }))

    return c.json({ message })
  })
  .delete('/:messageId', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')

    await c.var.db.transaction().execute((trx) => deleteMessage(trx, c.var.actor, { messageId }))

    return c.body(null, 204)
  })

export default messages
