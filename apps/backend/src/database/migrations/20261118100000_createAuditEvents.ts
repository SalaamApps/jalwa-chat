import { type Kysely, sql } from 'kysely'

import readTriggerSql from '../readTriggerSql.ts'

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.audit_event')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.references('app.workspace.id'))
    .addColumn('actor_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('action', 'text', (column) => column.notNull())
    .addColumn('subject_type', 'text', (column) => column.notNull())
    .addColumn('subject_id', 'uuid', (column) => column.notNull())
    .addColumn('details', 'jsonb', (column) => column.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createIndex('audit_event_organisation_id')
    .on('app.audit_event')
    .columns(['organisation_id', 'created_at'])
    .execute()

  await (await readTriggerSql('audit_event_append_only')).execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.audit_event').execute()
  await sql`DROP FUNCTION app.refuse_audit_event_change`.execute(db)
}
