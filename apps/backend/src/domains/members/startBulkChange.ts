import type { Actor } from '@jalwa/shared/permissions/Actor'
import type { Transaction } from 'kysely'

import recordAuditEvent from '../../audit/recordAuditEvent.ts'
import type { Database } from '../../database/types.ts'
import enqueue from '../../jobs/enqueue.ts'
import bulkChangeJob from '../../jobs/kinds/bulkChangeJob.ts'
import type { BulkChange } from './BulkChange.ts'
import checkBulkChange from './checkBulkChange.ts'

/**
 * Checks a change to many people at once and hands it to a job, which makes it room by room and person by person.
 */
const startBulkChange = async (trx: Transaction<Database>, actor: Actor, change: BulkChange) => {
  const { organisationId, people } = await checkBulkChange(trx, actor, change)

  await enqueue(trx, bulkChangeJob, { actorUserId: actor.userId, ...change })
  await recordAuditEvent(trx, {
    organisationId,
    workspaceId: change.workspaceId,
    actorUserId: actor.userId,
    action: 'member.bulk_change',
    subjectType: 'workspace',
    subjectId: change.workspaceId,
    details: { ...change },
  })

  return people
}

export default startBulkChange
