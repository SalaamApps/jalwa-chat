import { RoomPostPermission } from '@jalwa/shared/rooms'
import { Hono } from 'hono'
import { z } from 'zod'

import listMessages from '../../domains/messages/listMessages.ts'
import postMessage from '../../domains/messages/postMessage.ts'
import addRoomMembers from '../../domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../domains/rooms/leaveRoom.ts'
import removeRoomMember from '../../domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../domains/rooms/updateRoom.ts'
import ValidationError from '../../errors/ValidationError.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { MessageContentSchema } from './messages.ts'
import { IdSchema, NameSchema } from '../validators.ts'

const UpdateRoomSchema = z.object({
  name: NameSchema.optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  postPermission: z.enum(RoomPostPermission).optional(),
})

const AddRoomMembersSchema = z.object({
  userIds: z.array(IdSchema).min(1).max(500),
})

const PostMessageSchema = z.object({
  id: IdSchema.optional(),
  content: MessageContentSchema,
  replyToMessageId: IdSchema.nullable().optional(),
  threadId: IdSchema.nullable().optional(),
  clientCreatedAt: z.coerce.date().optional(),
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
  .post('/:roomId/members', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const { userIds } = await parseJson(c, AddRoomMembersSchema)

    await c.var.db.transaction().execute((trx) => addRoomMembers(trx, c.var.actor, { roomId, userIds }))

    return c.body(null, 204)
  })
  .delete('/:roomId/members/:userId', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const userId = parseIdParam(c, 'userId', 'member')

    await c.var.db.transaction().execute((trx) => removeRoomMember(trx, c.var.actor, { roomId, userId }))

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
    const { id = crypto.randomUUID(), clientCreatedAt = new Date(), ...input } = await parseJson(c, PostMessageSchema)

    const message = await c.var.db
      .transaction()
      .execute((trx) => postMessage(trx, c.var.actor, { id, roomId, clientCreatedAt, ...input }))

    return c.json({ message }, 201)
  })
  .get('/:roomId/messages', async (c) => {
    const roomId = parseIdParam(c, 'roomId', 'room')
    const query = ListMessagesSchema.safeParse(c.req.query())
    if (!query.success) {
      throw new ValidationError(
        query.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      )
    }
    const { beforeSeq, limit } = query.data

    const page = await listMessages(c.var.db, c.var.actor, { roomId, beforeSeq, limit })

    return c.json({ messages: page })
  })

export default rooms
