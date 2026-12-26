import { type Kysely, sql } from 'kysely'

// Invites name a role of the organisation, as memberships do, and the person invited sees its name. The role column
// stays for the version from before, which keeps serving for a moment while a deploy rolls out: an invite it writes
// has no role_id, and is read as the built-in its role names.
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('app.invite')
    .addColumn('role_id', 'uuid', (column) => column.references('app.role.id'))
    .execute()
  await sql`
    UPDATE app.invite SET role_id = role.id
    FROM app.role role
    WHERE role.organisation_id = invite.organisation_id AND role.built_in = invite.role::text
  `.execute(db)

  await db.schema.alterTable('sync.pending_invite').addColumn('role_name', 'text').execute()
  await sql`
    UPDATE sync.pending_invite SET role_name = role.name
    FROM app.invite invite
    JOIN app.role role ON role.id = invite.role_id
    WHERE invite.id = pending_invite.id
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.pending_invite').dropColumn('role_name').execute()
  await db.schema.alterTable('app.invite').dropColumn('role_id').execute()
}
