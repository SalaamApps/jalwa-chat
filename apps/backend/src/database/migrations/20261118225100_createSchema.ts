import { type Kysely, sql } from 'kysely'

import readTriggerSql from '../readTriggerSql.ts'

/**
 * The whole schema as it stood at the first deploy. Tables in `app` stay on the server, and tables in `sync` are
 * copied to devices by PowerSync. Every later change is a migration of its own.
 */

// Rows that let a projected stream find what a person reads, one per person and key
const createAccessTable = async (db: Kysely<unknown>, table: string, columns: [string, string]) => {
  const name = table.replace('sync.', '')

  await db.schema
    .createTable(table)
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn(columns[0], 'uuid', (column) => column.notNull())
    .addColumn(columns[1], 'uuid', (column) => column.notNull())
    .addUniqueConstraint(`${name}_unique`, ['user_id', ...columns])
    .execute()
}

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE SCHEMA IF NOT EXISTS app`.execute(db)
  await sql`CREATE SCHEMA IF NOT EXISTS sync`.execute(db)

  await sql`CREATE TYPE app.organisation_role AS ENUM ('owner', 'member')`.execute(db)
  await sql`CREATE TYPE app.workspace_role AS ENUM ('admin', 'member')`.execute(db)
  await sql`CREATE TYPE app.member_status AS ENUM ('active', 'suspended')`.execute(db)
  await sql`CREATE TYPE app.room_kind AS ENUM ('room', 'support')`.execute(db)
  await sql`CREATE TYPE app.room_post_permission AS ENUM ('everyone', 'admins')`.execute(db)
  await sql`CREATE TYPE app.room_audience AS ENUM ('selected', 'workspace')`.execute(db)
  await sql`CREATE TYPE app.room_role AS ENUM ('admin', 'member')`.execute(db)
  await sql`CREATE TYPE app.room_member_source_type AS ENUM ('direct', 'label', 'workspace', 'linked', 'posted')`.execute(
    db,
  )
  await sql`CREATE TYPE app.room_event_type AS ENUM ('member_joined', 'member_left')`.execute(db)
  await sql`CREATE TYPE app.message_revision_reason AS ENUM ('edited', 'deleted', 'expired', 'room_deleted')`.execute(
    db,
  )
  await sql`CREATE TYPE app.attachment_kind AS ENUM ('image', 'video', 'audio', 'file')`.execute(db)
  await sql`CREATE TYPE app.notification_level AS ENUM ('all', 'mentions', 'none')`.execute(db)
  await sql`CREATE TYPE app.digest_frequency AS ENUM ('off', 'daily')`.execute(db)
  await sql`CREATE TYPE app.job_lane AS ENUM ('urgent', 'bulk', 'maintenance')`.execute(db)
  await sql`CREATE TYPE app.todo_review_verdict AS ENUM ('approved', 'returned')`.execute(db)
  await sql`CREATE TYPE app.label_applies_to AS ENUM ('rooms', 'people')`.execute(db)
  await sql`CREATE TYPE app.label_selection AS ENUM ('one', 'many')`.execute(db)
  await sql`CREATE TYPE app.label_audience AS ENUM ('everyone', 'admins')`.execute(db)
  await sql`CREATE TYPE app.view_shared_with AS ENUM ('nobody', 'admins', 'everyone')`.execute(db)
  await sql`CREATE TYPE app.device_platform AS ENUM ('ios', 'android')`.execute(db)

  // Accounts and signing in

  await db.schema
    .createTable('app.user')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('email', 'text')
    .addColumn('name', 'text')
    .addColumn('preferred_name', 'text')
    .addColumn('title', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .addCheckConstraint('user_email_is_lowercase', sql`email = lower(email)`)
    .execute()

  // Managed accounts have no email, so the address is unique only where there is one
  await db.schema
    .createIndex('user_email_unique')
    .on('app.user')
    .column('email')
    .unique()
    .where(sql.ref('email'), 'is not', null)
    .execute()

  await db.schema
    .createTable('app.session')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('token_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('last_used_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('revoked_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('session_token_hash_unique').on('app.session').column('token_hash').unique().execute()
  await db.schema.createIndex('session_user_id').on('app.session').column('user_id').execute()

  await db.schema
    .createTable('app.sign_in_code')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('email', 'text', (column) => column.notNull())
    .addColumn('code_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (column) => column.notNull())
    .addColumn('used_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('sign_in_code_email').on('app.sign_in_code').columns(['email', 'created_at']).execute()

  // Unlogged, so counting requests adds nothing to the WAL. A crash empties it, which only resets the counts.
  await db.schema
    .createTable('app.rate_limit')
    .modifyFront(sql`unlogged`)
    .addColumn('key', 'text', (column) => column.notNull())
    .addColumn('window_started_at', 'timestamptz', (column) => column.notNull())
    .addColumn('count', 'integer', (column) => column.notNull())
    .addPrimaryKeyConstraint('rate_limit_pkey', ['key', 'window_started_at'])
    .execute()

  await db.schema.createIndex('rate_limit_window_started_at').on('app.rate_limit').column('window_started_at').execute()

  // Kept apart from app.user, whose own row is projected to the person, so a password hash is never near a synced row
  await db.schema
    .createTable('app.password_credential')
    .addColumn('user_id', 'uuid', (column) => column.primaryKey().references('app.user.id'))
    .addColumn('password_hash', 'text', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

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

  // One per account signed in on an install of the app, with the id the device made. Its push token is here too, so
  // an install with several accounts has the same token on each of their rows, with the same install id. A device of
  // a revoked session gets no pushes and is cleaned up.
  await db.schema
    .createTable('app.device')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('session_id', 'uuid', (column) => column.notNull().references('app.session.id'))
    // Made by the app once per install, and shared by the accounts on it
    .addColumn('install_id', 'uuid', (column) => column.notNull())
    .addColumn('platform', sql`app.device_platform`, (column) => column.notNull())
    .addColumn('app_version', 'text', (column) => column.notNull())
    // Quiet hours are kept in it
    .addColumn('time_zone', 'text', (column) => column.notNull())
    .addColumn('notifications_allowed', 'boolean', (column) => column.notNull())
    .addColumn('push_token', 'text')
    // What the app reports with its heartbeat, so owners can see when admins' devices hold too much
    .addColumn('first_sync_ms', 'integer')
    .addColumn('database_bytes', 'bigint')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('last_seen_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('device_user_id').on('app.device').column('user_id').execute()
  await db.schema.createIndex('device_session_id').on('app.device').column('session_id').execute()
  await db.schema
    .createIndex('device_push_token_user_unique')
    .on('app.device')
    .columns(['push_token', 'user_id'])
    .unique()
    .execute()

  // Organisations and workspaces

  await db.schema
    .createTable('app.organisation')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('handle', 'text', (column) => column.notNull())
    // How long the archive keeps what edited, deleted and removed messages said, and their files
    .addColumn('archive_retention_days', 'integer', (column) =>
      column
        .notNull()
        .defaultTo(365)
        .check(sql`archive_retention_days BETWEEN 30 AND 3650`),
    )
    .addColumn('read_only_at', 'timestamptz')
    .addColumn('external_id', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .addCheckConstraint('organisation_handle_format', sql`handle ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`)
    .execute()

  await db.schema.createIndex('organisation_handle_unique').on('app.organisation').column('handle').unique().execute()
  await db.schema
    .createIndex('organisation_external_id_unique')
    .on('app.organisation')
    .column('external_id')
    .unique()
    .execute()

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
    // Up to three label groups the room list is grouped by, unless a person picks their own
    .addColumn('default_grouping', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    // As HH:MM in its time zone, when nothing but @important pushes to its members
    .addColumn('quiet_hours_start', 'text')
    .addColumn('quiet_hours_end', 'text')
    // Off when admins' devices hold only the rooms they joined and opened, with a summary of the rest
    .addColumn('admins_hold_all', 'boolean', (column) => column.notNull().defaultTo(true))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    // Lets rows that name both a workspace and an organisation reference the pair, so they cannot disagree
    .addUniqueConstraint('workspace_id_organisation_id_unique', ['id', 'organisation_id'])
    .execute()

  await db.schema.createIndex('workspace_organisation_id').on('app.workspace').column('organisation_id').execute()

  await db.schema
    .createTable('sync.workspace_member')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('role', sql`app.workspace_role`, (column) => column.notNull())
    .addColumn('via_ownership', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('linked_to_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('default_grouping', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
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

  // Lives only on the backend, so no list is in the app and no device holds one
  await db.schema
    .createTable('app.blocked_word_list')
    .addColumn('organisation_id', 'uuid', (column) => column.primaryKey().references('app.organisation.id'))
    .addColumn('words', sql`text[]`, (column) => column.notNull().defaultTo(sql`'{}'`))
    .addColumn('updated_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // Labels. A group or label with no workspace belongs to the whole organisation.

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

  // Labels for admins only that a person has, one row per workspace they are in, for that workspace's admins
  await db.schema
    .createTable('sync.admin_person_label')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addUniqueConstraint('admin_person_label_unique', ['workspace_id', 'user_id', 'label_id'])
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

  // Rooms

  await db.schema
    .createTable('app.room')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('kind', sql`app.room_kind`, (column) => column.notNull())
    // Whose support conversation a support room is. One per person per workspace.
    .addColumn('support_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('description', 'text')
    .addColumn('post_permission', sql`app.room_post_permission`, (column) => column.notNull())
    .addColumn('audience', sql`app.room_audience`, (column) => column.notNull())
    // On by default. Support conversations never allow it, whatever this says.
    .addColumn('allow_forwarding', 'boolean', (column) => column.notNull().defaultTo(true))
    // How long a message stays before it is archived and removed, and the day the whole room deletes itself
    .addColumn('auto_delete_hours', 'integer', (column) => column.check(sql`auto_delete_hours > 0`))
    .addColumn('delete_at', 'timestamptz')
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
  await sql`
    CREATE UNIQUE INDEX room_support_user ON app.room (workspace_id, support_user_id) WHERE support_user_id IS NOT NULL
  `.execute(db)
  await sql`
    CREATE INDEX room_delete_at ON app.room (delete_at) WHERE delete_at IS NOT NULL AND deleted_at IS NULL
  `.execute(db)

  // Every row a room's streams send carries the period it belongs to, so someone added from when they join gets only
  // the periods they may read. Empty until the room has its first period.
  await db.schema
    .createTable('app.room_period')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('start_seq', 'bigint', (column) => column.notNull())
    .addColumn('started_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('room_period_room_start_seq_unique', ['room_id', 'start_seq'])
    .execute()

  // Added after app.room_period, which references the room
  await db.schema
    .alterTable('app.room')
    .addColumn('current_period_id', 'uuid', (column) => column.references('app.room_period.id'))
    .execute()

  await db.schema
    .createTable('app.room_member_source')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('source', sql`app.room_member_source_type`, (column) => column.notNull())
    .addColumn('role', sql`app.room_role`, (column) => column.notNull().defaultTo('member'))
    .addColumn('linked_user_id', 'uuid', (column) => column.references('app.user.id'))
    // Empty for a source that gives the room in full
    .addColumn('from_period_id', 'uuid', (column) => column.references('app.room_period.id'))
    // A source through a label names it, so two labels that bring someone into one room are two sources
    .addColumn('label_id', 'uuid', (column) => column.references('sync.label.id'))
    .addColumn('created_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addCheckConstraint(
      'room_member_source_linked_user_matches_source',
      sql`(source = 'linked') = (linked_user_id IS NOT NULL)`,
    )
    .addCheckConstraint('room_member_source_label_matches_source', sql`(source = 'label') = (label_id IS NOT NULL)`)
    .execute()

  // A main account has one linked source per linked account in the room, so the account behind it is part of the key
  await sql`
    CREATE UNIQUE INDEX room_member_source_unique
    ON app.room_member_source (room_id, user_id, source, linked_user_id, label_id) NULLS NOT DISTINCT
  `.execute(db)
  await db.schema
    .createIndex('room_member_source_room_user')
    .on('app.room_member_source')
    .columns(['room_id', 'user_id'])
    .execute()
  await db.schema.createIndex('room_member_source_user_id').on('app.room_member_source').column('user_id').execute()
  await db.schema
    .createIndex('room_member_source_linked_user_id')
    .on('app.room_member_source')
    .column('linked_user_id')
    .where(sql.ref('linked_user_id'), 'is not', null)
    .execute()
  await db.schema.createIndex('room_member_source_label_id').on('app.room_member_source').column('label_id').execute()

  await db.schema
    .createTable('sync.room_member')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('room_period_id', 'uuid')
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('role', sql`app.room_role`, (column) => column.notNull())
    .addColumn('runs_workspace', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('name', 'text')
    .addColumn('title', 'text')
    // The labels for everyone shown beside the person's name
    .addColumn('label_ids', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('joined_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('left_at', 'timestamptz')
    .addUniqueConstraint('room_member_room_user_unique', ['room_id', 'user_id'])
    .execute()

  await db.schema.createIndex('room_member_user_id').on('sync.room_member').column('user_id').execute()

  await (await readTriggerSql('room_member_linked_account_has_main')).execute(db)
  await (await readTriggerSql('workspace_member_linked_account_has_main')).execute(db)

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
    .createTable('sync.member_period')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('room_period_id', 'uuid', (column) => column.notNull().references('app.room_period.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('sees_receipts', 'boolean', (column) => column.notNull().defaultTo(true))
    .addUniqueConstraint('member_period_period_user_unique', ['room_period_id', 'user_id'])
    .execute()

  await db.schema.createIndex('member_period_user_id').on('sync.member_period').column('user_id').execute()
  await db.schema.createIndex('member_period_room_id').on('sync.member_period').column('room_id').execute()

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
    .addColumn('allow_forwarding', 'boolean', (column) => column.notNull().defaultTo(true))
    // Copied from the room, so the app can say when messages and the room go
    .addColumn('auto_delete_hours', 'integer')
    .addColumn('delete_at', 'timestamptz')
    .addColumn('joined', 'boolean', (column) => column.notNull())
    // The room's labels the person may see
    .addColumn('label_ids', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addUniqueConstraint('user_room_user_room_unique', ['user_id', 'room_id'])
    .addForeignKeyConstraint(
      'user_room_workspace_organisation_fkey',
      ['workspace_id', 'organisation_id'],
      'app.workspace',
      ['id', 'organisation_id'],
    )
    .execute()

  await db.schema.createIndex('user_room_room_id').on('sync.user_room').column('room_id').execute()

  await db.schema
    .createTable('app.room_label')
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addPrimaryKeyConstraint('room_label_pkey', ['room_id', 'label_id'])
    .execute()

  await db.schema.createIndex('room_label_label_id').on('app.room_label').column('label_id').execute()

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

  // An admin opening a room they have not joined, in a workspace that limits what admins hold. Gives them a reader row
  // until 14 days after they last opened it.
  await db.schema
    .createTable('app.room_opened')
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('last_opened_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint('room_opened_pkey', ['user_id', 'room_id'])
    .execute()

  await db.schema.createIndex('room_opened_room_id').on('app.room_opened').column('room_id').execute()
  await db.schema.createIndex('room_opened_last_opened_at').on('app.room_opened').column('last_opened_at').execute()

  // One row per support conversation, for the admins' inbox
  await db.schema
    .createTable('sync.support_conversation')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().unique().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('last_message_at', 'timestamptz')
    .addColumn('waiting', 'boolean', (column) => column.notNull().defaultTo(false))
    .execute()

  await db.schema
    .createIndex('support_conversation_workspace_id')
    .on('sync.support_conversation')
    .column('workspace_id')
    .execute()

  // One row per room with its newest message, for an admin's room list once a workspace limits what admins hold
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

  // Invites

  await db.schema
    .createTable('app.invite')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull())
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('email', 'text', (column) => column.notNull())
    .addColumn('role', sql`app.workspace_role`, (column) => column.notNull())
    .addColumn('member_expires_at', 'timestamptz')
    // The rooms an invite names give their whole history unless this says from joining
    .addColumn('rooms_from_joining', 'boolean', (column) => column.notNull().defaultTo(false))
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

  // The labels for people someone gets when they accept
  await db.schema
    .createTable('app.invite_label')
    .addColumn('invite_id', 'uuid', (column) => column.notNull().references('app.invite.id'))
    .addColumn('label_id', 'uuid', (column) => column.notNull().references('sync.label.id'))
    .addPrimaryKeyConstraint('invite_label_pkey', ['invite_id', 'label_id'])
    .execute()

  await db.schema.createIndex('invite_label_label_id').on('app.invite_label').column('label_id').execute()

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

  // A CSV of people being brought into a workspace, done row by row by a job. The results hold each managed account's
  // sign-in slip until the admin who ran it reads them once.
  await db.schema
    .createTable('app.member_import')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('created_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('rows', 'jsonb', (column) => column.notNull())
    .addColumn('results', 'jsonb', (column) => column.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('finished_at', 'timestamptz')
    .addColumn('slips_read_at', 'timestamptz')
    .execute()

  await db.schema.createIndex('member_import_workspace_id').on('app.member_import').column('workspace_id').execute()

  // Messages. A message's id is made on the device, so the row it writes is the row that syncs back. A message may be
  // removed by auto-delete, so nothing that names a message id has a foreign key to it. Rows that can sit in a task's
  // private thread carry whose thread it is and who sent the task, so the thread streams can send them to the person,
  // the sender and the room's admins, and room content can leave them out.

  await db.schema
    .createTable('sync.message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('thread_user_id', 'uuid')
    .addColumn('todo_sender_id', 'uuid')
    .addColumn('seq', 'bigint', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reply_to_message_id', 'uuid')
    .addColumn('thread_id', 'uuid')
    .addColumn('client_created_at', 'timestamptz', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('edited_at', 'timestamptz')
    .addColumn('deleted_at', 'timestamptz')
    // Set when it is posted in a room with auto-delete, from the room's setting then
    .addColumn('expires_at', 'timestamptz')
    .addUniqueConstraint('message_room_seq_unique', ['room_id', 'seq'])
    .execute()

  await db.schema.createIndex('message_thread_seq').on('sync.message').columns(['thread_id', 'seq']).execute()
  await sql`CREATE INDEX message_expires_at ON sync.message (expires_at) WHERE expires_at IS NOT NULL`.execute(db)

  await db.schema
    .createTable('sync.room_event')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('seq', 'bigint', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('type', sql`app.room_event_type`, (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('room_event_room_seq_unique', ['room_id', 'seq'])
    .execute()

  await db.schema
    .createTable('app.message_revision')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reason', sql`app.message_revision_reason`, (column) => column.notNull())
    .addColumn('revised_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    // The files a deleted message had. Its attachment rows go with it, so the archive keeps what pointed at the files,
    // and a file leaves storage only once nothing points at it.
    .addColumn('stored_file_ids', sql`uuid[]`, (column) => column.notNull().defaultTo(sql`'{}'`))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('message_revision_message_id').on('app.message_revision').column('message_id').execute()
  await db.schema.createIndex('message_revision_room_id').on('app.message_revision').column('room_id').execute()
  await sql`CREATE INDEX message_revision_stored_file_ids ON app.message_revision USING gin (stored_file_ids)`.execute(
    db,
  )
  await db.schema.createIndex('message_revision_created_at').on('app.message_revision').column('created_at').execute()

  // One per person per message. The id is made on the device from that key, so two devices write the same row.
  await db.schema
    .createTable('sync.message_reaction')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('thread_user_id', 'uuid')
    .addColumn('todo_sender_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('emoji', 'text', (column) => column.notNull())
    .addColumn('reacted_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('message_reaction_message_user_unique', ['message_id', 'user_id'])
    .execute()

  await sql`CREATE INDEX message_reaction_room_id ON sync.message_reaction (room_id)`.execute(db)

  // Beside a forwarded copy: who wrote the original, where and when. The source room's name is never copied.
  await db.schema
    .createTable('sync.message_forward')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('original_message_id', 'uuid', (column) => column.notNull())
    .addColumn('original_room_id', 'uuid', (column) => column.notNull())
    .addColumn('original_author_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('original_author_name', 'text')
    .addColumn('original_created_at', 'timestamptz', (column) => column.notNull())
    .execute()

  await db.schema
    .createIndex('message_forward_original_message_id')
    .on('sync.message_forward')
    .column('original_message_id')
    .execute()
  await sql`CREATE INDEX message_forward_room_id ON sync.message_forward (room_id)`.execute(db)

  // Who each message mentions, for pushes and reminders. Never synced: the device counts mentions from the text.
  await db.schema
    .createTable('app.mention')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    // Empty for everyone who can read the message, from @all or @important
    .addColumn('user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('important', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('mention_message_id').on('app.mention').column('message_id').execute()
  await db.schema.createIndex('mention_user_id').on('app.mention').column('user_id').execute()

  // A message its author wrote to go out later. Synced to its author only, and posted by a job at send_at.
  await db.schema
    .createTable('sync.scheduled_message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('reply_to_message_id', 'uuid')
    .addColumn('thread_id', 'uuid')
    .addColumn('send_at', 'timestamptz', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('scheduled_message_user_id').on('sync.scheduled_message').column('user_id').execute()

  // A report about an admin's message, for the organisation's owners, so it never reaches the person it is about
  await db.schema
    .createTable('app.content_report')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull().references('app.workspace.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('reported_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('reporter_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content', 'text', (column) => column.notNull())
    .addColumn('note', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createIndex('content_report_organisation_id')
    .on('app.content_report')
    .columns(['organisation_id', 'created_at'])
    .execute()

  // Files

  // A file someone asked to upload, with the id their device made. Records who may attach it.
  await db.schema
    .createTable('app.file_upload')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('content_type', 'text', (column) => column.notNull())
    .addColumn('declared_size_bytes', 'bigint', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // Every file in storage, with the size read from storage. What usage counts.
  await db.schema
    .createTable('app.stored_file')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('organisation_id', 'uuid', (column) => column.notNull().references('app.organisation.id'))
    .addColumn('uploaded_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('storage_key', 'text', (column) => column.notNull())
    .addColumn('content_type', 'text', (column) => column.notNull())
    .addColumn('size_bytes', 'bigint', (column) => column.notNull())
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('deleted_at', 'timestamptz')
    .execute()

  await db.schema
    .createIndex('stored_file_organisation_id')
    .on('app.stored_file')
    .column('organisation_id')
    .where(sql.ref('deleted_at'), 'is', null)
    .execute()

  await db.schema
    .createTable('sync.attachment')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('thread_user_id', 'uuid')
    .addColumn('todo_sender_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('stored_file_id', 'uuid', (column) => column.notNull().references('app.stored_file.id'))
    .addColumn('position', 'integer', (column) => column.notNull())
    .addColumn('kind', sql`app.attachment_kind`, (column) => column.notNull())
    .addColumn('name', 'text', (column) => column.notNull())
    .addColumn('content_type', 'text', (column) => column.notNull())
    .addColumn('size_bytes', 'bigint', (column) => column.notNull())
    .addColumn('width', 'integer')
    .addColumn('height', 'integer')
    .addColumn('duration_ms', 'integer')
    // Worked out by the device, so a photo or video shows a blurred preview, and a voice note its bars, before it
    // downloads
    .addColumn('thumbhash', 'text')
    .addColumn('waveform', sql`smallint[]`)
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('attachment_message_id').on('sync.attachment').column('message_id').execute()
  await db.schema.createIndex('attachment_stored_file_id').on('sync.attachment').column('stored_file_id').execute()
  // With positions capped at 9, this also caps a message at 10 files without counting them
  await db.schema
    .createIndex('attachment_message_position_unique')
    .on('sync.attachment')
    .columns(['message_id', 'position'])
    .unique()
    .execute()

  // Polls and pins

  await db.schema
    .createTable('sync.poll')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('question', 'text', (column) => column.notNull())
    .addColumn('options', 'jsonb', (column) => column.notNull())
    .addColumn('allows_multiple', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('closes_at', 'timestamptz')
    .addColumn('closed_at', 'timestamptz')
    .addColumn('closed_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema
    .createTable('sync.poll_vote')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('poll_id', 'uuid', (column) => column.notNull().references('sync.poll.id').onDelete('cascade'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('option_ids', 'jsonb', (column) => column.notNull())
    .addColumn('voted_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('poll_vote_poll_user_unique', ['poll_id', 'user_id'])
    .execute()

  await db.schema
    .createTable('sync.message_pin')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('pinned_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('pinned_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('message_pin_room_id').on('sync.message_pin').column('room_id').execute()

  // Tasks. A task belongs to a message, written by the device in the same local transaction as the message.

  await db.schema
    .createTable('sync.todo')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('message_id', 'uuid', (column) => column.notNull().unique())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('sender_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    // Empty to ask everyone in the room
    .addColumn('chosen_user_ids', 'jsonb')
    .addColumn('due_at', 'timestamptz')
    // Each person sends their work in their own thread and then hands it in, rather than ticking it
    .addColumn('needs_hand_in', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('closed_at', 'timestamptz')
    .addColumn('closed_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`CREATE INDEX todo_open_room_id ON sync.todo (room_id) WHERE closed_at IS NULL`.execute(db)
  // Joining, leaving or changing role in a workspace works out again which of its open tasks ask the person
  await sql`CREATE INDEX todo_open_workspace_id ON sync.todo (workspace_id) WHERE closed_at IS NULL`.execute(db)

  await db.schema
    .createTable('sync.todo_recipient')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('todo_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('room_period_id', 'uuid')
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addUniqueConstraint('todo_recipient_todo_user_unique', ['todo_id', 'user_id'])
    .execute()

  await db.schema.createIndex('todo_recipient_room_id').on('sync.todo_recipient').column('room_id').execute()

  await db.schema
    .createTable('sync.todo_response')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('todo_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('thread_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('todo_sender_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('responded_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('submitted_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('todo_response_todo_thread_user_unique', ['todo_id', 'thread_user_id'])
    .execute()

  await db.schema
    .createTable('sync.todo_review')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('todo_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('week', 'date', (column) => column.notNull())
    .addColumn('thread_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('todo_sender_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('reviewed_by_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('verdict', sql`app.todo_review_verdict`, (column) => column.notNull())
    .addColumn('reviewed_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('todo_review_todo_thread_user_unique', ['todo_id', 'thread_user_id'])
    .execute()

  // One per person per workspace for their own task threads, and one per linked account for its main account
  await createAccessTable(db, 'sync.thread_reader', ['thread_user_id', 'workspace_id'])
  await db.schema
    .createIndex('thread_reader_thread_user_workspace')
    .on('sync.thread_reader')
    .columns(['thread_user_id', 'workspace_id'])
    .execute()

  // One per person per room they have sent a task in, while they are a member, have no admin_room row for it and do
  // not run the workspace
  await createAccessTable(db, 'sync.task_sender_room', ['room_id', 'workspace_id'])
  await db.schema.createIndex('task_sender_room_room_id').on('sync.task_sender_room').column('room_id').execute()

  // One per room admin per room, for room admins who do not run the workspace
  await createAccessTable(db, 'sync.admin_room', ['room_id', 'workspace_id'])
  await db.schema.createIndex('admin_room_room_id').on('sync.admin_room').column('room_id').execute()

  // What each person writes for themselves. Every table here is keyed by the person, so together they cost one bucket
  // however many rows a person has.

  // One table for rooms and threads. A cursor only moves forward.
  await db.schema
    .createTable('sync.read_cursor')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('thread_id', 'uuid')
    // In a task's private thread, whose it is, as the task's sender reads each person's apart
    .addColumn('thread_user_id', 'uuid')
    .addColumn('read_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('received_seq', 'bigint', (column) => column.notNull().defaultTo(0))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await sql`
    CREATE UNIQUE INDEX read_cursor_user_room_thread_unique
    ON sync.read_cursor (user_id, room_id, thread_id, thread_user_id) NULLS NOT DISTINCT
  `.execute(db)
  await db.schema.createIndex('read_cursor_room_id').on('sync.read_cursor').column('room_id').execute()

  // How far each member has read and received a room, for the ticks. Projected from the cursors.
  await db.schema
    .createTable('sync.room_receipt')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('workspace_id', 'uuid', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('read_seq', 'bigint', (column) => column.notNull())
    .addColumn('received_seq', 'bigint', (column) => column.notNull())
    .addUniqueConstraint('room_receipt_room_user_unique', ['room_id', 'user_id'])
    .execute()

  await db.schema
    .createTable('sync.room_preference')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('pinned', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('notification_level', sql`app.notification_level`)
    .addColumn('muted_until', 'timestamptz')
    .addColumn('hidden', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('marked_unread', 'boolean', (column) => column.notNull().defaultTo(false))
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('room_preference_user_room_unique', ['user_id', 'room_id'])
    .execute()

  await db.schema
    .createTable('sync.user_preference')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().unique().references('app.user.id'))
    .addColumn('default_notification_level', sql`app.notification_level`, (column) => column.notNull().defaultTo('all'))
    .addColumn('digest', sql`app.digest_frequency`, (column) => column.notNull().defaultTo('daily'))
    .addColumn('quiet_hours_start', 'text')
    .addColumn('quiet_hours_end', 'text')
    .addColumn('language', 'text')
    .addColumn('quick_reactions', 'jsonb')
    // The label groups the person's room list is grouped by, and the labels shown as chips
    .addColumn('grouping_group_ids', 'jsonb')
    .addColumn('chip_label_ids', 'jsonb')
    .addColumn('updated_at', 'timestamptz', (column) => column.notNull())
    .execute()

  await db.schema
    .createTable('sync.saved_message')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('message_id', 'uuid', (column) => column.notNull())
    .addColumn('room_id', 'uuid', (column) => column.notNull().references('app.room.id'))
    .addColumn('remind_at', 'timestamptz')
    // A reminder marked done stays saved. Setting the reminder again clears it.
    .addColumn('completed_at', 'timestamptz')
    .addColumn('saved_at', 'timestamptz', (column) => column.notNull())
    .addUniqueConstraint('saved_message_user_message_unique', ['user_id', 'message_id'])
    .execute()

  // Removing a message removes everyone's saves of it
  await db.schema.createIndex('saved_message_message_id').on('sync.saved_message').column('message_id').execute()

  await db.schema
    .createTable('sync.hidden_person')
    .addColumn('id', 'uuid', (column) => column.primaryKey())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('hidden_user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('hidden_person_user_hidden_unique', ['user_id', 'hidden_user_id'])
    .execute()

  await db.schema
    .createIndex('hidden_person_hidden_user_id')
    .on('sync.hidden_person')
    .columns(['hidden_user_id', 'user_id'])
    .execute()

  // When each person's last daily digest went out, so the hourly job sends it once a day
  await db.schema
    .createTable('app.digest_sent')
    .addColumn('user_id', 'uuid', (column) => column.primaryKey().references('app.user.id'))
    .addColumn('sent_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // Uploads from devices

  // A write the backend refused, synced to its author with what their device sent, so a refused message shows as
  // "Not sent" with Copy and Try again rather than vanishing. Removed when dismissed, or after 30 days.
  await db.schema
    .createTable('sync.write_rejection')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('client_id', 'text', (column) => column.notNull())
    .addColumn('transaction_id', 'bigint')
    .addColumn('table_name', 'text', (column) => column.notNull())
    .addColumn('row_id', 'text', (column) => column.notNull())
    .addColumn('operation', 'text', (column) => column.notNull())
    .addColumn('reason_code', 'text', (column) => column.notNull())
    .addColumn('reason', 'text', (column) => column.notNull())
    .addColumn('content', 'jsonb')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('write_rejection_user_id').on('sync.write_rejection').column('user_id').execute()
  await db.schema.createIndex('write_rejection_created_at').on('sync.write_rejection').column('created_at').execute()
  // A batch is sent again when its response is lost, so its refused writes must be recorded once
  await sql`
    CREATE UNIQUE INDEX write_rejection_replay
    ON sync.write_rejection (user_id, client_id, transaction_id, table_name, row_id, operation)
    NULLS NOT DISTINCT
  `.execute(db)

  // Unexpected failures of each local transaction, so one that keeps failing is parked instead of blocking the device.
  // A client id comes from the device, so failures are counted per person too, or one person could park another's.
  await db.schema
    .createTable('app.upload_failure')
    .addColumn('client_id', 'text', (column) => column.notNull())
    .addColumn('transaction_id', 'bigint', (column) => column.notNull())
    .addColumn('user_id', 'uuid', (column) => column.notNull().references('app.user.id'))
    .addColumn('attempts', 'integer', (column) => column.notNull())
    .addColumn('first_failed_at', 'timestamptz', (column) => column.notNull())
    .addColumn('last_failed_at', 'timestamptz', (column) => column.notNull())
    .addColumn('last_error', 'text', (column) => column.notNull())
    .addPrimaryKeyConstraint('upload_failure_pkey', ['user_id', 'client_id', 'transaction_id'])
    .execute()

  // Background jobs

  await db.schema
    .createTable('app.job')
    .addColumn('id', 'uuid', (column) => column.primaryKey().defaultTo(sql`uuidv7()`))
    .addColumn('kind', 'text', (column) => column.notNull())
    .addColumn('lane', sql`app.job_lane`, (column) => column.notNull())
    .addColumn('payload', 'jsonb', (column) => column.notNull())
    .addColumn('key', 'text')
    .addColumn('due_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .addColumn('attempts', 'integer', (column) => column.notNull().defaultTo(0))
    .addColumn('max_attempts', 'integer', (column) => column.notNull())
    .addColumn('locked_until', 'timestamptz')
    .addColumn('failed_at', 'timestamptz')
    .addColumn('last_error', 'text')
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  // The worker loop's one read: due jobs in a lane that have not failed
  await db.schema
    .createIndex('job_lane_due_at')
    .on('app.job')
    .columns(['lane', 'due_at'])
    .where(sql.ref('failed_at'), 'is', null)
    .execute()
  // A job that must exist once, such as the next run of a recurring job, has a key
  await db.schema.createIndex('job_key_unique').on('app.job').column('key').unique().execute()
}

export const down = async (db: Kysely<unknown>) => {
  // `app` stays, since it holds Kysely's own migration table
  await sql`DROP SCHEMA sync CASCADE`.execute(db)
  await sql`
    DROP TABLE
      app.job, app.upload_failure, app.digest_sent, app.file_upload, app.stored_file, app.content_report,
      app.mention, app.message_revision, app.member_import, app.invite_label, app.invite_room, app.invite,
      app.room_opened, app.room_person_label, app.room_label, app.room_member_source, app.room_period, app.room,
      app.person_label, app.person_label_setting, app.blocked_word_list, app.audit_event, app.workspace,
      app.organisation, app.device, app.password_credential, app.rate_limit, app.sign_in_code, app.session, app.user
    CASCADE
  `.execute(db)
  await sql`
    DROP FUNCTION
      app.refuse_audit_event_change, app.check_room_member_linked_account_has_main,
      app.check_workspace_member_linked_account_has_main
  `.execute(db)
  await sql`
    DROP TYPE
      app.organisation_role, app.workspace_role, app.member_status, app.room_kind, app.room_post_permission,
      app.room_audience, app.room_role, app.room_member_source_type, app.room_event_type, app.message_revision_reason,
      app.attachment_kind, app.notification_level, app.digest_frequency, app.job_lane, app.todo_review_verdict,
      app.label_applies_to, app.label_selection, app.label_audience, app.view_shared_with, app.device_platform
  `.execute(db)
}
