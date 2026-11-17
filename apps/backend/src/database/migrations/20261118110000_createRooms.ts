import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.room_kind AS ENUM ('room', 'support')`.execute(db)
  await sql`CREATE TYPE app.room_post_permission AS ENUM ('everyone', 'admins')`.execute(db)
  await sql`CREATE TYPE app.room_audience AS ENUM ('selected', 'workspace')`.execute(db)
  await sql`CREATE TYPE app.room_role AS ENUM ('admin', 'member')`.execute(db)
  await sql`CREATE TYPE app.room_member_source_type AS ENUM ('direct', 'label', 'workspace', 'linked', 'posted')`.execute(
    db,
  )

  await db.schema
    .createTable('app.room')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('kind', sql`app.room_kind`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('description', 'text')
    .addColumn('post_permission', sql`app.room_post_permission`, (column) => column.notNull())
    .addColumn('audience', sql`app.room_audience`, (column) => column.notNull())
    .addColumn('last_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('created_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .addForeignKeyConstraint('room_workspace_organisation_fkey', ['workspace_id', 'organisation_id'], 'app.workspace', [
      'id',
      'organisation_id',
    ])
    .execute()

  await db.schema.createIndex('room_workspace_id').on('app.room').column('workspace_id').execute()

  await db.schema
    .createTable('app.room_member_source')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('source', sql`app.room_member_source_type`, (column) => column.notNull())
    .addColumn('role', sql`app.room_role`, (column) => column.notNull().defaultTo('member'))
    .addColumn('linked_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addCheckConstraint(
      'room_member_source_linked_user_matches_source',
      sql`(source = 'linked') = (linked_user_id IS NOT NULL)`,
    )
    .execute()

  // A main account has one linked source per linked account in the room, so the account behind it is part of the key
  await sql`
    CREATE UNIQUE INDEX room_member_source_unique ON app.room_member_source (room_id, user_id, source, linked_user_id)
    NULLS NOT DISTINCT
  `.execute(db)

  await db.schema
    .createIndex('room_member_source_room_user')
    .on('app.room_member_source')
    .columns(['room_id', 'user_id'])
    .execute()
  await db.schema.createIndex('room_member_source_user_id').on('app.room_member_source').column('user_id').execute()

  await db.schema
    .createTable('sync.room_member')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('role', sql`app.room_role`, (column) => column.notNull())
    .addColumn('runs_workspace', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('name', 'text')
    .addColumn('title', 'text')
    .addColumn('joined_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('left_at', 'timestamptz')
    .addUniqueConstraint('room_member_room_user_unique', ['room_id', 'user_id'])
    .execute()

  await db.schema.createIndex('room_member_user_id').on('sync.room_member').column('user_id').execute()

  await db.schema
    .createTable('sync.room_reader')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('sees_receipts', 'boolean', (column) => column.notNull().defaultTo(true))
    .addUniqueConstraint('room_reader_room_user_unique', ['room_id', 'user_id'])
    .execute()

  await db.schema.createIndex('room_reader_user_id').on('sync.room_reader').column('user_id').execute()

  await db.schema
    .createTable('sync.user_room')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('kind', sql`app.room_kind`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('description', 'text')
    .addColumn('post_permission', sql`app.room_post_permission`, (column) => column.notNull())
    .addColumn('audience', sql`app.room_audience`, (column) => column.notNull())
    .addColumn('joined', 'boolean', (column) => column.notNull())
    .addUniqueConstraint('user_room_user_room_unique', ['user_id', 'room_id'])
    .addForeignKeyConstraint(
      'user_room_workspace_organisation_fkey',
      ['workspace_id', 'organisation_id'],
      'app.workspace',
      ['id', 'organisation_id'],
    )
    .execute()

  await db.schema.createIndex('user_room_room_id').on('sync.user_room').column('room_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.user_room').execute()
  await db.schema.dropTable('sync.room_reader').execute()
  await db.schema.dropTable('sync.room_member').execute()
  await db.schema.dropTable('app.room_member_source').execute()
  await db.schema.dropTable('app.room').execute()
  await sql`DROP TYPE app.room_member_source_type`.execute(db)
  await sql`DROP TYPE app.room_role`.execute(db)
  await sql`DROP TYPE app.room_audience`.execute(db)
  await sql`DROP TYPE app.room_post_permission`.execute(db)
  await sql`DROP TYPE app.room_kind`.execute(db)
}
