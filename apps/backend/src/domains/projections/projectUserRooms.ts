import { RoomKind } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import type { ProjectionScope } from './ProjectionScope.ts'

type DesiredUserRoom = {
  user_id: string
  room_id: string
  workspace_id: string
  organisation_id: string
  kind: RoomKind
  name: string
  description: string | null
  post_permission: Database['app.room']['post_permission']
  audience: Database['app.room']['audience']
  allow_forwarding: boolean
  joined: boolean
}

const COPIED_COLUMNS = [
  'kind',
  'name',
  'description',
  'post_permission',
  'audience',
  'allow_forwarding',
  'joined',
] as const

/**
 * Recomputes people's room list entries within the scope. A person gets an entry for every room they are a member
 * of, joined, and for every room of a workspace they run, not joined unless they are a member. Support conversations
 * stay off the list of admins who are not in them, since the admins' inbox shows those. Writes only the difference.
 */
const projectUserRooms = async (trx: Transaction<Database>, scope: ProjectionScope) => {
  const roomsQuery = trx
    .selectFrom('app.room')
    .select([
      'app.room.id',
      'app.room.workspace_id',
      'app.room.organisation_id',
      'app.room.kind',
      'app.room.name',
      'app.room.description',
      'app.room.post_permission',
      'app.room.audience',
      'app.room.allow_forwarding',
    ])
    .where('app.room.deleted_at', 'is', null)
  const rooms = await (
    'roomId' in scope
      ? roomsQuery.where('app.room.id', '=', scope.roomId)
      : roomsQuery.where('app.room.workspace_id', '=', scope.workspaceId)
  ).execute()

  const roomIds = rooms.map((room) => room.id)
  const workspaceIds = [...new Set(rooms.map((room) => room.workspace_id))]
  const userIds = scope.userIds

  const [members, admins, existing] = await Promise.all([
    roomIds.length === 0
      ? []
      : trx
          .selectFrom('sync.room_member')
          .select(['user_id', 'room_id'])
          .where('room_id', 'in', roomIds)
          .where('left_at', 'is', null)
          .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
          .execute(),
    workspaceIds.length === 0
      ? []
      : trx
          .selectFrom('sync.admin_workspace')
          .select(['user_id', 'workspace_id'])
          .where('workspace_id', 'in', workspaceIds)
          .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
          .execute(),
    'roomId' in scope
      ? trx
          .selectFrom('sync.user_room')
          .selectAll()
          .where('room_id', '=', scope.roomId)
          .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
          .execute()
      : trx
          .selectFrom('sync.user_room')
          .selectAll()
          .where('workspace_id', '=', scope.workspaceId)
          .where('user_id', 'in', scope.userIds)
          .execute(),
  ])

  if (userIds?.length === 0) return

  const roomsById = new Map(rooms.map((room) => [room.id, room]))
  const memberKeys = new Set(members.map((member) => `${member.user_id}:${member.room_id}`))
  const desiredByKey = new Map<string, DesiredUserRoom>()

  const addDesired = (userId: string, roomId: string) => {
    const room = roomsById.get(roomId)
    if (!room) return
    const joined = memberKeys.has(`${userId}:${roomId}`)
    if (!joined && room.kind === RoomKind.support) return

    desiredByKey.set(`${userId}:${roomId}`, {
      user_id: userId,
      room_id: room.id,
      workspace_id: room.workspace_id,
      organisation_id: room.organisation_id,
      kind: room.kind,
      name: room.name,
      description: room.description,
      post_permission: room.post_permission,
      audience: room.audience,
      allow_forwarding: room.allow_forwarding,
      joined,
    })
  }

  for (const member of members) addDesired(member.user_id, member.room_id)
  for (const admin of admins) {
    for (const room of rooms) {
      if (room.workspace_id === admin.workspace_id) addDesired(admin.user_id, room.id)
    }
  }

  const existingByKey = new Map(existing.map((row) => [`${row.user_id}:${row.room_id}`, row]))

  const staleIds = existing.filter((row) => !desiredByKey.has(`${row.user_id}:${row.room_id}`)).map((row) => row.id)
  const missing = [...desiredByKey.values()].filter((row) => !existingByKey.has(`${row.user_id}:${row.room_id}`))
  const changed = [...desiredByKey.values()].flatMap((row) => {
    const current = existingByKey.get(`${row.user_id}:${row.room_id}`)
    if (!current) return []
    return COPIED_COLUMNS.some((column) => current[column] !== row[column]) ? [{ id: current.id, row }] : []
  })

  if (staleIds.length > 0) await trx.deleteFrom('sync.user_room').where('id', 'in', staleIds).execute()

  if (missing.length > 0) {
    await trx
      .insertInto('sync.user_room')
      .values(missing)
      .onConflict((conflict) => conflict.columns(['user_id', 'room_id']).doNothing())
      .execute()
  }

  for (const { id, row } of changed) {
    await trx
      .updateTable('sync.user_room')
      .set({
        kind: row.kind,
        name: row.name,
        description: row.description,
        post_permission: row.post_permission,
        audience: row.audience,
        allow_forwarding: row.allow_forwarding,
        joined: row.joined,
      })
      .where('id', '=', id)
      .execute()
  }
}

export default projectUserRooms
