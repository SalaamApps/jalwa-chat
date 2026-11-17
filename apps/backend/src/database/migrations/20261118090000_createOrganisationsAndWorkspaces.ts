import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.organisation_role AS ENUM ('owner', 'member')`.execute(db)
  await sql`CREATE TYPE app.workspace_role AS ENUM ('admin', 'member')`.execute(db)
  await sql`CREATE TYPE app.member_status AS ENUM ('active', 'suspended')`.execute(db)

  await db.schema
    .createTable('app.organisation')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('handle', 'text', (column) => column.notNull())
    .addColumn('read_only_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .addCheckConstraint('organisation_handle_format', sql`handle ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`)
    .execute()

  await db.schema.createIndex('organisation_handle_unique').on('app.organisation').column('handle').unique().execute()

  await db.schema
    .createTable('sync.organisation_member')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('role', sql`app.organisation_role`, (column) => column.notNull())
    .addColumn('managed', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('username', 'text')
    .addColumn('status', sql`app.member_status`, (column) => column.notNull().defaultTo('active'))
    .addColumn('organisation_read_only_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('organisation_member_organisation_user_unique', ['organisation_id', 'user_id'])
    .execute()

  await db.schema.createIndex('organisation_member_user_id').on('sync.organisation_member').column('user_id').execute()
  await db.schema
    .createIndex('organisation_member_username_unique')
    .on('sync.organisation_member')
    .columns(['organisation_id', 'username'])
    .unique()
    .where(sql.ref('username'), 'is not', null)
    .execute()

  await db.schema
    .createTable('app.workspace')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('time_zone', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('workspace_organisation_id').on('app.workspace').column('organisation_id').execute()
  // Lets rows that name both a workspace and an organisation reference the pair, so they cannot disagree
  await db.schema
    .alterTable('app.workspace')
    .addUniqueConstraint('workspace_id_organisation_id_unique', ['id', 'organisation_id'])
    .execute()

  await db.schema
    .createTable('sync.workspace_member')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('role', sql`app.workspace_role`, (column) => column.notNull())
    .addColumn('via_ownership', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('linked_to_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('expires_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('workspace_member_workspace_user_unique', ['workspace_id', 'user_id'])
    .addForeignKeyConstraint(
      'workspace_member_workspace_organisation_fkey',
      ['workspace_id', 'organisation_id'],
      'app.workspace',
      ['id', 'organisation_id'],
    )
    .addCheckConstraint('workspace_member_not_linked_to_self', sql`linked_to_user_id IS DISTINCT FROM user_id`)
    .execute()

  await db.schema.createIndex('workspace_member_user_id').on('sync.workspace_member').column('user_id').execute()
  await db.schema
    .createIndex('workspace_member_linked_to_user_id')
    .on('sync.workspace_member')
    .column('linked_to_user_id')
    .execute()
  await db.schema
    .createIndex('workspace_member_expires_at')
    .on('sync.workspace_member')
    .column('expires_at')
    .where(sql.ref('expires_at'), 'is not', null)
    .execute()

  await db.schema
    .createTable('sync.admin_workspace')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('holds_all', 'boolean', (column) => column.notNull().defaultTo(true))
    .addUniqueConstraint('admin_workspace_user_workspace_unique', ['user_id', 'workspace_id'])
    .addForeignKeyConstraint(
      'admin_workspace_workspace_organisation_fkey',
      ['workspace_id', 'organisation_id'],
      'app.workspace',
      ['id', 'organisation_id'],
    )
    .execute()

  await db.schema
    .createIndex('admin_workspace_workspace_id')
    .on('sync.admin_workspace')
    .column('workspace_id')
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropTable('sync.admin_workspace').execute()
  await db.schema.dropTable('sync.workspace_member').execute()
  await db.schema.dropTable('app.workspace').execute()
  await db.schema.dropTable('sync.organisation_member').execute()
  await db.schema.dropTable('app.organisation').execute()
  await sql`DROP TYPE app.member_status`.execute(db)
  await sql`DROP TYPE app.workspace_role`.execute(db)
  await sql`DROP TYPE app.organisation_role`.execute(db)
}
