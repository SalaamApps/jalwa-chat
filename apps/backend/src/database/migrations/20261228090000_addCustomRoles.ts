import { type Kysely, sql } from 'kysely'

// Owners make roles of their own and change the built-ins. A role's name is unique in its organisation ignoring case, as an import reads roles
// by name. The trigger that gave every membership written by a version from before roles were given its role goes:
// every version since writes the role itself.
export const up = async (db: Kysely<unknown>) => {
  await sql`DROP TRIGGER workspace_member_fill_role ON sync.workspace_member`.execute(db)
  await sql`DROP FUNCTION app.fill_workspace_member_role()`.execute(db)
  await sql`
    CREATE UNIQUE INDEX role_name_unique ON app.role (organisation_id, lower(name)) WHERE deleted_at IS NULL
  `.execute(db)
  // A role can't be deleted while a waiting invite names it, nor changed without bringing those invites in step
  await db.schema.createIndex('invite_role_id').on('app.invite').column('role_id').execute()
}

// The trigger isn't made again, as no version that needs it serves once this has run
export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('app.invite_role_id').execute()
  await sql`DROP INDEX app.role_name_unique`.execute(db)
}
