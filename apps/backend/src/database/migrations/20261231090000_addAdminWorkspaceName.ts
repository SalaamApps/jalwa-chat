import { type Kysely, sql } from 'kysely'

// The name each admin goes by, so everyone in the workspace can mention any of its admins in a support conversation
export const up = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.admin_workspace').addColumn('name', 'text').execute()
  await sql`UPDATE sync.admin_workspace SET name = COALESCE(app.user.preferred_name, app.user.name)
    FROM app.user WHERE app.user.id = sync.admin_workspace.user_id`.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.admin_workspace').dropColumn('name').execute()
}
