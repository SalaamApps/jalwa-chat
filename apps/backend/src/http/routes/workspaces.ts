import { RoomAudience, RoomPostPermission } from '@jalwa/shared/rooms'
import { Hono } from 'hono'
import { z } from 'zod'

import createRoom from '../../domains/rooms/createRoom.ts'
import parseIdParam from '../parseIdParam.ts'
import parseJson from '../parseJson.ts'
import requireActor, { type ActorEnv } from '../requireActor.ts'
import requireSession from '../requireSession.ts'
import { IdSchema, NameSchema } from '../validators.ts'

const CreateRoomSchema = z.object({
  name: NameSchema,
  description: z.string().trim().max(1000).nullable().optional(),
  postPermission: z.enum(RoomPostPermission).default(RoomPostPermission.everyone),
  audience: z.enum(RoomAudience).default(RoomAudience.selected),
  memberUserIds: z.array(IdSchema).max(500).default([]),
})

const workspaces = new Hono<ActorEnv>().use(requireSession, requireActor).post('/:workspaceId/rooms', async (c) => {
  const workspaceId = parseIdParam(c, 'workspaceId', 'workspace')
  const input = await parseJson(c, CreateRoomSchema)

  const room = await c.var.db.transaction().execute((trx) => createRoom(trx, c.var.actor, { workspaceId, ...input }))

  return c.json({ room }, 201)
})

export default workspaces
