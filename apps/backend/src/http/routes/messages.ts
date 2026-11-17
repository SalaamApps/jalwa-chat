import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { MESSAGE_CONTENT_MAX_LENGTH } from '@jalwa/shared/limits'
import { AttachmentKind } from '@jalwa/shared/messages'
import { Hono } from 'hono'
import { z } from 'zod'

import addAttachment from '../../domains/files/addAttachment.ts'
import deleteMessage from '../../domains/messages/deleteMessage.ts'
import editMessage from '../../domains/messages/editMessage.ts'
import removeReaction from '../../domains/reactions/removeReaction.ts'
import setReaction from '../../domains/reactions/setReaction.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema } from '../validators.ts'
import { ContentTypeSchema } from './files.ts'

export const MessageContentSchema = z.string().trim().min(1).max(MESSAGE_CONTENT_MAX_LENGTH)

export const AttachmentSchema = z.object({
  id: IdSchema.optional(),
  storedFileId: IdSchema,
  kind: z.enum(AttachmentKind),
  name: NameSchema.max(255),
  contentType: ContentTypeSchema,
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
})

const AddAttachmentSchema = AttachmentSchema.extend({ position: z.number().int().nonnegative().max(100) })

const EditMessageSchema = z.object({
  content: MessageContentSchema,
  editedAt: z.coerce.date().optional(),
  editBaseAt: z.coerce.date().nullable(),
})

const SetReactionSchema = z.object({
  emoji: z.string().min(1).max(64),
  reactedAt: z.coerce.date().optional(),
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
  .post('/:messageId/attachments', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { id = crypto.randomUUID(), ...input } = await parseJson(c, AddAttachmentSchema)

    const attachment = await c.var.db
      .transaction()
      .execute((trx) => addAttachment(trx, c.var.actor, c.var.storage, { id, messageId, ...input }))

    return c.json({ attachment }, 201)
  })
  .put('/:messageId/reaction', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { emoji, reactedAt = new Date() } = await parseJson(c, SetReactionSchema)
    const id = makeKeyedId('message_reaction', messageId, c.var.actor.userId)

    await c.var.db.transaction().execute((trx) => setReaction(trx, c.var.actor, { id, messageId, emoji, reactedAt }))

    return c.body(null, 204)
  })
  .delete('/:messageId/reaction', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')

    await c.var.db.transaction().execute((trx) => removeReaction(trx, c.var.actor, { messageId }))

    return c.body(null, 204)
  })

export default messages
