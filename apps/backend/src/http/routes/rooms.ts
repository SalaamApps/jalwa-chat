import { ATTACHMENTS_PER_MESSAGE_MAX, MESSAGE_CONTENT_MAX_LENGTH } from '@jalwa/shared/limits'
import { NotificationLevel } from '@jalwa/shared/preferences'
import { RoomHistory, RoomPostPermission } from '@jalwa/shared/rooms'
import { Hono } from 'hono'
import { z } from 'zod'

import listRoomMemberSources from '../../domains/admin/listRoomMemberSources.ts'
import listRoomInvites from '../../domains/admin/listRoomInvites.ts'
import addRoomPersonLabel from '../../domains/labels/addRoomPersonLabel.ts'
import removeRoomPersonLabel from '../../domains/labels/removeRoomPersonLabel.ts'
import setRoomLabels from '../../domains/labels/setRoomLabels.ts'
import addAttachment from '../../domains/files/addAttachment.ts'
import listMessages from '../../domains/messages/listMessages.ts'
import setRoomPreference from '../../domains/preferences/setRoomPreference.ts'
import setReadCursor, { makeReadCursorId } from '../../domains/reading/setReadCursor.ts'
import postMessage from '../../domains/messages/postMessage.ts'
import addRoomMembers from '../../domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../domains/rooms/leaveRoom.ts'
import openRoom from '../../domains/rooms/openRoom.ts'
import removeRoomMember from '../../domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../domains/rooms/updateRoom.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { ROOM_AUTO_DELETE_HOURS_MAX } from '../../limits.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { AttachmentSchema } from './messages.ts'
import makeKeyedId from '@jalwa/shared/ids/makeKeyedId'
import { IdSchema, NameSchema } from '../validators.ts'

const UpdateRoomSchema = z.object({
  name: NameSchema.optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  postPermission: z.enum(RoomPostPermission).optional(),
  allowForwarding: z.boolean().optional(),
  membersHidden: z.boolean().optional(),
  autoDeleteHours: z.int().min(1).max(ROOM_AUTO_DELETE_HOURS_MAX).nullable().optional(),
  deleteAt: z.coerce.date().nullable().optional(),
})

const SetRoomLabelsSchema = z.object({
  labelIds: z.array(IdSchema).max(100),
})

const AddRoomPersonLabelSchema = z.object({
  labelId: IdSchema,
  history: z.enum(RoomHistory).default(RoomHistory.full),
})

const AddRoomMembersSchema = z.object({
  userIds: z.array(IdSchema).min(1).max(500),
  history: z.enum(RoomHistory).default(RoomHistory.full),
})

const PostMessageSchema = z
  .object({
    id: IdSchema.optional(),
    content: z.string().trim().max(MESSAGE_CONTENT_MAX_LENGTH).default(''),
    replyToMessageId: IdSchema.nullable().optional(),
    threadId: IdSchema.nullable().optional(),
    clientCreatedAt: z.coerce.date().optional(),
    attachments: z.array(AttachmentSchema).max(ATTACHMENTS_PER_MESSAGE_MAX).default([]),
  })
  .refine((message) => message.content.length > 0 || message.attachments.length > 0, {
    message: 'A message needs text or a file',
    path: ['content'],
  })

const SetReadCursorSchema = z.object({
  threadId: IdSchema.nullable().optional(),
  threadUserId: IdSchema.nullable().optional(),
  readSeq: z.number().int().nonnegative(),
  receivedSeq: z.number().int().nonnegative().optional(),
})

const SetRoomPreferenceSchema = z.object({
  pinned: z.boolean().optional(),
  notificationLevel: z.enum(NotificationLevel).nullable().optional(),
  mutedUntil: z.coerce.date().nullable().optional(),
  hidden: z.boolean().optional(),
  markedUnread: z.boolean().optional(),
  unreadFromSeq: z.number().int().positive().nullable().optional(),
  updatedAt: z.coerce.date().optional(),
})

const ListMessagesSchema = z.object({
  beforeSeq: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

const rooms = new Hono<ActorEnv>()
  .use(requireSession, requireActor)
  .patch('/:roomId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const input = await parseJson(c, UpdateRoomSchema)

    const room = await c.var.db.transaction().execute((trx) => updateRoom(trx, c.var.actor, { roomId, ...input }))

    return c.json({ room })
  })
  .post('/:roomId/open', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')

    await c.var.db.transaction().execute((trx) => openRoom(trx, c.var.actor, { roomId }))

    return c.body(null, 204)
  })
  .post('/:roomId/members', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const { userIds, history } = await parseJson(c, AddRoomMembersSchema)

    await c.var.db.transaction().execute((trx) => addRoomMembers(trx, c.var.actor, { roomId, userIds, history }))

    return c.body(null, 204)
  })
  .delete('/:roomId/members/:userId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const userId = parseIdParam(c, 'userId', 'member')
    const isQuiet = c.req.query('quiet') === 'true'

    await c.var.db.transaction().execute((trx) => removeRoomMember(trx, c.var.actor, { roomId, userId, isQuiet }))

    return c.body(null, 204)
  })
  .put('/:roomId/labels', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const { labelIds } = await parseJson(c, SetRoomLabelsSchema)

    await c.var.db.transaction().execute((trx) => setRoomLabels(trx, c.var.actor, { roomId, labelIds }))

    return c.body(null, 204)
  })
  .post('/:roomId/person-labels', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const { labelId, history } = await parseJson(c, AddRoomPersonLabelSchema)

    await c.var.db.transaction().execute((trx) => addRoomPersonLabel(trx, c.var.actor, { roomId, labelId, history }))

    return c.body(null, 204)
  })
  .delete('/:roomId/person-labels/:labelId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const labelId = parseIdParam(c, 'labelId', 'label')

    await c.var.db.transaction().execute((trx) => removeRoomPersonLabel(trx, c.var.actor, { roomId, labelId }))

    return c.body(null, 204)
  })
  .post('/:roomId/leave', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')

    await c.var.db.transaction().execute((trx) => leaveRoom(trx, c.var.actor, { roomId }))

    return c.body(null, 204)
  })
  .put('/:roomId/admins/:userId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const userId = parseIdParam(c, 'userId', 'member')

    await c.var.db.transaction().execute((trx) => setRoomAdmin(trx, c.var.actor, { roomId, userId, admin: true }))

    return c.body(null, 204)
  })
  .delete('/:roomId/admins/:userId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const userId = parseIdParam(c, 'userId', 'member')

    await c.var.db.transaction().execute((trx) => setRoomAdmin(trx, c.var.actor, { roomId, userId, admin: false }))

    return c.body(null, 204)
  })
  .post('/:roomId/messages', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const {
      id = crypto.randomUUID(),
      clientCreatedAt = new Date(),
      attachments,
      ...input
    } = await parseJson(c, PostMessageSchema)

    // The message and its files commit together or not at all, as they do when a device uploads them
    const result = await c.var.db.transaction().execute(async (trx) => {
      const message = await postMessage(trx, c.var.actor, { id, roomId, clientCreatedAt, ...input })
      const added = []
      for (const [position, { id: attachmentId = crypto.randomUUID(), ...attachment }] of attachments.entries()) {
        added.push(
          await addAttachment(trx, c.var.actor, c.var.storage, {
            id: attachmentId,
            messageId: message.id,
            position,
            ...attachment,
          }),
        )
      }
      return { message, attachments: added }
    })

    return c.json(result, 201)
  })
  .get('/:roomId/messages', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const query = ListMessagesSchema.safeParse(c.req.query())
    if (!query.success) throw ValidationError.fromZodError(query.error)
    const { beforeSeq, limit } = query.data

    const page = await listMessages(c.var.db, c.var.actor, { roomId, beforeSeq, limit })

    return c.json({ messages: page })
  })
  .put('/:roomId/read-cursor', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const {
      threadId = null,
      threadUserId = null,
      readSeq,
      receivedSeq = readSeq,
    } = await parseJson(c, SetReadCursorSchema)
    const id = makeReadCursorId(c.var.actor.userId, roomId, threadId, threadUserId)

    await c.var.db
      .transaction()
      .execute((trx) => setReadCursor(trx, c.var.actor, { id, roomId, threadId, threadUserId, readSeq, receivedSeq }))

    return c.body(null, 204)
  })
  .put('/:roomId/preference', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const { updatedAt = new Date(), ...changes } = await parseJson(c, SetRoomPreferenceSchema)
    const id = makeKeyedId('room_preference', c.var.actor.userId, roomId)

    await c.var.db
      .transaction()
      .execute((trx) => setRoomPreference(trx, c.var.actor, { id, roomId, changes, updatedAt }))

    return c.body(null, 204)
  })
  .get('/:roomId/member-sources', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')

    return c.json({ sources: await listRoomMemberSources(c.var.db, c.var.actor, { roomId }) })
  })
  .get('/:roomId/invites', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')

    return c.json({ invites: await listRoomInvites(c.var.db, c.var.actor, { roomId }) })
  })

export default rooms
