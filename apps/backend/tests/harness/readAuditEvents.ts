import type { Kysely } from 'kysely'

import type { Database } from '../../src/database/types.ts'

// The audit log's events about one thing, oldest first
const readAuditEvents = (db: Kysely<Database>, subjectId: string) =>
  db
    .selectFrom('app.audit_event')
    .select(['action', 'actor_user_id', 'details'])
    .where('subject_id', '=', subjectId)
    .orderBy('id')
    .execute()

export default readAuditEvents
