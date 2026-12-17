import { getOrganisationRolesAllowing } from '@jalwa/shared/permissions/getRolesAllowing'
import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import sendEmailJob from '../../jobs/kinds/sendEmailJob.ts'
import assertCan from '../../permissions/assertCan.ts'
import loadActor from '../../permissions/loadActor.ts'
import findReactableMessageOrFail from '../messages/findReactableMessageOrFail.ts'
import postMessage from '../messages/postMessage.ts'
import openSupportConversation from './openSupportConversation.ts'

type ReportMessage = {
  messageId: string
  note?: string | null
  // Where a report about the only owner goes
  supportEmail?: string
}

/**
 * Reports a message the actor can read. A report goes into the reporter's support conversation, as a copy that
 * names the original, so the workspace's admins read it there. The copy is not censored again, since the message
 * may predate a word being blocked.
 *
 * A report about someone who runs the workspace goes to the organisation's owners instead, so it never reaches the
 * person it is about. A report about an owner goes to the other owners, or to the support address when there are
 * none.
 */
const reportMessage = async (
  trx: Transaction<Database>,
  actor: Actor,
  { messageId, note = null, supportEmail }: ReportMessage,
) => {
  const { message, target } = await findReactableMessageOrFail(trx, actor, messageId)
  assertCan(actor, 'room.read', target)

  const original = await trx
    .selectFrom('sync.message')
    .innerJoin('app.user', 'app.user.id', 'sync.message.author_user_id')
    .select([
      'sync.message.author_user_id',
      'sync.message.content',
      'sync.message.client_created_at',
      'app.user.name',
      'app.user.preferred_name',
    ])
    .where('sync.message.id', '=', messageId)
    .executeTakeFirstOrThrow()

  const authorRunsWorkspace = await trx
    .selectFrom('sync.admin_workspace')
    .select('id')
    .where('user_id', '=', original.author_user_id)
    .where('workspace_id', '=', message.workspace_id)
    .executeTakeFirst()

  if (authorRunsWorkspace) {
    await reportToOwners(trx, actor, {
      organisationId: message.organisation_id,
      workspaceId: message.workspace_id,
      roomId: message.room_id,
      messageId,
      reportedUserId: original.author_user_id,
      content: original.content,
      note,
      supportEmail,
    })
    return
  }

  const supportRoom = await openSupportConversation(trx, actor, {
    workspaceId: message.workspace_id,
    isForReport: true,
  })
  // Loaded again, since opening the conversation may just have made them a member of it
  const reporter = await loadActor(trx, actor.userId)
  const copy = await postMessage(trx, reporter, {
    id: crypto.randomUUID(),
    roomId: supportRoom.id,
    content: original.content,
    clientCreatedAt: new Date(),
    censor: false,
    mentions: false,
  })

  await trx
    .insertInto('sync.message_forward')
    .values({
      id: crypto.randomUUID(),
      message_id: copy.id,
      room_id: copy.room_id,
      workspace_id: copy.workspace_id,
      room_period_id: copy.room_period_id,
      week: copy.week,
      original_message_id: messageId,
      original_room_id: message.room_id,
      original_author_user_id: original.author_user_id,
      original_author_name: original.preferred_name ?? original.name,
      original_created_at: original.client_created_at,
    })
    .execute()

  if (note) {
    await postMessage(trx, reporter, {
      id: crypto.randomUUID(),
      roomId: supportRoom.id,
      content: note,
      clientCreatedAt: new Date(),
    })
  }
}

export default reportMessage

type ReportToOwners = {
  organisationId: string
  workspaceId: string
  roomId: string
  messageId: string
  reportedUserId: string
  content: string
  note: string | null
  supportEmail: string | undefined
}

const reportToOwners = async (trx: Transaction<Database>, actor: Actor, report: ReportToOwners) => {
  const stored = await trx
    .insertInto('app.content_report')
    .values({
      organisation_id: report.organisationId,
      workspace_id: report.workspaceId,
      room_id: report.roomId,
      message_id: report.messageId,
      reported_user_id: report.reportedUserId,
      reporter_user_id: actor.userId,
      content: report.content,
      note: report.note,
    })
    .returning('id')
    .executeTakeFirstOrThrow()

  const owners = await trx
    .selectFrom('sync.organisation_member')
    .innerJoin('app.user', 'app.user.id', 'sync.organisation_member.user_id')
    .select('app.user.email')
    .where('sync.organisation_member.organisation_id', '=', report.organisationId)
    .where('sync.organisation_member.role', 'in', getOrganisationRolesAllowing('organisation.manage_owners'))
    .where('sync.organisation_member.user_id', '!=', report.reportedUserId)
    .where('app.user.email', 'is not', null)
    .execute()

  const recipients = owners.flatMap((owner) => (owner.email ? [owner.email] : []))
  if (recipients.length === 0 && report.supportEmail) recipients.push(report.supportEmail)

  // The email says only that there is a report, so what it is about stays in the app
  for (const to of recipients) {
    await enqueue(trx, sendEmailJob, {
      to,
      subject: 'A message was reported on Jalwa',
      text: 'Someone reported a message by one of your admins. Open Reports in the Jalwa app to read it.',
    })
  }

  await recordAuditEvent(trx, {
    organisationId: report.organisationId,
    workspaceId: report.workspaceId,
    actorUserId: actor.userId,
    action: 'message.report_admin',
    subjectType: 'content_report',
    subjectId: stored.id,
    details: { messageId: report.messageId },
  })
}
