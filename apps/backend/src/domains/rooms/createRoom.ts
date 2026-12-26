import type { Actor } from '@jalwa/shared/permissions/Actor'
import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'
import { RoomRole } from '@jalwa/shared/roles'
import { RoomAudience, RoomKind, RoomMemberSource, type RoomPostPermission } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import assertCan from '../../permissions/assertCan.ts'
import addRoomPersonLabel from '../labels/addRoomPersonLabel.ts'
import setRoomLabels from '../labels/setRoomLabels.ts'
import assertCanAddPeople from './assertCanAddPeople.ts'
import assertValidRoomDeletion from './assertValidRoomDeletion.ts'
import projectUserRooms from '../projections/projectUserRooms.ts'
import grantRoomAccess from './grantRoomAccess.ts'

type CreateRoom = {
  workspaceId: string
  name: string
  description?: string | null
  postPermission: RoomPostPermission
  audience: RoomAudience
  memberUserIds?: string[]
  // Labels for people, which bring in everyone who has them, now and later
  personLabelIds?: string[]
  // Room labels, which sort everyone's room list
  labelIds?: string[]
  autoDeleteHours?: number | null
  deleteAt?: Date | null
}

/**
 * Makes a room. Whoever makes it is its admin and reads it in full, so someone who may make rooms but does not run
 * the workspace can still run the rooms they make. A workspace room holds everyone in the workspace. It can start with
 * people, labels for people and room labels, as Room details would add them.
 */
const createRoom = async (
  trx: Transaction<Database>,
  actor: Actor,
  {
    workspaceId,
    name,
    description = null,
    postPermission,
    audience,
    memberUserIds = [],
    personLabelIds = [],
    labelIds = [],
    autoDeleteHours = null,
    deleteAt = null,
  }: CreateRoom,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select(['id', 'organisation_id'])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')

  const organisationId = workspace.organisation_id
  assertCan(actor, 'room.create', { type: 'workspace', organisationId, workspaceId })
  if (audience === RoomAudience.workspace && !reachesWholeWorkspace(actor, workspaceId)) throw new ForbiddenError()
  await assertCanAddPeople(trx, actor, { organisationId, workspaceId, userIds: memberUserIds })
  assertValidRoomDeletion(RoomKind.room, { deleteAt })

  const room = await trx
    .insertInto('app.room')
    .values({
      organisation_id: organisationId,
      workspace_id: workspaceId,
      kind: RoomKind.room,
      name,
      description,
      post_permission: postPermission,
      audience,
      auto_delete_hours: autoDeleteHours,
      delete_at: deleteAt,
      // Forwarding out of a room with auto-delete starts off
      allow_forwarding: autoDeleteHours === null,
      created_by_user_id: actor.userId,
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  await grantRoomAccess(trx, {
    roomId: room.id,
    userIds: [actor.userId],
    source: RoomMemberSource.direct,
    role: RoomRole.admin,
    grantedByUserId: actor.userId,
  })

  const otherMemberIds = [...new Set(memberUserIds)].filter((userId) => userId !== actor.userId)
  await grantRoomAccess(trx, {
    roomId: room.id,
    userIds: otherMemberIds,
    source: RoomMemberSource.direct,
    grantedByUserId: actor.userId,
  })

  if (audience === RoomAudience.workspace) {
    const workspaceMembers = await trx
      .selectFrom('sync.workspace_member')
      .select('user_id')
      .where('workspace_id', '=', workspaceId)
      .execute()

    await grantRoomAccess(trx, {
      roomId: room.id,
      userIds: workspaceMembers.map((member) => member.user_id),
      source: RoomMemberSource.workspace,
      grantedByUserId: actor.userId,
    })
  }

  // Everyone who runs the workspace has the room on their list, though only its members were granted access above
  await projectUserRooms(trx, { roomId: room.id })

  for (const labelId of new Set(personLabelIds)) await addRoomPersonLabel(trx, actor, { roomId: room.id, labelId })
  if (labelIds.length > 0) await setRoomLabels(trx, actor, { roomId: room.id, labelIds })

  await recordAuditEvent(trx, {
    organisationId,
    workspaceId,
    actorUserId: actor.userId,
    action: 'room.create',
    subjectType: 'room',
    subjectId: room.id,
    details: { audience, postPermission },
  })

  return room
}

export default createRoom
