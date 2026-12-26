import reachesWholeWorkspace from '@jalwa/shared/permissions/reachesWholeWorkspace'
import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { RoomHistory, RoomKind, RoomMemberSource } from '@jalwa/shared/rooms'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import PrivateSupportConversationError from '../../errors/PrivateSupportConversationError.ts'
import ForbiddenError from '../../errors/ForbiddenError.ts'
import assertCan from '../../permissions/assertCan.ts'
import findRoomTargetOrFail from '../rooms/findRoomTargetOrFail.ts'
import grantRoomAccess from '../rooms/grantRoomAccess.ts'
import findApplicableLabelsOrFail from './findApplicableLabelsOrFail.ts'

type AddRoomPersonLabel = {
  roomId: string
  labelId: string
  // One choice for everyone who has the label now or gets it later
  history?: RoomHistory
}

/**
 * Adds a label for people to a room, so everyone who has it is a member, now and as people get it. Only people in the
 * room's workspace join, so an organisation's label never brings anyone in from another workspace. Workspace admins
 * only, since it changes who is in the room, possibly by dozens of people. Adding it again changes nothing.
 */
const addRoomPersonLabel = async (
  trx: Transaction<Database>,
  actor: Actor,
  { roomId, labelId, history = RoomHistory.full }: AddRoomPersonLabel,
) => {
  const { room } = await findRoomTargetOrFail(trx, roomId)
  const workspaceTarget = {
    type: 'workspace' as const,
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
  }
  assertCan(actor, 'label.manage', workspaceTarget)
  // Brings in everyone with the label, so only for a role that reaches everyone
  if (!reachesWholeWorkspace(actor, room.workspace_id)) throw new ForbiddenError()
  // Checked here too, since the label would otherwise stay on the room and fail everyone who gets it later
  if (room.kind === RoomKind.support) throw new PrivateSupportConversationError()

  await findApplicableLabelsOrFail(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    appliesTo: LabelAppliesTo.people,
    labelIds: [labelId],
  })

  const inserted = await trx
    .insertInto('app.room_person_label')
    .values({
      room_id: roomId,
      label_id: labelId,
      from_joining: history === RoomHistory.fromJoining,
      created_by_user_id: actor.userId,
    })
    .onConflict((conflict) => conflict.columns(['room_id', 'label_id']).doNothing())
    .executeTakeFirst()
  if (inserted.numInsertedOrUpdatedRows === 0n) return

  const holders = await trx
    .selectFrom('app.person_label')
    .innerJoin('sync.workspace_member', 'sync.workspace_member.user_id', 'app.person_label.user_id')
    .select('app.person_label.user_id')
    .where('app.person_label.label_id', '=', labelId)
    .where('sync.workspace_member.workspace_id', '=', room.workspace_id)
    .execute()

  await grantRoomAccess(trx, {
    roomId,
    userIds: holders.map((holder) => holder.user_id),
    source: RoomMemberSource.label,
    labelId,
    history,
    grantedByUserId: actor.userId,
  })

  await recordAuditEvent(trx, {
    organisationId: room.organisation_id,
    workspaceId: room.workspace_id,
    actorUserId: actor.userId,
    action: 'room.add_person_label',
    subjectType: 'room',
    subjectId: roomId,
    details: { labelId, history, people: holders.length },
  })
}

export default addRoomPersonLabel
