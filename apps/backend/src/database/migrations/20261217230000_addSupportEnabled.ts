import type { Kysely } from 'kysely'

// Whether a workspace's members can message its admins, copied onto each membership so the apps know
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.workspace')
    .addColumn('support_enabled', 'boolean', (column) => column.notNull().defaultTo(true))
    .execute()
  await db.schema
    .alterTable('sync.workspace_member')
    .addColumn('support_enabled', 'boolean', (column) => column.notNull().defaultTo(true))
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.workspace_member').dropColumn('support_enabled').execute()
  await db.schema.alterTable('app.workspace').dropColumn('support_enabled').execute()
}
