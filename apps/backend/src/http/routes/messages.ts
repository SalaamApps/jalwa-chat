import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import {
  FORWARD_MESSAGES_MAX,
  FORWARD_ROOMS_MAX,
  MESSAGE_CONTENT_MAX_LENGTH,
  POLL_OPTION_MAX_LENGTH,
  POLL_OPTIONS_MAX,
  POLL_QUESTION_MAX_LENGTH,
} from '@jalwa/shared/limits'
import { AttachmentKind } from '@jalwa/shared/messages'
import { ThumbhashSchema, WaveformSchema } from '@jalwa/shared/uploads/tableSchemas'
import { Hono } from 'hono'
import { z } from 'zod'

import reportMessage from '../../domains/support/reportMessage.ts'
import addAttachment from '../../domains/files/addAttachment.ts'
import forwardMessages from '../../domains/forwarding/forwardMessages.ts'
import deleteMessage from '../../domains/messages/deleteMessage.ts'
import pinMessage from '../../domains/pins/pinMessage.ts'
import saveMessage from '../../domains/preferences/saveMessage.ts'
import unsaveMessage from '../../domains/preferences/unsaveMessage.ts'
import unpinMessage from '../../domains/pins/unpinMessage.ts'
import createPoll from '../../domains/polls/createPoll.ts'
import editMessage from '../../domains/messages/editMessage.ts'
import removeReaction from '../../domains/reactions/removeReaction.ts'
import setReaction from '../../domains/reactions/setReaction.ts'
import nudgeAboutMessage from '../../domains/nudges/nudgeAboutMessage.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema } from '../validators.ts'

export const MessageContentSchema = z.string().trim().min(1).max(MESSAGE_CONTENT_MAX_LENGTH)

export const AttachmentSchema = z.object({
  id: IdSchema.optional(),
  storedFileId: IdSchema,
  kind: z.enum(AttachmentKind),
  name: NameSchema.max(255),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
  thumbhash: ThumbhashSchema.nullable().optional(),
  waveform: WaveformSchema.nullable().optional(),
})

const CreatePollSchema = z.object({
  id: IdSchema.optional(),
  question: z.string().trim().min(1).max(POLL_QUESTION_MAX_LENGTH),
  options: z
    .array(z.object({ id: z.string().min(1).max(36), text: z.string().trim().min(1).max(POLL_OPTION_MAX_LENGTH) }))
    .max(POLL_OPTIONS_MAX),
  allowsMultiple: z.boolean().default(false),
  closesAt: z.coerce.date().nullable().optional(),
})

const AddAttachmentSchema = AttachmentSchema.extend({ position: z.number().int().nonnegative() })

const EditMessageSchema = z.object({
  content: MessageContentSchema,
  editedAt: z.coerce.date().optional(),
  editBaseAt: z.coerce.date().nullable(),
})

const SetReactionSchema = z.object({
  emoji: z.string().min(1).max(64),
  reactedAt: z.coerce.date().optional(),
})

const SaveMessageSchema = z.object({
  remindAt: z.coerce.date().nullable().optional(),
  completedAt: z.coerce.date().nullable().optional(),
})

const ReportMessageSchema = z.object({
  note: z.string().trim().min(1).max(MESSAGE_CONTENT_MAX_LENGTH).nullable().optional(),
})

const messages = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .post('/:messageId/nudges', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { userId } = await parseJson(c, z.object({ userId: z.uuid() }))

    await nudgeAboutMessage(c.var.db, c.var.actor, { messageId, userId })

    return c.body(null, 204)
  })
  .post('/:messageId/report', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { note = null } = await parseJson(c, ReportMessageSchema)
    const supportEmail = c.var.config.SUPPORT_EMAIL

    await c.var.db.transaction().execute((trx) => reportMessage(trx, c.var.actor, { messageId, note, supportEmail }))

    return c.body(null, 204)
  })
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
  .post('/:messageId/poll', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { id = crypto.randomUUID(), ...input } = await parseJson(c, CreatePollSchema)

    const poll = await c.var.db
      .transaction()
      .execute((trx) => createPoll(trx, c.var.actor, { id, messageId, ...input }))

    return c.json({ poll }, 201)
  })
  .put('/:messageId/pin', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const id = makeKeyedId('message_pin', messageId)

    await c.var.db.transaction().execute((trx) => pinMessage(trx, c.var.actor, { id, messageId }))

    return c.body(null, 204)
  })
  .delete('/:messageId/pin', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')

    await c.var.db.transaction().execute((trx) => unpinMessage(trx, c.var.actor, { messageId }))

    return c.body(null, 204)
  })
  // Several messages, selected together, in one go
  .post('/forward', async (c) => {
    const { messageIds, roomIds } = await parseJson(
      c,
      z.object({
        messageIds: z.array(IdSchema).min(1).max(FORWARD_MESSAGES_MAX),
        roomIds: z.array(IdSchema).min(1).max(FORWARD_ROOMS_MAX),
      }),
    )

    const forwards = await c.var.db
      .transaction()
      .execute((trx) => forwardMessages(trx, c.var.actor, { messageIds, roomIds }))

    return c.json({ forwards }, 201)
  })
  .post('/:messageId/forward', async (c) => {
    const sourceMessageId = parseIdParam(c, 'messageId', 'message')
    const { roomIds } = await parseJson(c, z.object({ roomIds: z.array(IdSchema).min(1).max(FORWARD_ROOMS_MAX) }))

    const forwards = await c.var.db
      .transaction()
      .execute((trx) => forwardMessages(trx, c.var.actor, { messageIds: [sourceMessageId], roomIds }))

    return c.json({ forwards }, 201)
  })
  // Left out, the reminder and whether it's done stay as they are, so a notification's Snooze or Mark as done sends
  // only what it changes
  .put('/:messageId/saved', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')
    const { remindAt, completedAt } = await parseJson(c, SaveMessageSchema)
    const id = makeKeyedId('saved_message', c.var.actor.userId, messageId)

    await c.var.db
      .transaction()
      .execute((trx) => saveMessage(trx, c.var.actor, { id, messageId, remindAt, completedAt, savedAt: new Date() }))

    return c.body(null, 204)
  })
  .delete('/:messageId/saved', async (c) => {
    const messageId = parseIdParam(c, 'messageId', 'message')

    await c.var.db.transaction().execute((trx) => unsaveMessage(trx, c.var.actor, { messageId }))

    return c.body(null, 204)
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
