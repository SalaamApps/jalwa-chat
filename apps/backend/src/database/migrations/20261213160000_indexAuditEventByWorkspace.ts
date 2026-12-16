import { type Kysely, sql } from 'kysely'

/**
 * The activity log reads a workspace's audit events newest first, a page at a time by id, and the organisation-wide
 * ones beside them, such as a suspension.
 */
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createIndex('audit_event_workspace_id')
    .on('app.audit_event')
    .columns(['workspace_id', 'id'])
    .execute()
  await db.schema
    .createIndex('audit_event_organisation_wide')
    .on('app.audit_event')
    .columns(['organisation_id', 'id'])
    .where(sql.ref('workspace_id'), 'is', null)
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('app.audit_event_organisation_wide').execute()
  await db.schema.dropIndex('app.audit_event_workspace_id').execute()
}
