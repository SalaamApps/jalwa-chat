import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // A person's own account details, projected to them alone. The id is the user's.
  await db.schema
    .createTable('sync.user_profile')
    .addColumn('id', 'uuid', (column) => column.primaryKey().references('app.user.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().unique().references('app.user.id'))
    .addColumn('name', 'text')
    .addColumn('preferred_name', 'text')
    .addColumn('title', 'text')
    .addColumn('email', 'text')
    .execute()

  // The invites someone can accept, projected to them once they have an account. The id is the invite's.
  await db.schema
    .createTable('sync.pending_invite')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('organisation_name', 'text', (column) => column.notNull())
    .addColumn('workspace_name', 'text', (column) => column.notNull())
    .addColumn('role', sql`app.workspace_role`, (column) => column.notNull())
    .addColumn('member_expires_at', 'timestamptz')
    .addColumn('expires_at', 'timestamptz', (column) => column.notNull())
    .execute()

  await db.schema.createIndex('pending_invite_user_id').on('sync.pending_invite').column('user_id').execute()
  await db.schema.createIndex('pending_invite_expires_at').on('sync.pending_invite').column('expires_at').execute()

  // One row per room with its newest message, for an admin's room list once a workspace limits what admins hold. In
  // the sync config from the start and empty until that is built, so switching it on needs no config change.
  await db.schema
    .createTable('sync.room_summary')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().unique().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('last_message_id', 'uuid')
    .addColumn('last_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('last_author_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('last_content', 'text')
    .addColumn('last_message_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('room_summary_workspace_id').on('sync.room_summary').column('workspace_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.room_summary').execute()
  await db.schema.dropTable('sync.pending_invite').execute()
  await db.schema.dropTable('sync.user_profile').execute()
}
