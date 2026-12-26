import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import { roomMemberAllows, workspaceRoleActionsOf } from '../../permissions/roomMemberAllows.ts'

// Someone in a room only for these reasons is there for someone else, so a task or poll for everyone does not ask them
const SOURCES_THAT_ASK_NOBODY: ReadonlySet<RoomMemberSource> = new Set([
  RoomMemberSource.linked,
  RoomMemberSource.posted,
])

// A task or a poll that asks people: who sent it, and the people it names, or null for everyone in the room
export type AskingItem = {
  id: string
  room_id: string
  room_period_id: string | null
  sender_user_id: string
  chosen_user_ids: string[] | null
}

/**
 * Who each task or poll asks, by its id. It asks only current members who can read its message, so someone added from
 * when they joined is never asked by an earlier one. One for everyone asks the room's members who do not run it,
 * leaving out anyone there only through a linked account or by posting. One that names people asks those of them in
 * the room. The sender is never asked. `userIds` limits it to some people, for a projection of only theirs.
 */
const findAskedMembers = async (trx: Transaction<Database>, items: AskingItem[], userIds?: string[]) => {
  const roomIds = [...new Set(items.map((item) => item.room_id))]
  if (roomIds.length === 0) return new Map<string, string[]>()

  const [members, sources, readers, periods] = await Promise.all([
    trx
      .selectFrom('sync.room_member')
      .select([
        'user_id',
        'room_id',
        'role',
        'runs_workspace',
        workspaceRoleActionsOf('sync.room_member').as('workspace_role_actions'),
      ])
      .where('room_id', 'in', roomIds)
      .where('left_at', 'is', null)
      .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
      .execute(),
    trx
      .selectFrom('app.room_member_source')
      .select(['user_id', 'room_id', 'source'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.room_reader')
      .select(['user_id', 'room_id'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
      .execute(),
    trx
      .selectFrom('sync.member_period')
      .select(['user_id', 'room_period_id'])
      .where('room_id', 'in', roomIds)
      .$if(Boolean(userIds), (query) => query.where('user_id', 'in', userIds ?? []))
      .execute(),
  ])

  const membersByRoomId = Map.groupBy(members, (member) => member.room_id)
  const askingSourceKeys = new Set(
    sources
      .filter((source) => !SOURCES_THAT_ASK_NOBODY.has(source.source))
      .map((source) => `${source.user_id}:${source.room_id}`),
  )
  const readerKeys = new Set(readers.map((reader) => `${reader.user_id}:${reader.room_id}`))
  const periodKeys = new Set(periods.map((period) => `${period.user_id}:${period.room_period_id}`))

  return new Map(
    items.map((item) => [
      item.id,
      (membersByRoomId.get(item.room_id) ?? [])
        .filter((member) => {
          if (member.user_id === item.sender_user_id) return false

          const canRead =
            member.runs_workspace ||
            readerKeys.has(`${member.user_id}:${item.room_id}`) ||
            (item.room_period_id !== null && periodKeys.has(`${member.user_id}:${item.room_period_id}`))
          if (!canRead) return false

          if (item.chosen_user_ids) return item.chosen_user_ids.includes(member.user_id)
          return (
            !member.runs_workspace &&
            !roomMemberAllows(member, 'todo.review_any') &&
            askingSourceKeys.has(`${member.user_id}:${item.room_id}`)
          )
        })
        .map((member) => member.user_id),
    ]),
  )
}

export default findAskedMembers
