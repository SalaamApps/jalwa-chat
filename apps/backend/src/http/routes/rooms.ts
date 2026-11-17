import { RoomPostPermission } from '@jalwa/shared/rooms'
import { Hono } from 'hono'
import { z } from 'zod'

import addRoomMembers from '../../domains/rooms/addRoomMembers.ts'
import leaveRoom from '../../domains/rooms/leaveRoom.ts'
import removeRoomMember from '../../domains/rooms/removeRoomMember.ts'
import setRoomAdmin from '../../domains/rooms/setRoomAdmin.ts'
import updateRoom from '../../domains/rooms/updateRoom.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema } from '../validators.ts'

const UpdateRoomSchema = z.object({
  name: NameSchema.optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  postPermission: z.enum(RoomPostPermission).optional(),
})

const AddRoomMembersSchema = z.object({
  userIds: z.array(IdSchema).min(1).max(500),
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

export default rooms
