import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .createTable('app.invite')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull())
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('email', 'text', (column) => column.notNull())
    .addColumn('role', sql`app.workspace_role`, (column) => column.notNull())
    .addColumn('member_expires_at', 'timestamptz')
    .addColumn('invited_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('accepted_at', 'timestamptz')
    .addColumn('accepted_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('revoked_at', 'timestamptz')
    .addForeignKeyConstraint(
      'invite_workspace_organisation_fkey',
      ['workspace_id', 'organisation_id'],
      'app.workspace',
      ['id', 'organisation_id'],
    )
    .addCheckConstraint('invite_email_is_lowercase', sql`email = lower(email)`)
    .execute()

  await db.schema.createIndex('invite_email').on('app.invite').column('email').execute()
  await db.schema.createIndex('invite_workspace_id').on('app.invite').column('workspace_id').execute()

  await db.schema
    .createTable('app.invite_room')
    .addColumn('invite_id', 'uuid', (column) => column.notNull().references('app.invite.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addPrimaryKeyConstraint('invite_room_pkey', ['invite_id', 'room_id'])
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('app.invite_room').execute()
  await db.schema.dropTable('app.invite').execute()
}
