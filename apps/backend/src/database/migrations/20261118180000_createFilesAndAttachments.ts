import { type Kysely, sql } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  await sql`CREATE TYPE app.attachment_kind AS ENUM ('image', 'video', 'audio', 'file')`.execute(db)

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
    .addColumn('created_at', 'timestamptz', (column) => column.notNull().defaultTo(sql`now()`))
    .execute()

  await db.schema.createIndex('attachment_message_id').on('sync.attachment').column('message_id').execute()
  await db.schema.createIndex('attachment_stored_file_id').on('sync.attachment').column('stored_file_id').execute()

  // The files a deleted message had. Its attachment rows go with it, so the archive keeps what pointed at the files,
  // and a file leaves storage only once nothing points at it.
  await db.schema
    .alterTable('app.message_revision')
    .addColumn('stored_file_ids', sql`uuid[]`, (column) => column.notNull().defaultTo(sql`'{}'`))
    .execute()
  await sql`CREATE INDEX message_revision_stored_file_ids ON app.message_revision USING gin (stored_file_ids)`.execute(
    db,
  )
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('app.message_revision').dropColumn('stored_file_ids').execute()
  await db.schema.dropTable('sync.attachment').execute()
  await db.schema.dropTable('app.stored_file').execute()
  await db.schema.dropTable('app.file_upload').execute()
  await sql`DROP TYPE app.attachment_kind`.execute(db)
}
