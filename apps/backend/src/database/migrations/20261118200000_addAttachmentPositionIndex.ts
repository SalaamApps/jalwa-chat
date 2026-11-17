import type { Kysely } from 'kysely'

export const up = async (db: Kysely<unknown>) => {
  // With positions capped at 9, this also caps a message at 10 files without counting them
  await db.schema
    .createIndex('attachment_message_position_unique')
    .on('sync.attachment')
    .columns(['message_id', 'position'])
    .unique()
    .execute()
}

export const down = async (db: Kysely<unknown>) => {
  await db.schema.dropIndex('sync.attachment_message_position_unique').execute()
}
