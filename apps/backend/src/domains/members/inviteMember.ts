import { LabelAppliesTo } from '@jalwa/shared/labels'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import { WorkspaceRole } from '@jalwa/shared/roles'
import { RoomHistory, RoomKind } from '@jalwa/shared/rooms'
import { APP_LINK_PATHS, appLinkOf } from '@jalwa/shared/appLinks'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import AlreadyMemberError from '../../errors/AlreadyMemberError.ts'
import NotFoundError from '../../errors/NotFoundError.ts'
import ValidationError from '../../errors/ValidationError.ts'
import { INVITE_LIFETIME_MS, INVITES_PER_ADDRESS, INVITES_PER_INVITER, INVITES_PER_WORKSPACE } from '../../limits.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import consumeRateLimit from '../../rateLimits/consumeRateLimit.ts'
import normaliseEmail from '../accounts/normaliseEmail.ts'
import findApplicableLabelsOrFail from '../labels/findApplicableLabelsOrFail.ts'
import findGivableRole from '../roles/findGivableRole.ts'
import projectPendingInvites from './projectPendingInvites.ts'

type InviteMember = {
  workspaceId: string
  email: string
  // One of the organisation's roles, or the built-in an app from before roles were given names. A standard user's by
  // default.
  roleId?: string
  role?: WorkspaceRole
  memberExpiresAt?: Date | null
  roomIds?: string[]
  // Of the rooms above. In full by default.
  roomHistory?: RoomHistory
  // Labels for people they get when they accept, which may fill more rooms
  labelIds?: string[]
  // Off for an import, which has its own daily limit. The limit per address always applies.
  countTowardsDailyLimits?: boolean
  // The hosted service's address, for a link in the email that opens the app
  linkUrl?: string | null
}

/**
 * Invites an email address to a workspace, optionally to some of its rooms, with labels and until an end date. The person accepts
 * by signing in with that address, which proves it is theirs. A new invite to the same address replaces the earlier
 * one. The email goes through a job added in the same transaction, so it is sent if and only if the invite exists.
 */
const inviteMember = async (
  trx: Transaction<Database>,
  actor: Actor,
  {
    workspaceId,
    email,
    roleId,
    role,
    memberExpiresAt = null,
    roomIds = [],
    roomHistory = RoomHistory.full,
    labelIds = [],
    countTowardsDailyLimits = true,
    linkUrl = null,
  }: InviteMember,
) => {
  const workspace = await trx
    .selectFrom('app.workspace')
    .select(['id', 'organisation_id', 'name'])
    .where('id', '=', workspaceId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst()
  if (!workspace) throw new NotFoundError('workspace')

  const target = { type: 'workspace', organisationId: workspace.organisation_id, workspaceId } as const
  assertCan(actor, 'member.invite', target)
  // Labelling a person is a change of access, so it takes the right to label too
  if (labelIds.length > 0) assertCan(actor, 'label.manage', target)
  const givenRole = await findGivableRole(trx, actor, {
    organisationId: workspace.organisation_id,
    workspaceId,
    roleId,
    role,
  })
  const normalisedEmail = normaliseEmail(email)
  if (countTowardsDailyLimits) {
    await consumeRateLimit(trx, `invite:workspace:${workspaceId}`, INVITES_PER_WORKSPACE)
    await consumeRateLimit(trx, `invite:inviter:${actor.userId}`, INVITES_PER_INVITER)
  }
  await consumeRateLimit(trx, `invite:address:${normalisedEmail}`, INVITES_PER_ADDRESS)
  const uniqueRoomIds = [...new Set(roomIds)]

  if (memberExpiresAt && memberExpiresAt.getTime() <= Date.now()) {
    throw new ValidationError([{ path: 'memberExpiresAt', message: 'The end date has to be in the future.' }])
  }

  if (uniqueRoomIds.length > 0) {
    const rooms = await trx
      .selectFrom('app.room')
      .select('id')
      .where('id', 'in', uniqueRoomIds)
      .where('workspace_id', '=', workspaceId)
      .where('deleted_at', 'is', null)
      // Refused now, since the invite could never be accepted with one
      .where('kind', '!=', RoomKind.support)
      .execute()
    if (rooms.length !== uniqueRoomIds.length) throw new NotFoundError('room')
  }

  const labels = await findApplicableLabelsOrFail(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    appliesTo: LabelAppliesTo.people,
    labelIds,
  })

  const existingMember = await trx
    .selectFrom('sync.workspace_member')
    .innerJoin('app.user', 'app.user.id', 'sync.workspace_member.user_id')
    .select('sync.workspace_member.id')
    .where('sync.workspace_member.workspace_id', '=', workspaceId)
    .where('app.user.email', '=', normalisedEmail)
    .executeTakeFirst()
  if (existingMember) throw new AlreadyMemberError()

  const now = new Date()

  await trx
    .updateTable('app.invite')
    .set({ revoked_at: now })
    .where('workspace_id', '=', workspaceId)
    .where('email', '=', normalisedEmail)
    .where('accepted_at', 'is', null)
    .where('revoked_at', 'is', null)
    .execute()

  const invite = await trx
    .insertInto('app.invite')
    .values({
      organisation_id: workspace.organisation_id,
      workspace_id: workspaceId,
      email: normalisedEmail,
      role_id: givenRole.id,
      role: givenRole.actions.includes('room.read_all') ? WorkspaceRole.admin : WorkspaceRole.member,
      member_expires_at: memberExpiresAt,
      invited_by_user_id: actor.userId,
      rooms_from_joining: roomHistory === RoomHistory.fromJoining,
      expires_at: new Date(now.getTime() + INVITE_LIFETIME_MS),
    })
    .returningAll()
    .executeTakeFirstOrThrow()

  if (uniqueRoomIds.length > 0) {
    await trx
      .insertInto('app.invite_room')
      .values(uniqueRoomIds.map((roomId) => ({ invite_id: invite.id, room_id: roomId })))
      .execute()
  }

  if (labels.length > 0) {
    await trx
      .insertInto('app.invite_label')
      .values(labels.map((label) => ({ invite_id: invite.id, label_id: label.id })))
      .execute()
  }

  await recordAuditEvent(trx, {
    organisationId: workspace.organisation_id,
    workspaceId,
    actorUserId: actor.userId,
    action: 'member.invite',
    subjectType: 'invite',
    subjectId: invite.id,
    details: {
      roleId: givenRole.id,
      role: givenRole.name,
      roomCount: uniqueRoomIds.length,
      roomHistory,
      labelIds: labels.map((label) => label.id),
      guest: memberExpiresAt !== null,
    },
  })

  await enqueue(trx, sendEmailJob, {
    to: normalisedEmail,
    subject: `You're invited to ${workspace.name} on Jalwa`,
    text: [
      `You've been invited to ${workspace.name} on Jalwa. Sign in with this email address to accept.`,
      ...(linkUrl ? [`Open Jalwa: ${appLinkOf(linkUrl, APP_LINK_PATHS.invite)}`] : []),
    ].join('\n\n'),
  })

  await projectPendingInvites(trx, normalisedEmail)

  return invite
}

export default inviteMember
