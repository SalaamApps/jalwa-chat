import { MemberStatus } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import getFirstPeriodId from './getFirstPeriodId.ts'

/**
 * Works out the `linked` sources of a room for the people given, their linked accounts and their main accounts. A
 * main account has one linked source for each of its linked accounts that is in the room some other way and may be in
 * the workspace. Sources never reach a device, so they are rewritten rather than diffed. Returns everyone whose
 * membership may change.
 */
const syncLinkedSources = async (trx: Transaction<Database>, room: Room, userIds: string[]): Promise<string[]> => {
  if (userIds.length === 0) return []

  // Linked sources already in the room that involve these people. They find a main account even after the linked
  // account's workspace membership is gone.
  const existingSources = await trx
    .selectFrom('app.room_member_source')
    .select(['user_id', 'linked_user_id'])
    .where('room_id', '=', room.id)
    .where('source', '=', RoomMemberSource.linked)
    .where((eb) => eb.or([eb('user_id', 'in', userIds), eb('linked_user_id', 'in', userIds)]))
    .execute()

  const directLinks = await trx
    .selectFrom('sync.workspace_member')
    .select('linked_to_user_id')
    .where('workspace_id', '=', room.workspace_id)
    .where('user_id', 'in', userIds)
    .where('linked_to_user_id', 'is not', null)
    .execute()

  const mainUserIds = [
    ...new Set([
      ...userIds,
      ...existingSources.map((source) => source.user_id),
      ...directLinks.flatMap((link) => (link.linked_to_user_id ? [link.linked_to_user_id] : [])),
    ]),
  ]

  // Every current link of every main account involved, since a main account's linked sources are rewritten as a whole
  const linkRows = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .select([
      'sync.workspace_member.user_id',
      'sync.workspace_member.linked_to_user_id',
      'sync.workspace_member.expires_at',
      'sync.organisation_member.status',
    ])
    .where('sync.workspace_member.workspace_id', '=', room.workspace_id)
    .where('sync.workspace_member.linked_to_user_id', 'in', mainUserIds)
    .execute()

  const links = linkRows.flatMap((row) =>
    row.linked_to_user_id
      ? [
          {
            linkedUserId: row.user_id,
            mainUserId: row.linked_to_user_id,
            allowed: row.status === MemberStatus.active && (!row.expires_at || row.expires_at.getTime() > Date.now()),
          },
        ]
      : [],
  )

  const people = [
    ...new Set([
      ...userIds,
      ...existingSources.flatMap((source) => [source.user_id, source.linked_user_id ?? source.user_id]),
      ...links.flatMap((link) => [link.linkedUserId, link.mainUserId]),
    ]),
  ]

  await trx
    .deleteFrom('app.room_member_source')
    .where('room_id', '=', room.id)
    .where('source', '=', RoomMemberSource.linked)
    .where((eb) => eb.or([eb('user_id', 'in', people), eb('linked_user_id', 'in', people)]))
    .execute()

  const allowedLinks = links.filter((link) => link.allowed)
  if (allowedLinks.length === 0) return people

  const [linkedAccountSources, periods] = await Promise.all([
    trx
      .selectFrom('app.room_member_source')
      .select(['user_id', 'from_period_id'])
      .where('room_id', '=', room.id)
      .where(
        'user_id',
        'in',
        allowedLinks.map((link) => link.linkedUserId),
      )
      .execute(),
    trx.selectFrom('app.room_period').select(['id', 'start_seq']).where('room_id', '=', room.id).execute(),
  ])
  const sourcesByLinkedUserId = Map.groupBy(linkedAccountSources, (source) => source.user_id)
  const startSeqByPeriodId = new Map(periods.map((period) => [period.id, period.start_seq]))

  // The main account reads the room from where its linked account does, so it never reads further back
  const linkedSources = allowedLinks.flatMap((link) => {
    const sources = sourcesByLinkedUserId.get(link.linkedUserId)
    if (!sources) return []

    return [
      {
        room_id: room.id,
        user_id: link.mainUserId,
        source: RoomMemberSource.linked,
        linked_user_id: link.linkedUserId,
        from_period_id: getFirstPeriodId(sources, startSeqByPeriodId),
      },
    ]
  })

  if (linkedSources.length > 0) await trx.insertInto('app.room_member_source').values(linkedSources).execute()

  return people
}

export default syncLinkedSources
