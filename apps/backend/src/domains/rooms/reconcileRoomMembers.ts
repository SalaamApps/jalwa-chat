import { getWorkspaceRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import { RoomEventType } from '@jalwa/shared/messages'
import { MemberStatus } from '@jalwa/shared/roles'
import { RoomMemberSource } from '@jalwa/shared/rooms'
import { sql, type Transaction } from 'kysely'

import type { Database, Room } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import projectRoomReceiptsJob, { RECEIPTS_DELAY_MS } from '../../jobs/kinds/projectRoomReceiptsJob.ts'
import projectMemberVisibility from '../projections/projectMemberVisibility.ts'
import projectRoomReaders from '../projections/projectRoomReaders.ts'
import projectTaskAccess from '../projections/projectTaskAccess.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import { makeReadCursorId } from '../reading/setReadCursor.ts'
import projectPollRecipients from '../polls/projectPollRecipients.ts'
import projectTodoRecipients from '../todos/projectTodoRecipients.ts'
import findShownLabelIds from '../labels/findShownLabelIds.ts'
import decideRoomMembers from './decideRoomMembers.ts'
import recordRoomEvents from './recordRoomEvents.ts'
import syncLinkedSources from './syncLinkedSources.ts'

type ReconcileRoomMembers = {
  // Only these people. Leave out to reconcile everyone with a source or a member row.
  userIds?: string[]
  // Writes no "left" line for anyone who leaves
  isQuiet?: boolean
}

/**
 * Works out room_member from room_member_source for one room, then the members' own room list entries and reader
 * rows. The only writer of room_member. Recomputes from the sources rather than patching, so running it twice is
 * harmless and running it with no userIds repairs the whole room.
 *
 * The caller holds the room's lock, from lockRoom.
 */
const reconcileRoomMembers = async (
  trx: Transaction<Database>,
  room: Room,
  { userIds, isQuiet = false }: ReconcileRoomMembers = {},
) => {
  if (userIds?.length === 0) return []

  // With no list, everyone with a source or a row in the room
  const startingIds =
    userIds ??
    (
      await trx
        .selectFrom('app.room_member_source')
        .select('user_id')
        .where('room_id', '=', room.id)
        .union(trx.selectFrom('sync.room_member').select('user_id').where('room_id', '=', room.id))
        .execute()
    ).map((row) => row.user_id)

  const affectedIds = await syncLinkedSources(trx, room, startingIds)
  if (affectedIds.length === 0) return []

  const [sources, existing] = await Promise.all([
    trx
      .selectFrom('app.room_member_source')
      .select(['user_id', 'role', 'source'])
      .where('room_id', '=', room.id)
      .where('user_id', 'in', affectedIds)
      .execute(),
    trx
      .selectFrom('sync.room_member')
      .select(['id', 'user_id', 'role', 'runs_workspace', 'name', 'title', 'label_ids', 'left_at'])
      .where('room_id', '=', room.id)
      .where('user_id', 'in', affectedIds)
      .execute(),
  ])

  const peopleIds = [...new Set([...sources.map((source) => source.user_id), ...existing.map((row) => row.user_id)])]
  if (peopleIds.length === 0) return []

  // A person stays out of the room while they cannot be in its workspace: suspended, gone, or a guest whose time
  // is up. Their sources stay, so access comes back as it was.
  const people = await trx
    .selectFrom('app.user')
    .leftJoin('sync.workspace_member', (join) =>
      join
        .onRef('sync.workspace_member.user_id', '=', 'app.user.id')
        .on('sync.workspace_member.workspace_id', '=', room.workspace_id),
    )
    .leftJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'app.user.id')
        .on('sync.organisation_member.organisation_id', '=', room.organisation_id),
    )
    .select([
      'app.user.id',
      'app.user.name',
      'app.user.preferred_name',
      'app.user.title',
      'app.user.deleted_at',
      'sync.workspace_member.role as workspace_role',
      'sync.workspace_member.expires_at',
      'sync.workspace_member.linked_to_user_id',
      'sync.organisation_member.status',
    ])
    .where('app.user.id', 'in', peopleIds)
    .execute()

  const getShownLabelIds = await findShownLabelIds(trx, { organisationId: room.organisation_id, userIds: peopleIds })

  const now = Date.now()
  const workspaceRolesThatRun = new Set(getWorkspaceRolesAllowing('room.read_all'))

  const isAllowedInWorkspace = (person: (typeof people)[number]): boolean =>
    !person.deleted_at &&
    person.workspace_role !== null &&
    person.status === MemberStatus.active &&
    (!person.expires_at || person.expires_at.getTime() > now)

  // A linked account is never in a room without its main account, so it is in only while its main account can be
  const peopleById = new Map(people.map((person) => [person.id, person]))
  const usersWithSources = new Set(sources.map((source) => source.user_id))
  const isEligible = (person: (typeof people)[number]): boolean => {
    if (!isAllowedInWorkspace(person)) return false
    if (!person.linked_to_user_id) return true

    const main = peopleById.get(person.linked_to_user_id)
    return Boolean(main && isAllowedInWorkspace(main) && usersWithSources.has(main.id))
  }

  const changes = decideRoomMembers(
    sources,
    existing,
    people.map((person) => ({
      userId: person.id,
      eligible: isEligible(person),
      runsWorkspace: person.workspace_role !== null && workspaceRolesThatRun.has(person.workspace_role),
      name: person.preferred_name ?? person.name,
      title: person.title,
      labelIds: getShownLabelIds(person.id, room.workspace_id),
    })),
  )

  const inserts = changes.flatMap((change) => (change.type === 'insert' ? [change] : []))
  if (inserts.length > 0) {
    // A new member starts with everything already in the room read, so a room read in full does not arrive with its
    // whole history unread
    await trx
      .insertInto('sync.read_cursor')
      .values(
        inserts.map((change) => ({
          id: makeReadCursorId(change.userId, room.id),
          user_id: change.userId,
          room_id: room.id,
          read_seq: room.last_seq,
          received_seq: room.last_seq,
        })),
      )
      .onConflict((conflict) => conflict.column('id').doNothing())
      .execute()

    await trx
      .insertInto('sync.room_member')
      .values(
        inserts.map((change) => ({
          room_id: room.id,
          workspace_id: room.workspace_id,
          room_period_id: room.current_period_id,
          user_id: change.userId,
          role: change.role,
          runs_workspace: change.runsWorkspace,
          name: change.name,
          title: change.title,
          label_ids: JSON.stringify(change.labelIds),
          // Read in the insert itself, so a first sign-in a moment ago isn't missed
          has_signed_in: sql<boolean>`exists (select 1 from app.user where id = ${change.userId} and first_signed_in_at is not null)`,
        })),
      )
      .execute()
  }

  // Every row written goes in the room's current period, where people added from when they joined read the member list
  for (const change of changes) {
    if (change.type === 'update') {
      await trx
        .updateTable('sync.room_member')
        .set({
          role: change.role,
          runs_workspace: change.runsWorkspace,
          name: change.name,
          title: change.title,
          label_ids: JSON.stringify(change.labelIds),
          room_period_id: room.current_period_id,
          left_at: null,
          ...(change.rejoined ? { joined_at: new Date() } : {}),
        })
        .where('id', '=', change.id)
        .execute()
    }

    if (change.type === 'leave') {
      await trx
        .updateTable('sync.room_member')
        .set({ room_period_id: room.current_period_id, left_at: new Date() })
        .where('id', '=', change.id)
        .execute()
    }

    if (change.type === 'copy') {
      await trx
        .updateTable('sync.room_member')
        .set({
          room_period_id: room.current_period_id,
          name: change.name,
          title: change.title,
          label_ids: JSON.stringify(change.labelIds),
        })
        .where('id', '=', change.id)
        .execute()
    }
  }

  // An admin who posts without joining is added with the source `posted`, which writes no "joined" line
  const isOnlyPosted = (userId: string) =>
    sources.filter((source) => source.user_id === userId).every((source) => source.source === RoomMemberSource.posted)
  const userIdsByMemberId = new Map(existing.map((member) => [member.id, member.user_id]))

  await recordRoomEvents(
    trx,
    room,
    // A room that hides its members says nothing of who comes and goes
    changes.flatMap((change): { type: RoomEventType; userId: string }[] => {
      if (room.members_hidden) return []
      if (change.type === 'insert' && !isOnlyPosted(change.userId)) {
        return [{ type: RoomEventType.memberJoined, userId: change.userId }]
      }
      const userId = 'id' in change ? userIdsByMemberId.get(change.id) : undefined
      if (!userId) return []
      if (change.type === 'update' && change.rejoined && !isOnlyPosted(userId)) {
        return [{ type: RoomEventType.memberJoined, userId }]
      }
      if (change.type === 'leave' && !isQuiet) return [{ type: RoomEventType.memberLeft, userId }]
      return []
    }),
  )

  // Who joins or leaves changes the room's receipts, and a newcomer starts with everything read, sending no cursor
  if (changes.some((change) => change.type !== 'update' || change.rejoined)) {
    await enqueue(
      trx,
      projectRoomReceiptsJob,
      { roomId: room.id },
      { key: `project_room_receipts:${room.id}`, dueAt: new Date(Date.now() + RECEIPTS_DELAY_MS) },
    )
  }

  await projectMemberVisibility(trx, { roomId: room.id })
  await projectRoomReaders(trx, { roomId: room.id, userIds: peopleIds })
  await projectTaskAccess(trx, { roomId: room.id, userIds: peopleIds })
  await projectTodoRecipients(trx, { roomId: room.id, userIds: peopleIds })
  await projectPollRecipients(trx, { roomId: room.id, userIds: peopleIds })
  await projectUserRooms(trx, { roomId: room.id, userIds: peopleIds })

  return changes
}

export default reconcileRoomMembers
