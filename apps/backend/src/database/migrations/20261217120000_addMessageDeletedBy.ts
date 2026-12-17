import { type Kysely, sql } from 'kysely'

/**
 * Who deleted a message, synced so its line can say so when it wasn't its author. Messages deleted before this take
 * it from the archive, which has always kept it.
 */
export const up = async (db: Kysely<unknown>) => {
  await db.schema
    .alterTable('sync.message')
    .addColumn('deleted_by_user_id', 'uuid', (column) => column.references('app.user.id'))
    .execute()

  await sql`
    UPDATE sync.message message SET deleted_by_user_id = revision.revised_by_user_id
    FROM app.message_revision revision
    WHERE revision.message_id = message.id AND revision.reason = 'deleted' AND message.deleted_at IS NOT NULL
      AND message.deleted_by_user_id IS NULL
  `.execute(db)
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.alterTable('sync.message').dropColumn('deleted_by_user_id').execute()
}
