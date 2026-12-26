import type { Actor } from '@jalwa/shared/permissions/Actor'
import can from '@jalwa/shared/permissions/can'
import { MemberStatus } from '@jalwa/shared/roles'

import type { DatabaseExecutor } from '../../database/DatabaseExecutor.ts'
import NotInWorkspaceError from '../../errors/NotInWorkspaceError.ts'
import reachedUserIds from '../../permissions/reachedUserIds.ts'

type AssertCanAddPeople = {
  organisationId: string
  workspaceId: string
  userIds: string[]
}

/**
 * Checks that everyone being added to a room is an active member of its workspace. Someone who may not list the
 * workspace's members picks from the people in their own rooms, so each person must share a room with them. Otherwise
 * anyone could add a person they found by guessing an id.
 */
const assertCanAddPeople = async (
  trx: DatabaseExecutor,
  actor: Actor,
  { organisationId, workspaceId, userIds }: AssertCanAddPeople,
) => {
  const otherUserIds = [...new Set(userIds)].filter((userId) => userId !== actor.userId)
  if (otherUserIds.length === 0) return

  const workspaceMembers = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('sync.organisation_member', (join) =>
      join
        .onRef('sync.organisation_member.user_id', '=', 'sync.workspace_member.user_id')
        .onRef('sync.organisation_member.organisation_id', '=', 'sync.workspace_member.organisation_id'),
    )
    .select('sync.workspace_member.user_id')
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where('sync.workspace_member.user_id', 'in', otherUserIds)
    .where('sync.organisation_member.status', '=', MemberStatus.active)
    .where((eb) =>
      eb.or([
        eb('sync.workspace_member.expires_at', 'is', null),
        eb('sync.workspace_member.expires_at', '>', new Date()),
      ]),
    )
    .execute()

  if (workspaceMembers.length !== otherUserIds.length) throw new NotInWorkspaceError()

  if (can(actor, 'member.list', { type: 'workspace', organisationId, workspaceId })) {
    // A manager lists only the people they share a room with, and owners, so picks from those
    const reached = reachedUserIds(trx, actor, { organisationId, workspaceId })
    if (!reached) return
    const reachedPeople = await trx
      .selectFrom(reached.as('reached'))
      .select('reached.user_id')
      .where('reached.user_id', 'in', otherUserIds)
      .execute()
    if (reachedPeople.length !== otherUserIds.length) throw new NotInWorkspaceError()
    return
  }

  const sharedRoomMembers = await trx
    .selectFrom('sync.room_member as theirs')
    .innerJoin('sync.room_member as mine', 'mine.room_id', 'theirs.room_id')
    .select('theirs.user_id')
    .distinct()
    .where('mine.user_id', '=', actor.userId)
    .where('mine.left_at', 'is', null)
    .where('theirs.left_at', 'is', null)
    .where('theirs.workspace_id', '=', workspaceId)
    .where('theirs.user_id', 'in', otherUserIds)
    .execute()

  if (sharedRoomMembers.length !== otherUserIds.length) throw new NotInWorkspaceError()
}

export default assertCanAddPeople
