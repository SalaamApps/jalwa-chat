import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.label_applies_to AS ENUM ('rooms', 'people')`.execute(db)
  await sql`CREATE TYPE app.label_selection AS ENUM ('one', 'many')`.execute(db)
  await sql`CREATE TYPE app.label_audience AS ENUM ('everyone', 'admins')`.execute(db)
  await sql`CREATE TYPE app.view_shared_with AS ENUM ('nobody', 'admins', 'everyone')`.execute(db)

  // A group with no workspace belongs to the whole organisation
  await db.schema
    .createTable('sync.label_group')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.references('app.workspace.id'))
    .addColumn('applies_to', sql`app.label_applies_to`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('selection', sql`app.label_selection`, (column) => column.notNull())
    .addColumn('position', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('archived_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('label_group_organisation_id').on('sync.label_group').column('organisation_id').execute()
  await db.schema.createIndex('label_group_workspace_id').on('sync.label_group').column('workspace_id').execute()

  // A label with no group stands alone. Labels for rooms and for people are separate sets in one table.
  await db.schema
    .createTable('sync.label')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.references('app.workspace.id'))
    .addColumn('group_id', 'uuid', (column) => column.references('sync.label_group.id'))
    .addColumn('applies_to', sql`app.label_applies_to`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('color', 'text')
    .addColumn('audience', sql`app.label_audience`, (column) => column.notNull())
    .addColumn('position', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('archived_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('label_organisation_id').on('sync.label').column('organisation_id').execute()
  await db.schema.createIndex('label_workspace_id').on('sync.label').column('workspace_id').execute()

  // A setting only labels for people have, so no column on label means something for one kind only
  await db.schema
    .createTable('app.person_label_setting')
    .addColumn('label_id', 'uuid', (column) => column.primaryKey().references('sync.label.id'))
    .addColumn('shown_beside_name', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()

  await db.schema
    .createTable('app.room_label')
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addPrimaryKeyConstraint('room_label_pkey', ['room_id', 'label_id'])
    .execute()

  await db.schema.createIndex('room_label_label_id').on('app.room_label').column('label_id').execute()

  await db.schema
    .createTable('app.person_label')
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('person_label_pkey', ['label_id', 'user_id'])
    .execute()

  await db.schema
    .createIndex('person_label_organisation_user')
    .on('app.person_label')
    .columns(['organisation_id', 'user_id'])
    .execute()

  // A label for people added to a room: everyone who has it is a member, with one choice of history for all of them
  await db.schema
    .createTable('app.room_person_label')
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addColumn('from_joining', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('created_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('room_person_label_pkey', ['room_id', 'label_id'])
    .execute()

  await db.schema.createIndex('room_person_label_label_id').on('app.room_person_label').column('label_id').execute()

  // A source through a label names it, so two labels that bring someone into one room are two sources
  await db.schema
    .alterTable('app.room_member_source')
    .addColumn('label_id', 'uuid', (column) => column.references('sync.label.id'))
    .execute()
  await db.schema
    .alterTable('app.room_member_source')
    .addCheckConstraint('room_member_source_label_matches_source', sql`(source = 'label') = (label_id IS NOT NULL)`)
    .execute()
  await sql`DROP INDEX app.room_member_source_unique`.execute(db)
  await sql`
    CREATE UNIQUE INDEX room_member_source_unique
    ON app.room_member_source (room_id, user_id, source, linked_user_id, label_id) NULLS NOT DISTINCT
  `.execute(db)
  await db.schema.createIndex('room_member_source_label_id').on('app.room_member_source').column('label_id').execute()

  // Labels for admins only that a person has, one row per workspace they are in, for that workspace's admins
  await db.schema
    .createTable('sync.admin_person_label')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addUniqueConstraint('admin_person_label_unique', ['workspace_id', 'user_id', 'label_id'])
    .execute()

  // The labels for everyone shown beside a person's name, and the room's labels a person may see
  await db.schema
    .alterTable('sync.room_member')
    .addColumn('label_ids', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .execute()
  await db.schema
    .alterTable('sync.user_room')
    .addColumn('label_ids', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .execute()

  // Up to three label groups the room list is grouped by, the workspace's and each person's own
  await db.schema
    .alterTable('app.workspace')
    .addColumn('default_grouping', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .execute()
  await db.schema
    .alterTable('sync.workspace_member')
    .addColumn('default_grouping', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .execute()
  await db.schema
    .alterTable('sync.user_preference')
    .addColumn('grouping_group_ids', 'jsonb')
    .addColumn('chip_label_ids', 'jsonb')
    .execute()

  // A saved filter, grouping and order. In the sync config from the start and built after launch.
  await db.schema
    .createTable('sync.view')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.references('app.workspace.id'))
    .addColumn('owner_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('shared_with', sql`app.view_shared_with`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('filter', 'jsonb', (column) => column.notNull())
    .addColumn('group_by', 'jsonb', (column) => column.notNull())
    .addColumn('sort', 'jsonb', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('view_owner_user_id').on('sync.view').column('owner_user_id').execute()
  await db.schema.createIndex('view_workspace_id').on('sync.view').column('workspace_id').execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.view').execute()
  await db.schema
    .alterTable('sync.user_preference')
    .dropColumn('grouping_group_ids')
    .dropColumn('chip_label_ids')
    .execute()
  await db.schema.alterTable('sync.workspace_member').dropColumn('default_grouping').execute()
  await db.schema.alterTable('app.workspace').dropColumn('default_grouping').execute()
  await db.schema.alterTable('sync.user_room').dropColumn('label_ids').execute()
  await db.schema.alterTable('sync.room_member').dropColumn('label_ids').execute()
  await db.schema.dropTable('sync.admin_person_label').execute()

  await sql`DROP INDEX app.room_member_source_unique`.execute(db)
  await db.schema.alterTable('app.room_member_source').dropColumn('label_id').execute()
  await sql`
    CREATE UNIQUE INDEX room_member_source_unique
    ON app.room_member_source (room_id, user_id, source, linked_user_id) NULLS NOT DISTINCT
  `.execute(db)

  await db.schema.dropTable('app.room_person_label').execute()
  await db.schema.dropTable('app.person_label').execute()
  await db.schema.dropTable('app.room_label').execute()
  await db.schema.dropTable('app.person_label_setting').execute()
  await db.schema.dropTable('sync.label').execute()
  await db.schema.dropTable('sync.label_group').execute()
  await sql`DROP TYPE app.view_shared_with`.execute(db)
  await sql`DROP TYPE app.label_audience`.execute(db)
  await sql`DROP TYPE app.label_selection`.execute(db)
  await sql`DROP TYPE app.label_applies_to`.execute(db)
}
