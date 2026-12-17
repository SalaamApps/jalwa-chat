import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomKind, RoomMemberSource, RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import type { Database } from '../../database/types.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import projectSupportConversation from './projectSupportConversation.ts'

/**
 * The actor's private conversation with their workspace's admins, made the first time they open it. Its members are
 * the person and, for a linked account, the main account. The workspace's admins read and answer every one without
 * joining it, as a team.
 */
const openSupportConversation = async (
  trx: Transaction<Database>,
  actor: Actor,
  // A report reaches the admins even where Message the admins is off; reportMessage checks the reporter reads it
  { workspaceId, isForReport = false }: { workspaceId: string; isForReport?: boolean },
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select(['id', 'organisation_id'])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')
  if (!isForReport) {
    assertCan(actor, 'support.open', { type: 'workspace', organisationId: workspace.organisation_id, workspaceId })
  }

  const existing = await trx
    .selectFrom('app.room')
    .selectAll()
    .where('workspace_id', '=', workspaceId)
    .where('support_user_id', '=', actor.userId)
    .executeTakeFirst()
  if (existing) return existing

  const room = await trx
    .insertInto('app.room')
    .values({
      organisation_id: workspace.organisation_id,
      workspace_id: workspaceId,
      kind: RoomKind.support,
      name: 'Admins',
      post_permission: RoomPostPermission.everyone,
      audience: RoomAudience.selected,
      allow_forwarding: false,
      support_user_id: actor.userId,
      created_by_user_id: actor.userId,
    })
    // Two devices opening it at once make one
    .onConflict((conflict) =>
      conflict.columns(['workspace_id', 'support_user_id']).where('support_user_id', 'is not', null).doNothing(),
    )
    .returningAll()
    .executeTakeFirst()
  if (!room) {
    return trx
      .selectFrom('app.room')
      .selectAll()
      .where('workspace_id', '=', workspaceId)
      .where('support_user_id', '=', actor.userId)
      .executeTakeFirstOrThrow()
  }

  await grantRoomAccess(trx, {
    roomId: room.id,
    userIds: [actor.userId],
    source: RoomMemberSource.direct,
    role: RoomRole.member,
    grantedByUserId: actor.userId,
  })
  await projectSupportConversation(trx, room)

  return room
}

export default openSupportConversation
