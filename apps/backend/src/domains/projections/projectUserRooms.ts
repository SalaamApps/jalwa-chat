import { LabelAudience } from '@jalwa/shared/labels'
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
  members_hidden: boolean
  auto_delete_hours: number | null
  delete_at: Date | null
  joined: boolean
  label_ids: string[]
  // Never change, so only an insert writes them
  created_at: Date
  created_by_user_id: string | null
}

const COPIED_COLUMNS = [
  'kind',
  'name',
  'description',
  'post_permission',
  'audience',
  'allow_forwarding',
  'members_hidden',
  'auto_delete_hours',
  'joined',
] as const

// Postgres takes at most 65,535 parameters in a statement
const BATCH_SIZE = 1000

/**
 * Recomputes people's room list entries within the scope. A person gets an entry for every room they are a member
 * of, joined, and for every room of a workspace they run, not joined unless they are a member. Support conversations
 * stay off the list of admins who are not in them, since the admins' inbox shows those. Writes only the difference.
 *
 * Each entry carries the room's labels the person may see: labels for everyone, and for people who run the workspace,
 * labels for admins only too.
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
      'app.room.members_hidden',
      'app.room.auto_delete_hours',
      'app.room.delete_at',
      'app.room.support_user_id',
      'app.room.created_at',
      'app.room.created_by_user_id',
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

  const [members, admins, existing, roomLabels] = await Promise.all([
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
    roomIds.length === 0
      ? []
      : trx
          .selectFrom('app.room_label')
          .innerJoin('sync.label', 'sync.label.id', 'app.room_label.label_id')
          .leftJoin('sync.label_group', 'sync.label_group.id', 'sync.label.group_id')
          .select(['app.room_label.room_id', 'sync.label.id', 'sync.label.audience'])
          .where('app.room_label.room_id', 'in', roomIds)
          .where('sync.label.archived_at', 'is', null)
          .orderBy((eb) => eb.fn.coalesce('sync.label_group.position', eb.lit(2147483647)))
          .orderBy('sync.label_group.id')
          .orderBy('sync.label.position')
          .orderBy('sync.label.id')
          .execute(),
  ])

  if (userIds?.length === 0) return

  const roomsById = new Map(rooms.map((room) => [room.id, room]))
  const memberKeys = new Set(members.map((member) => `${member.user_id}:${member.room_id}`))
  const adminKeys = new Set(admins.map((admin) => `${admin.user_id}:${admin.workspace_id}`))
  const labelsByRoomId = Map.groupBy(roomLabels, (label) => label.room_id)
  const desiredByKey = new Map<string, DesiredUserRoom>()

  const addDesired = (userId: string, roomId: string) => {
    const room = roomsById.get(roomId)
    if (!room) return
    const joined = memberKeys.has(`${userId}:${roomId}`)
    // A support conversation is on the list of the person it is with and their main account, never on an admin's,
    // even after they answer in it: the admins' inbox shows those
    const runsWorkspace = adminKeys.has(`${userId}:${room.workspace_id}`)
    if (room.kind === RoomKind.support && (!joined || (runsWorkspace && room.support_user_id !== userId))) return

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
      members_hidden: room.members_hidden,
      auto_delete_hours: room.auto_delete_hours,
      delete_at: room.delete_at,
      joined,
      label_ids: (labelsByRoomId.get(room.id) ?? [])
        .filter((label) => label.audience === LabelAudience.everyone || adminKeys.has(`${userId}:${room.workspace_id}`))
        .map((label) => label.id),
      created_at: room.created_at,
      created_by_user_id: room.created_by_user_id,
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
    const differs =
      COPIED_COLUMNS.some((column) => current[column] !== row[column]) ||
      current.delete_at?.getTime() !== row.delete_at?.getTime() ||
      JSON.stringify(current.label_ids) !== JSON.stringify(row.label_ids)
    return differs ? [{ id: current.id, row }] : []
  })

  if (staleIds.length > 0) await trx.deleteFrom('sync.user_room').where('id', 'in', staleIds).execute()

  for (let start = 0; start < missing.length; start += BATCH_SIZE) {
    await trx
      .insertInto('sync.user_room')
      .values(
        missing.slice(start, start + BATCH_SIZE).map((row) => ({ ...row, label_ids: JSON.stringify(row.label_ids) })),
      )
      .onConflict((conflict) => conflict.columns(['user_id', 'room_id']).doNothing())
      .execute()
  }

  // Rows that change together mostly get the same values, as when a room is renamed, so each set is one statement
  const changesBySet = new Map<string, { row: DesiredUserRoom; ids: string[] }>()
  for (const { id, row } of changed) {
    const key = JSON.stringify([...COPIED_COLUMNS.map((column) => row[column]), row.delete_at, row.label_ids])
    const change = changesBySet.get(key) ?? { row, ids: [] }
    change.ids.push(id)
    changesBySet.set(key, change)
  }

  for (const { row, ids } of changesBySet.values()) {
    for (let start = 0; start < ids.length; start += BATCH_SIZE) {
      await trx
        .updateTable('sync.user_room')
        .set({
          kind: row.kind,
          name: row.name,
          description: row.description,
          post_permission: row.post_permission,
          audience: row.audience,
          allow_forwarding: row.allow_forwarding,
          members_hidden: row.members_hidden,
          auto_delete_hours: row.auto_delete_hours,
          delete_at: row.delete_at,
          joined: row.joined,
          label_ids: JSON.stringify(row.label_ids),
        })
        .where('id', 'in', ids.slice(start, start + BATCH_SIZE))
        .execute()
    }
  }
}

export default projectUserRooms
