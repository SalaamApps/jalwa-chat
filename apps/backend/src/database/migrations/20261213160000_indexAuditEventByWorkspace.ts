import type { Kysely } from 'kysely'

// The activity log reads a workspace's audit events newest first, a page at a time by id
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createIndex('audit_event_workspace_id')
    .on('app.audit_event')
    .columns(['workspace_id', 'id'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('app.audit_event_workspace_id').execute()
}
