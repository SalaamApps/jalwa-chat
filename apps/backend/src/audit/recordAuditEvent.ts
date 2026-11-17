import type { Transaction } from 'kysely'

import type { Database } from '../database/types.ts'

type RecordAuditEvent = {
  organisationId?: string | null
  workspaceId?: string | null
  actorUserId: string | null
  action: string
  subjectType: string
  subjectId: string
  details?: Record<string, unknown>
}

/**
 * Adds a line to the audit log inside the action's own transaction, so the line exists if and only if the change
 * does. Details hold ids and settings, never names or message text, since those must leave when an account is
 * deleted.
 */
const recordAuditEvent = async (trx: Transaction<Database>, event: RecordAuditEvent) => {
  await trx
    .insertInto('app.audit_event')
    .values({
      organisation_id: event.organisationId ?? null,
      workspace_id: event.workspaceId ?? null,
      actor_user_id: event.actorUserId,
      action: event.action,
      subject_type: event.subjectType,
      subject_id: event.subjectId,
      details: JSON.stringify(event.details ?? {}),
    })
    .execute()
}

export default recordAuditEvent
