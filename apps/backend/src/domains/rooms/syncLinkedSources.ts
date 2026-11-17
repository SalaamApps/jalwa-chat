import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'

/**
 * Works out the `linked` sources of a room for the people given, their linked accounts and their main accounts. A
 * main account has one linked source for each of its linked accounts that is in the room some other way. Sources
 * never reach a device, so they are rewritten rather than diffed. Returns everyone whose membership may change.
 */
const syncLinkedSources = async (trx: Transaction<Database>, room: Room, userIds: string[]): Promise<string[]> => {
  if (userIds.length === 0) return []

  // Every link of every main account involved, including links to people not in `userIds`, since the main account's
  // linked sources are rewritten as a whole
  const linkRows = await trx
    .selectFrom('sync.workspace_member')
    .select(['user_id', 'linked_to_user_id'])
    .where('workspace_id', '=', room.workspace_id)
    .where('linked_to_user_id', 'is not', null)
    .where((eb) =>
      eb.or([
        eb('linked_to_user_id', 'in', userIds),
        eb(
          'linked_to_user_id',
          'in',
          eb
            .selectFrom('sync.workspace_member as linked')
            .select('linked.linked_to_user_id')
            .where('linked.workspace_id', '=', room.workspace_id)
            .where('linked.user_id', 'in', userIds)
            .where('linked.linked_to_user_id', 'is not', null),
        ),
      ]),
    )
    .execute()
  const links = linkRows.flatMap((row) =>
    row.linked_to_user_id ? [{ linkedUserId: row.user_id, mainUserId: row.linked_to_user_id }] : [],
  )

  const people = [...new Set([...userIds, ...links.flatMap((link) => [link.linkedUserId, link.mainUserId])])]

  await trx
    .deleteFrom('app.room_member_source')
    .where('room_id', '=', room.id)
    .where('source', '=', RoomMemberSource.linked)
    .where((eb) => eb.or([eb('user_id', 'in', people), eb('linked_user_id', 'in', people)]))
    .execute()

  if (links.length === 0) return people

  const linkedAccountsInRoom = await trx
    .selectFrom('app.room_member_source')
    .select('user_id')
    .distinct()
    .where('room_id', '=', room.id)
    .where(
      'user_id',
      'in',
      links.map((link) => link.linkedUserId),
    )
    .execute()
  const inRoom = new Set(linkedAccountsInRoom.map((row) => row.user_id))

  const linkedSources = links
    .filter((link) => inRoom.has(link.linkedUserId))
    .map((link) => ({
      room_id: room.id,
      user_id: link.mainUserId,
      source: RoomMemberSource.linked,
      linked_user_id: link.linkedUserId,
    }))

  if (linkedSources.length > 0) await trx.insertInto('app.room_member_source').values(linkedSources).execute()

  return people
}

export default syncLinkedSources
